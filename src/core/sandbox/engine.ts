import { newQuickJSWASMModuleFromVariant, newVariant, type QuickJSContext, type QuickJSDeferredPromise, type QuickJSHandle, type QuickJSRuntime } from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-singlefile-cjs-release-sync'
import { plainJson, toJson } from './json'
import { LIMITS, type CreateRequest, type HostFns, type Sealed, type SealedLimits, type SealedRequest, type SealedResult } from './types'

// The sealed-off runner (D-119): QuickJS compiled to WebAssembly. Nothing from Node exists inside, and each run or
// instance gets its own WebAssembly module, so a run that breaks the engine breaks only itself. This file is bundled
// into the worker alone. A few native loops never check the time, so the process around it is what ends those.

/** Every global the code can see: JavaScript's own. Anything else the engine adds is deleted. */
export const GLOBALS = (
  'Error EvalError RangeError ReferenceError SyntaxError TypeError URIError InternalError AggregateError Array Object Function Iterator ' +
  'parseInt parseFloat isNaN isFinite decodeURI decodeURIComponent encodeURI encodeURIComponent escape unescape Infinity NaN undefined eval ' +
  'Number Boolean String Math Reflect Symbol globalThis BigInt Date RegExp JSON Proxy Map Set WeakMap WeakSet ArrayBuffer SharedArrayBuffer ' +
  'Uint8ClampedArray Int8Array Uint8Array Int16Array Uint16Array Int32Array Uint32Array BigInt64Array BigUint64Array Float16Array ' +
  'Float32Array Float64Array DataView Promise WeakRef FinalizationRegistry'
).split(' ')

/** WebAssembly pages (64 KB) the module starts with. */
const BASE_PAGES = 256

/** Host calls one run may make, so a loop can't flood the host. */
const MAX_HOST_CALLS = 100

// Runs inside, before anything else. What it returns is held out here, where the code can't reach it.
const BOOT = `(function (keep, inputJson, now, seed, max, send, full, names, isInstance) {
  'use strict'
  const g = globalThis
  const { parse, stringify } = JSON
  const allowed = keep.split(' ')
  for (const k of Object.getOwnPropertyNames(g)) if (!allowed.includes(k)) delete g[k]

  const RealDate = Date
  const FixedDate = function Date(...args) {
    if (!new.target) return new RealDate(now).toString()
    return Reflect.construct(RealDate, args.length ? args : [now], new.target)
  }
  FixedDate.prototype = RealDate.prototype
  FixedDate.prototype.constructor = FixedDate
  FixedDate.now = () => now
  FixedDate.parse = RealDate.parse
  FixedDate.UTC = RealDate.UTC
  g.Date = FixedDate
  let state = seed >>> 0
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const freeze = (v) => {
    if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v) }
    return v
  }
  const define = (name, value) => Object.defineProperty(g, name, { value, enumerable: true })
  define('input', freeze(parse(inputJson)))
  let lines = [], size = 0
  define('print', (...args) => {
    const line = args.map((a) => (typeof a === 'string' ? a : stringify(a) ?? String(a))).join(' ')
    size += line.length + 1
    if (size > max) { full(); throw new RangeError('Too much was printed.') }
    lines.push(line)
  })
  if (names) {
    define('host', Object.freeze(Object.fromEntries(names.split(' ').filter(Boolean).map((n) => [n, async (args) => {
      const json = stringify(args === undefined ? null : args)
      if (json.length > max) throw new RangeError('That is too much to send.')
      return parse(await send(n, json))
    }]))))
  }
  if (isInstance) g.exports = {}

  return {
    encode: (v) => { const s = stringify(v) ?? 'null'; return s.length > max ? 0 : s },
    printed: () => { const out = lines.join('\\n'); lines = []; size = 0; return out },
    call: (name, args) => {
      const all = g.exports
      const f = all && Object.prototype.hasOwnProperty.call(all, name) ? all[name] : undefined
      if (typeof f !== 'function') throw new Error('There is no export called ' + name + '.')
      return f(parse(args))
    }
  }
})`

class Failed extends Error {
  constructor(
    readonly why: 'time' | 'memory' | 'error' | 'output',
    message: string,
    readonly line?: number
  ) {
    super(message)
  }
}

const tooSlow = () => new Failed('time', 'The code took too long.')

interface Vm {
  runtime: QuickJSRuntime
  context: QuickJSContext
  helpers: QuickJSHandle
  limits: SealedLimits
  deadline: number
  timedOut: boolean
  /** The engine itself threw, so nothing more may run in it. */
  broken: boolean
  /** It printed past the limit, whether or not it caught the error. */
  overPrinted: boolean
  calls: number
  pending: Set<QuickJSDeferredPromise>
  wake?: () => void
}

