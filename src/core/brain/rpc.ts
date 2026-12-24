import { BackupError } from '../backup'
import { ConnectionError } from '../connections/types'
import { FileError } from '../files/errors'

// D-90 stage 5: the two halves talk over one port, first in first out, so a reply arrives after the events its handler
// caused. Everything crosses by structured clone; an AbortSignal among the arguments becomes a cancel message.

export interface Port {
  post(message: unknown): void
  onMessage(cb: (message: unknown) => void): void
}

/** The other side went away before it answered. */
export class BrainGone extends Error {
  override name = 'BrainGone'
}

/** Errors that something checks with `instanceof` on the far side. `ToolPause` never crosses. */
const CLASSES: Record<string, new (message: string, ...rest: never[]) => Error> = { BackupError, ConnectionError, FileError }

interface Crossed {
  message: string
  name: string
  [extra: string]: unknown
}

type Message =
  | { t: 'call'; id: number | null; name: string; args: unknown[]; signal?: number }
  | { t: 'cancel'; id: number }
  | { t: 'done'; id: number; value?: unknown; error?: Crossed }

// An error's own fields (`code`, `kind`) go too; `message` and `name` are on the prototype or hidden.
const cross = (err: unknown): Crossed => (err instanceof Error ? { ...Object.fromEntries(Object.entries(err)), message: err.message, name: err.name } : { message: String(err), name: 'Error' })

function rebuild(crossed: Crossed): Error {
  const Kind = Object.hasOwn(CLASSES, crossed.name) ? CLASSES[crossed.name] : Error
  return Object.assign(Object.create(Kind.prototype) as Error, new Error(crossed.message), crossed)
}

/** The method a dotted name means, only through objects' own fields. */
function find(handlers: object, name: string): ((...args: unknown[]) => unknown) | undefined {
  let at: unknown = handlers
  for (const part of name.split('.')) {
    if (!at || typeof at !== 'object' || !Object.hasOwn(at, part)) return undefined
    at = (at as Record<string, unknown>)[part]
  }
  return typeof at === 'function' ? (at as (...args: unknown[]) => unknown) : undefined
}

export interface Rpc {
  call(name: string, args: unknown[]): Promise<unknown>
  /** No answer wanted. */
  tell(name: string, args: unknown[]): void
  /** The port is gone: everything still waiting fails with `BrainGone`. */
  closed(): void
}

export function connect(port: Port, handlers: object): Rpc {
  let last = 0
  let gone = false
  const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  const cancels = new Map<number, AbortController>()

  async function answer(m: Extract<Message, { t: 'call' }>): Promise<void> {
    const controller = m.signal === undefined ? null : new AbortController()
    if (controller) cancels.set(m.signal!, controller)
    try {
      const fn = find(handlers, m.name)
      if (!fn) throw new Error(`Nothing answers ${m.name}`)
      const args = controller ? m.args.map((a) => (a === ABORT ? controller.signal : a)) : m.args
      const value = await fn(...args)
      if (m.id !== null) port.post({ t: 'done', id: m.id, value })
    } catch (err) {
      if (m.id !== null) port.post({ t: 'done', id: m.id, error: cross(err) })
      else console.error(`Could not do ${m.name}`, err)
    } finally {
      if (controller) cancels.delete(m.signal!)
    }
  }

  port.onMessage((raw) => {
    const m = raw as Message
    if (m.t === 'call') void answer(m)
    else if (m.t === 'cancel') cancels.get(m.id)?.abort()
    else {
      const w = waiting.get(m.id)
      waiting.delete(m.id)
      if (m.error) w?.reject(rebuild(m.error))
      else w?.resolve(m.value)
    }
  })

  function send(name: string, args: unknown[], id: number | null): void {
    const signal = args.find((a): a is AbortSignal => a instanceof AbortSignal)
    if (!signal) return port.post({ t: 'call', id, name, args })
    const at = ++last
    port.post({ t: 'call', id, name, args: args.map((a) => (a === signal ? ABORT : a)), signal: at })
    const cancel = () => port.post({ t: 'cancel', id: at })
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
  }

  return {
    call(name, args) {
      if (gone) return Promise.reject(new BrainGone(name))
      return new Promise((resolve, reject) => {
        const id = ++last
        waiting.set(id, { resolve, reject })
        try {
          send(name, args, id)
        } catch (err) {
          waiting.delete(id)
          reject(err)
        }
      })
    },
    tell(name, args) {
      if (!gone) send(name, args, null)
    },
    closed() {
      gone = true
      for (const w of waiting.values()) w.reject(new BrainGone())
      // Nobody is left to hear how what it asked for ends.
      for (const c of cancels.values()) c.abort()
      waiting.clear()
    }
  }
}

/** Where an AbortSignal was among the arguments. */
const ABORT = '__abort__'

/** `T`, called over the port. Names in `told` are sent without waiting. */
export function remote<T extends object>(rpc: () => Rpc, told: ReadonlySet<string> = new Set(), path = ''): T {
  const target: object = () => {}
  return new Proxy(target, {
    get: (_, key) => (typeof key === 'symbol' || key === 'then' ? undefined : remote(rpc, told, path ? `${path}.${key}` : key)),
    apply: (_, __, args: unknown[]) => (told.has(path) ? rpc().tell(path, args) : rpc().call(path, args))
  }) as T
}
