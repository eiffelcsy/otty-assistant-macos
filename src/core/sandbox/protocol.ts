import type { Json, SealedLimits, SealedResult } from './types'

/** What the worker is told. Host functions stay with the parent: only their names cross. */
export type ToWorker =
  | { t: 'run'; id: number; code: string; input?: Json; limits: SealedLimits; prelude?: string; after?: string; names?: string[] }
  | { t: 'create'; id: number; code: string; limits: SealedLimits; names: string[] }
  | { t: 'call'; id: number; name: string; args: string }
  | { t: 'reply'; call: number; ok: true; json: string }
  | { t: 'reply'; call: number; ok: false; message: string }

export type FromWorker =
  /** The work has begun, so the parent's clock starts now and not while the process was starting. */
  | { t: 'started'; id: number }
  | { t: 'done'; id: number; result: SealedResult }
  | { t: 'host'; call: number; name: string; args: string }