/** What an engine result holds, or the failure it stands for. */
function unwrap(vm: Vm, result: { error?: QuickJSHandle; value?: QuickJSHandle }): QuickJSHandle {
  if (!result.error) return result.value!
  throw thrown(vm, result.error)
}

/** Reads what the code threw, and frees it. */
function thrown(vm: Vm, error: QuickJSHandle): Failed {
  const ctx = vm.context
  const read = (key: string): string => {
    try {
      return ctx.getProp(error, key).consume((h) => (ctx.typeof(h) === 'string' ? ctx.getString(h).slice(0, 2000) : ''))
    } catch {
      return ''
    }
  }
  try {
    if (vm.timedOut) return tooSlow()
    const kind = ctx.typeof(error)
    if (kind === 'string') return new Failed('error', ctx.getString(error).slice(0, 500))
    // With no memory left, the engine can't even make the error.
    if (kind === 'object' && ctx.sameValue(error, ctx.null)) return new Failed('memory', 'The code ran out of memory.')
    const message = read('message').slice(0, 500) || 'The code failed.'
    const line = /code\.js:(\d+)/.exec(read('stack'))?.[1]
    const full = /out of memory|stack overflow|string too long/.test(message)
    return new Failed(full ? 'memory' : 'error', message, line ? Number(line) : undefined)
  } finally {
    error.dispose()
  }
}

function send(vm: Vm, host: HostFns, name: string, json: string): QuickJSDeferredPromise {
  const deferred = vm.context.newPromise()
  vm.pending.add(deferred)
  const settle = (reply: { json: string } | { failed: string }) => {
    if (!vm.pending.delete(deferred) || !vm.context.alive) return
    const handle = 'json' in reply ? vm.context.newString(reply.json) : vm.context.newError(reply.failed)
    if ('json' in reply) deferred.resolve(handle)
    else deferred.reject(handle)
    handle.dispose()
    vm.wake?.()
  }
  void (async () => {
    try {
      if (++vm.calls > MAX_HOST_CALLS) throw new Error('Too many calls.')
      const reply = toJson(await host[name](plainJson(json)))
      if (reply.length > vm.limits.output) throw new Error('The reply is too big.')
      settle({ json: reply })
    } catch (err) {
      settle({ failed: `That didn’t work: ${String((err as Error).message).slice(0, 200)}` })
    }
  })()
  return deferred
}

