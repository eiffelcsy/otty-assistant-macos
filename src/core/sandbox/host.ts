import { plainJson, toJson } from './json'
import type { FromWorker, ToWorker } from './protocol'
import { LIMITS, type CreateRequest, type HostFns, type SandboxHost, type Sealed, type SealedLimits, type SealedRequest, type SealedResult } from './types'

// The parent's side of the sandbox: the shell says how to start its process, and this keeps the time. No QuickJS and
// no electron here.

/** A started sandbox process. */
export interface SandboxProcess {
  post(m: ToWorker): void
  onMessage(cb: (m: FromWorker) => void): void
  onExit(cb: () => void): void
  kill(): void
}

/** How long past the code's own limit before the process is killed. */
const GRACE = 1000
/** Time for the process to start, before the code's own clock does. */
const START = 10_000
const WARM = 30_000

interface Running {
  send(m: Extract<ToWorker, { id: number }>, limits: SealedLimits, host?: HostFns): Promise<SealedResult>
  kill(): void
  readonly dead: boolean
}

/** One process, one request at a time. */
function running(spawn: () => SandboxProcess): Running {
  const proc = spawn()
  let dead = false
  let host: HostFns = {}
  let current: { id: number; arm: (ms: number) => void; done: (r: SealedResult) => void } | null = null
  const kill = () => {
    dead = true
    proc.kill()
  }
  let limits = LIMITS
  proc.onExit(() => {
    dead = true
    current?.done({ ok: false, why: 'memory', message: 'The code stopped the sandbox.' })
  })
  proc.onMessage((m) => {
    if (m.t === 'host') {
      void (async () => {
        try {
          if (!Object.hasOwn(host, m.name)) throw new Error('There is no such call.')
          const json = toJson(await host[m.name](plainJson(m.args)))
          if (!dead) proc.post({ t: 'reply', call: m.call, ok: true, json })
        } catch (err) {
          if (!dead) proc.post({ t: 'reply', call: m.call, ok: false, message: String((err as Error).message).slice(0, 200) })
        }
      })()
    } else if (current && m.id === current.id) {
      if (m.t === 'started') current.arm(limits.time + GRACE)
      else current.done(m.result)
    }
  })
  return {
    get dead() {
      return dead
    },
    kill,
    send(message, withLimits, hostFns = {}) {
      host = hostFns
      limits = withLimits
      return new Promise((resolve) => {
        let timer: ReturnType<typeof setTimeout>
        const done = (result: SealedResult) => {
          clearTimeout(timer)
          current = null
          resolve(result)
        }
        const arm = (ms: number) => {
          clearTimeout(timer)
          timer = setTimeout(() => {
            kill()
            done({ ok: false, why: 'time', message: 'The code took too long.' })
          }, ms)
        }
        current = { id: message.id, arm, done }
        arm(START)
        proc.post(message)
      })
    }
  }
}

/**
 * The sandbox over its own processes. Runs share one, kept warm for 30 s, one run at a time. Each instance has its
 * own, so ending one touches nothing else.
 */
export function processHost(spawn: () => SandboxProcess): SandboxHost {
  let id = 0
  let shared: Running | null = null
  let idle: ReturnType<typeof setTimeout> | undefined
  let queue: Promise<unknown> = Promise.resolve()
  const names = (host?: HostFns) => (host ? Object.keys(host) : undefined)
  return {
    run({ host, limits: given, ...req }: SealedRequest) {
      const next = queue.then(async () => {
        clearTimeout(idle)
        if (!shared || shared.dead) shared = running(spawn)
        const limits = { ...LIMITS, ...given }
        const result = await shared.send({ t: 'run', id: ++id, ...req, limits, names: names(host) }, limits, host)
        idle = setTimeout(() => shared?.kill(), WARM)
        idle.unref?.()
        return result
      })
      queue = next.catch(() => {})
      return next
    },
    async create({ code, host = {}, limits: given }: CreateRequest): Promise<Sealed> {
      const limits = { ...LIMITS, ...given }
      const proc = running(spawn)
      let last = proc.send({ t: 'create', id: ++id, code, limits, names: Object.keys(host) }, limits, host)
      return {
        call(name, args) {
          last = last.then(async (before): Promise<SealedResult> => {
            if (proc.dead) return before.ok ? { ok: false, why: 'error', message: 'This code has stopped.' } : before
            return proc.send({ t: 'call', id: ++id, name, args: toJson(args) }, limits, host)
          })
          // Arguments that aren't JSON (a cycle) fail this call alone.
          const mine = last.catch((): SealedResult => ({ ok: false, why: 'error', message: 'Those arguments can’t be sent.' }))
          last = mine.then((r) => (proc.dead ? r : { ok: true, value: null, printed: '' }))
          return mine
        },
        dispose: () => proc.kill()
      }
    }
  }
}

let plugged: SandboxHost | null = null

/** The shell plugs in how code is run. Left out, nothing can be. */
export function setSandboxHost(host: SandboxHost): void {
  plugged = host
}

const missing: SealedResult = { ok: false, why: 'error', message: 'Code can’t be run here.' }

export const runSealed = (req: SealedRequest): Promise<SealedResult> => plugged?.run(req) ?? Promise.resolve(missing)

export const createSealed = (req: CreateRequest): Promise<Sealed> => plugged?.create(req) ?? Promise.resolve({ call: async () => missing, dispose: () => {} })
