import type { Db } from '../store/sqlite'
import type { Routine, RoutineStep } from '../../shared/routines'
import type { StepTarget } from '../../shared/types'
import { database } from '../store'
import { target } from '../act/card'

// The routines the user saved (D-123), in `otty.db` whatever "Remember my chats" says: they asked for them to be kept.

export interface RoutineStore {
  /** Newest first. */
  list(): Routine[]
  get(id: string): Routine | null
  save(routine: Routine): void
  used(id: string): void
  remove(id: string): void
}

/** Checked again on the way out: the row is only ever as good as its last writer. */
function parse(json: string): RoutineStep[] {
  try {
    const list: unknown = JSON.parse(json)
    if (!Array.isArray(list)) return []
    return list.flatMap((raw): RoutineStep[] => {
      const s = (raw ?? {}) as { text?: unknown; target?: StepTarget; you?: unknown }
      const aim = target(s.target)
      return typeof s.text === 'string' && s.text ? [{ text: s.text, ...(aim ? { target: aim } : {}), ...(s.you === true ? { you: true as const } : {}) }] : []
    })
  } catch {
    return []
  }
}

type Row = { id: string; title: string; app: string; steps: string }

export class SqliteRoutines implements RoutineStore {
  constructor(private db: Db) {}

  list(): Routine[] {
    const rows = this.db.prepare('select id, title, app, steps from routines order by created_at desc, rowid desc').all() as unknown as Row[]
    return rows.map((r) => ({ id: r.id, title: r.title, app: r.app, steps: parse(r.steps) }))
  }

  get(id: string): Routine | null {
    const r = this.db.prepare('select id, title, app, steps from routines where id = ?').get(id) as unknown as Row | undefined
    return r ? { id: r.id, title: r.title, app: r.app, steps: parse(r.steps) } : null
  }

  save(r: Routine): void {
    this.db
      .prepare('insert into routines(id, title, app, steps, created_at) values (?, ?, ?, ?, ?) on conflict(id) do update set title = excluded.title, app = excluded.app, steps = excluded.steps')
      .run(r.id, r.title, r.app, JSON.stringify(r.steps), Date.now())
  }

  used(id: string): void {
    this.db.prepare('update routines set last_at = ? where id = ?').run(Date.now(), id)
  }

  remove(id: string): void {
    this.db.prepare('delete from routines where id = ?').run(id)
  }
}

/** With the database unavailable: kept while Otty runs. */
export class MemoryRoutines implements RoutineStore {
  private rows: Routine[] = []

  list(): Routine[] {
    return structuredClone(this.rows)
  }

  get(id: string): Routine | null {
    return this.list().find((r) => r.id === id) ?? null
  }

  save(r: Routine): void {
    const at = this.rows.findIndex((x) => x.id === r.id)
    if (at < 0) this.rows.unshift(structuredClone(r))
    else this.rows[at] = structuredClone(r)
  }

  used(): void {}

  remove(id: string): void {
    this.rows = this.rows.filter((r) => r.id !== id)
  }
}

let store: RoutineStore | null = null

export function routineStore(): RoutineStore {
  if (!store) {
    try {
      store = new SqliteRoutines(database())
    } catch (err) {
      console.error('Could not open routines', err)
      store = new MemoryRoutines()
    }
  }
  return store
}
