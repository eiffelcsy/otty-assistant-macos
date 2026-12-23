import type { DatabaseSync } from 'node:sqlite'
import type { Usage } from '../providers/types'
import { maskSecrets } from '../../shared/secrets'

// The event log (D-100): what happened and what caused it, so any run can be walked back to what the user did, and
// what each request used. It holds titles only, never a question's words, and lives and dies like the ledger.
// Callers go through `happened` and `spent`, which do nothing until main plugs a log in, and never throw.

export type RunEventKind = 'asked' | 'timer' | 'wake' | 'finished' | 'failed' | 'stopped' | 'waiting' | 'answered' | 'delegated'
export type RunKind = 'chat' | 'job' | 'series' | 'recipe' | 'goal' | 'morning' | 'nudge'

export interface RunEvent {
  id: number
  at: number
  kind: RunEventKind
  runId?: string
  runKind?: RunKind
  /** The event that led to this one. */
  cause?: number
  chatId?: string
  detail: string
}

export type NewRunEvent = Omit<RunEvent, 'id' | 'at'> & { at?: number }

export interface RunLog {
  add(e: Omit<RunEvent, 'id'>): number
  get(id: number): RunEvent | undefined
  forRun(runId: string): RunEvent[]
  /** Newest first. */
  list(limit?: number): RunEvent[]
  /** The event and what led to it, back to the first. */
  chain(id: number): RunEvent[]
  /** Removes the chat's runs, and returns their ids so their costs can go too. */
  forgetChat(id: string): string[]
  clear(): void
  prune(cutoff: number): void
}

export interface Spent {
  cached: number
  written: number
  uncached: number
  output: number
}

export interface RunCosts {
  spent(runId: string, model: string, usage: Usage): void
  of(runId: string): Spent
  forget(runIds: string[]): void
  clear(): void
  prune(cutoff: number): void
}

const LIMIT = 200
const DEPTH = 20
const DETAIL_MAX = 120

function chainOf(get: (id: number) => RunEvent | undefined, id: number): RunEvent[] {
  const out: RunEvent[] = []
  const seen = new Set<number>()
  for (let e = get(id); e && !seen.has(e.id) && out.length < DEPTH; e = e.cause === undefined ? undefined : get(e.cause)) {
    seen.add(e.id)
    out.push(e)
  }
  return out
}

/** `input` is the total, so what neither came from the cache nor went into it was paid for in full. */
const split = (u: Usage): Spent => {
  const cached = u.cached ?? 0
  const written = u.written ?? 0
  return { cached, written, uncached: Math.max(0, u.input - cached - written), output: u.output }
}

let log: () => RunLog | null = () => null
let costs: () => RunCosts | null = () => null

export function setRunLog(get: () => RunLog | null, getCosts: () => RunCosts | null = () => null): void {
  log = get
  costs = getCosts
}

/** Writes one event and returns its id. Never throws: the log must never be the reason something fails. */
export function happened(e: NewRunEvent): number | undefined {
  try {
    return log()?.add({ ...e, at: e.at ?? Date.now(), detail: maskSecrets(e.detail.slice(0, DETAIL_MAX)).text })
  } catch (err) {
    console.error('Could not note what happened', err)
    return undefined
  }
}

export function spent(runId: string, model: string, usage: Usage): void {
  try {
    costs()?.spent(runId, model, usage)
  } catch (err) {
    console.error('Could not note what a request used', err)
  }
}

interface Row {
  id: number
  at: number
  kind: RunEventKind
  run_id: string | null
  run_kind: RunKind | null
  cause: number | null
  chat_id: string | null
  detail: string
}

const COLUMNS = 'id, at, kind, run_id, run_kind, cause, chat_id, detail'

const fromRow = (r: Row): RunEvent => ({
  id: r.id,
  at: r.at,
  kind: r.kind,
  detail: r.detail,
  ...(r.run_id ? { runId: r.run_id } : {}),
  ...(r.run_kind ? { runKind: r.run_kind } : {}),
  ...(r.cause !== null ? { cause: r.cause } : {}),
  ...(r.chat_id ? { chatId: r.chat_id } : {})
})

export class SqliteRunLog implements RunLog {
  constructor(private db: DatabaseSync) {}

  add(e: Omit<RunEvent, 'id'>): number {
    const { lastInsertRowid } = this.db
      .prepare('insert into run_events(at, kind, run_id, run_kind, cause, chat_id, detail) values (?, ?, ?, ?, ?, ?, ?)')
      .run(e.at, e.kind, e.runId ?? null, e.runKind ?? null, e.cause ?? null, e.chatId ?? null, e.detail)
    return Number(lastInsertRowid)
  }

  get(id: number): RunEvent | undefined {
    const row = this.db.prepare(`select ${COLUMNS} from run_events where id = ?`).get(id) as Row | undefined
    return row && fromRow(row)
  }

