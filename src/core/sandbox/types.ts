// The sealed-off runner's shapes (D-119). No QuickJS here: main imports these, and QuickJS stays in the worker.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export interface SealedLimits {
  /** Wall time for one run or call, in ms. */
  time: number
  /** Bytes the engine may allocate. */
  memory: number
  stack: number
  /** Characters of the value, and of what was printed. */
  output: number
  /** What `Date.now()` and `Math.random()` give inside, so a run repeats exactly. */
  now: number
  seed: number
}

// shortcut: 256 KB of stack, not more: past it, V8's own stack (under the WebAssembly) overflows before QuickJS notices.
export const LIMITS: SealedLimits = { time: 2000, memory: 64 * 1024 * 1024, stack: 256 * 1024, output: 200_000, now: 0, seed: 1 }

export type SealedResult =
  | { ok: true; value: Json; printed: string }
  | { ok: false; why: 'time' | 'memory' | 'error' | 'output'; message: string; line?: number }

/** The only ways out of an instance. Each argument and reply is checked as plain JSON. */
export type HostFns = Record<string, (args: Json) => Json | Promise<Json>>

export interface SealedRequest {
  code: string
  input?: Json
  limits?: Partial<SealedLimits>
  host?: HostFns
  /** Otty's own helpers, run first, so line numbers stay the code's. */
  prelude?: string
  /** An expression evaluated after the code, whose value is the result instead of the code's last one. */
  after?: string
}

export interface CreateRequest {
  /** Assigns functions on the global `exports`. */
  code: string
  host?: HostFns
  limits?: Partial<SealedLimits>
}

export interface Sealed {
  call(name: string, args?: Json): Promise<SealedResult>
  dispose(): void
}

export interface SandboxHost {
  run(req: SealedRequest): Promise<SealedResult>
  create(req: CreateRequest): Promise<Sealed>
}