/** Waits for a promise the code returned. Takes the handle, and gives back the value's. */
async function settle(vm: Vm, handle: QuickJSHandle): Promise<QuickJSHandle> {
  const ctx = vm.context
  for (;;) {
    const jobs = vm.runtime.executePendingJobs()
    if (jobs.error) {
      handle.dispose()
      throw thrown(vm, jobs.error)
    }
    const state = ctx.getPromiseState(handle)
    if (state.type === 'fulfilled') {
      if (!state.notAPromise) handle.dispose()
      return state.value
    }
    if (state.type === 'rejected') {
      handle.dispose()
      throw thrown(vm, state.error)
    }
    const left = vm.deadline - Date.now()
    if (!vm.pending.size || left <= 0) {
      handle.dispose()
      throw left <= 0 || vm.timedOut ? tooSlow() : new Failed('error', 'The code is waiting for something that never comes.')
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    await new Promise<void>((resolve) => {
      vm.wake = resolve
      timer = setTimeout(resolve, left)
    })
    clearTimeout(timer)
  }
}

/** Calls one of the functions `BOOT` returned. */
function helper(vm: Vm, name: string, ...args: QuickJSHandle[]): QuickJSHandle {
  return vm.context.getProp(vm.helpers, name).consume((fn) => unwrap(vm, vm.context.callFunction(fn, vm.context.undefined, ...args)))
}

const tooBig = () => new Failed('output', 'The code made too much output.')

const failure = (f: Failed): SealedResult => ({ ok: false, why: f.why, message: f.message, ...(f.line ? { line: f.line } : {}) })

/** The handle as the result: its JSON, checked. Takes the handle. */
function result(vm: Vm, value: QuickJSHandle): SealedResult {
  const json = value.consume((v) => helper(vm, 'encode', v))
  const data = json.consume((h) => {
    if (vm.context.typeof(h) !== 'string') throw tooBig()
    const text = vm.context.getString(h)
    if (text.length > vm.limits.output) throw tooBig()
    return plainJson(text)
  })
  const printed = helper(vm, 'printed').consume((h) => vm.context.getString(h))
  return { ok: true, value: data, printed }
}

/** Runs one step against its own deadline, and turns anything thrown into a result. */
async function step(vm: Vm, work: () => Promise<SealedResult>): Promise<SealedResult> {
  if (vm.broken) return { ok: false, why: 'error', message: 'This code has stopped.' }
  vm.deadline = Date.now() + vm.limits.time
  vm.timedOut = false
  vm.calls = 0
  vm.overPrinted = false
  try {
    const done = await work()
    return vm.overPrinted ? failure(tooBig()) : done
  } catch (err) {
    if (vm.overPrinted) return failure(tooBig())
    if (err instanceof Failed) return failure(err)
    const message = String((err as Error).message ?? err).slice(0, 500)
    // Not one of ours: the engine itself gave way (usually its stack), or the value couldn't be read.
    if (err instanceof RangeError || !vm.context.alive) {
      vm.broken = true
      return { ok: false, why: 'memory', message: 'The code ran out of room.' }
    }
    return { ok: false, why: 'error', message }
  }
}

async function open(req: { limits?: Partial<SealedLimits>; input?: SealedRequest['input']; host?: HostFns }, isInstance: boolean): Promise<Vm> {
  const limits = { ...LIMITS, ...req.limits }
  const input = toJson(req.input)
  // QuickJS can't count its own allocations when built for WebAssembly, so its memory limit only stops one huge one.
  // What holds is the most the WebAssembly memory may grow to.
  const wasmMemory = new WebAssembly.Memory({ initial: BASE_PAGES, maximum: BASE_PAGES + Math.ceil(limits.memory / 65_536) })
  const module = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmMemory }))
  const runtime = module.newRuntime()
  runtime.setMemoryLimit(limits.memory)
  runtime.setMaxStackSize(limits.stack)
  const context = runtime.newContext()
  const vm: Vm = { runtime, context, helpers: context.undefined, limits, deadline: Date.now() + limits.time, timedOut: false, broken: false, overPrinted: false, calls: 0, pending: new Set() }
  runtime.setInterruptHandler(() => (vm.timedOut ||= Date.now() > vm.deadline))
  const host = req.host ?? {}
  const names = Object.keys(host)
  const fn = context.newFunction('send', (name, json) => send(vm, host, context.getString(name), context.getString(json)).handle)
  const full = context.newFunction('full', () => {
    vm.overPrinted = true
  })
  const args = [
    context.newString(GLOBALS.join(' ')),
    context.newString(input),
    context.newNumber(limits.now),
    context.newNumber(limits.seed),
    context.newNumber(limits.output),
    fn,
    full,
    context.newString(req.host ? names.join(' ') : ''),
    isInstance ? context.true : context.false
  ]
  vm.helpers = unwrap(vm, context.evalCode(BOOT, 'boot.js')).consume((boot) => unwrap(vm, context.callFunction(boot, context.undefined, ...args)))
  for (const a of args) a.dispose()
  return vm
}

/** Frees what can be freed. A module that gave way is dropped whole. */
function close(vm: Vm): void {
  try {
    for (const d of vm.pending) d.dispose()
    vm.pending.clear()
    vm.helpers.dispose()
    vm.context.dispose()
    vm.runtime.dispose()
  } catch {
    // Its own WebAssembly module, so the garbage collector takes all of it.
  }
}

const evaluate = (vm: Vm, code: string, file: string) => unwrap(vm, vm.context.evalCode(code, file))

export async function runSealed(req: SealedRequest): Promise<SealedResult> {
  const vm = await open(req, false)
  try {
    return await step(vm, async () => {
      if (req.prelude) evaluate(vm, req.prelude, 'prelude.js').dispose()
      let value = await settle(vm, evaluate(vm, req.code, 'code.js'))
      if (req.after) {
        value.dispose()
        value = await settle(vm, evaluate(vm, req.after, 'after.js'))
      }
      return result(vm, value)
    })
  } finally {
    close(vm)
  }
}

/** An instance whose exported functions can be called again and again. A load that fails is what every call returns. */
export async function createSealed(req: CreateRequest): Promise<Sealed> {
  const vm = await open({ ...req, host: req.host ?? {} }, true)
  const loaded = await step(vm, async () => result(vm, await settle(vm, evaluate(vm, `${req.code}\n;undefined`, 'code.js'))))
  let disposed = false
  // One call at a time: they share a deadline and the printed lines.
  let queue: Promise<unknown> = Promise.resolve()
  return {
    call(name, args) {
      const next = queue.then(async (): Promise<SealedResult> => {
        if (disposed) return { ok: false, why: 'error', message: 'This code has stopped.' }
        if (!loaded.ok) return loaded
        return step(vm, async () => {
          const given = [vm.context.newString(name), vm.context.newString(toJson(args))]
          try {
            return result(vm, await settle(vm, helper(vm, 'call', ...given)))
          } finally {
            for (const g of given) g.dispose()
          }
        })
      })
      queue = next.catch(() => {})
      return next
    },
    dispose() {
      if (disposed) return
      disposed = true
      void queue.then(() => close(vm))
    }
  }
}