  forRun(runId: string): RunEvent[] {
    return (this.db.prepare(`select ${COLUMNS} from run_events where run_id = ? order by id`).all(runId) as unknown as Row[]).map(fromRow)
  }

  list(limit = LIMIT): RunEvent[] {
    return (this.db.prepare(`select ${COLUMNS} from run_events order by at desc, id desc limit ?`).all(limit) as unknown as Row[]).map(fromRow)
  }

  chain(id: number): RunEvent[] {
    return chainOf((i) => this.get(i), id)
  }

  forgetChat(id: string): string[] {
    const runs = this.db.prepare('select distinct run_id from run_events where chat_id = ? and run_id is not null').all(id) as unknown as { run_id: string }[]
    const ids = runs.map((r) => r.run_id)
    for (const run of ids) this.db.prepare('delete from run_events where run_id = ?').run(run)
    this.db.prepare('delete from run_events where chat_id = ?').run(id)
    return ids
  }

  clear(): void {
    this.db.exec('delete from run_events')
  }

  prune(cutoff: number): void {
    this.db.prepare('delete from run_events where at < ?').run(cutoff)
  }
}

/** With "Remember my chats" off: kept while Otty runs, and gone on quit. */
export class MemoryRunLog implements RunLog {
  private rows: RunEvent[] = []
  private next = 1

  add(e: Omit<RunEvent, 'id'>): number {
    const id = this.next++
    // The same shape as a row read back: nothing that's undefined.
    this.rows.push(Object.fromEntries(Object.entries({ ...e, id }).filter(([, v]) => v !== undefined)) as unknown as RunEvent)
    return id
  }

  get(id: number): RunEvent | undefined {
    const row = this.rows.find((r) => r.id === id)
    return row && { ...row }
  }

  forRun(runId: string): RunEvent[] {
    return this.rows.filter((r) => r.runId === runId).map((r) => ({ ...r }))
  }

  list(limit = LIMIT): RunEvent[] {
    return [...this.rows]
      .sort((a, b) => b.at - a.at || b.id - a.id)
      .slice(0, limit)
      .map((r) => ({ ...r }))
  }

  chain(id: number): RunEvent[] {
    return chainOf((i) => this.get(i), id)
  }

  forgetChat(id: string): string[] {
    const ids = [...new Set(this.rows.flatMap((r) => (r.chatId === id && r.runId ? [r.runId] : [])))]
    this.rows = this.rows.filter((r) => r.chatId !== id && !(r.runId && ids.includes(r.runId)))
    return ids
  }

  clear(): void {
    this.rows = []
  }

  prune(cutoff: number): void {
    this.rows = this.rows.filter((r) => r.at >= cutoff)
  }
}

export class SqliteRunCosts implements RunCosts {
  constructor(private db: DatabaseSync) {}

  spent(runId: string, model: string, usage: Usage): void {
    const s = split(usage)
    this.db
      .prepare('insert into run_costs(at, run_id, model, cached, written, uncached, output) values (?, ?, ?, ?, ?, ?, ?)')
      .run(Date.now(), runId, model, s.cached, s.written, s.uncached, s.output)
  }

  of(runId: string): Spent {
    const r = this.db
      .prepare('select sum(cached) as cached, sum(written) as written, sum(uncached) as uncached, sum(output) as output from run_costs where run_id = ?')
      .get(runId) as unknown as Record<keyof Spent, number | null>
    return { cached: r.cached ?? 0, written: r.written ?? 0, uncached: r.uncached ?? 0, output: r.output ?? 0 }
  }

  forget(runIds: string[]): void {
    for (const id of runIds) this.db.prepare('delete from run_costs where run_id = ?').run(id)
  }

  clear(): void {
    this.db.exec('delete from run_costs')
  }

  prune(cutoff: number): void {
    this.db.prepare('delete from run_costs where at < ?').run(cutoff)
  }
}

export class MemoryRunCosts implements RunCosts {
  private rows: (Spent & { at: number; runId: string })[] = []

  spent(runId: string, _model: string, usage: Usage): void {
    this.rows.push({ ...split(usage), at: Date.now(), runId })
  }

  of(runId: string): Spent {
    const sum = { cached: 0, written: 0, uncached: 0, output: 0 }
    for (const r of this.rows.filter((x) => x.runId === runId)) for (const k of Object.keys(sum) as (keyof Spent)[]) sum[k] += r[k]
    return sum
  }

  forget(runIds: string[]): void {
    this.rows = this.rows.filter((r) => !runIds.includes(r.runId))
  }

  clear(): void {
    this.rows = []
  }

  prune(cutoff: number): void {
    this.rows = this.rows.filter((r) => r.at >= cutoff)
  }
}
