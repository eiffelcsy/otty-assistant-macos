import type { Db } from '../store/sqlite'

// D-105: what Otty offered by itself, why, and what became of it, so what was turned down or undone isn't offered again.

export type Outcome = 'shown' | 'taken' | 'later' | 'less' | 'undone'

export interface Offer {
  id: number
  at: number
  kind: string
  key: string
  title: string
  because: string[]
  /** What taking it made, as `event:<id>`, so undoing that finds the offer. */
  ref?: string
  outcome: Outcome
  outcomeAt?: number
}

export type NewOffer = Pick<Offer, 'at' | 'kind' | 'key' | 'title' | 'because'>

export interface OfferStore {
  add(o: NewOffer): number
  settle(id: number, outcome: Outcome, at: number, ref?: string): void
  /** Offers with this kind, newest first. */
  ofKind(kind: string): Offer[]
  byRef(ref: string): Offer | undefined
  /** Everything offered, newest first. */
  latest(limit: number): Offer[]
  /** "Forget everything Otty knows". */
  clear(): void
}

interface Row {
  id: number
  at: number
  kind: string
  key: string
  title: string
  because: string
  outcome: string
  outcome_at: number | null
}

function fromRow(r: Row): Offer {
  let extra: { because?: string[]; ref?: string } = {}
  try {
    extra = JSON.parse(r.because) as typeof extra
  } catch {
    // A damaged row only loses its reasons.
  }
  return {
    id: r.id,
    at: r.at,
    kind: r.kind,
    key: r.key,
    title: r.title,
    because: extra.because ?? [],
    ...(extra.ref ? { ref: extra.ref } : {}),
    outcome: r.outcome as Outcome,
    ...(r.outcome_at ? { outcomeAt: r.outcome_at } : {})
  }
}

const COLUMNS = 'id, at, kind, key, title, because, outcome, outcome_at'

export class SqliteOffers implements OfferStore {
  constructor(private db: Db) {}

  add(o: NewOffer): number {
    const done = this.db.prepare('insert into offers(at, kind, key, title, because) values (?, ?, ?, ?, ?)').run(o.at, o.kind, o.key, o.title, JSON.stringify({ because: o.because }))
    return Number(done.lastInsertRowid)
  }

  settle(id: number, outcome: Outcome, at: number, ref?: string): void {
    this.db.prepare('update offers set outcome = ?, outcome_at = ? where id = ?').run(outcome, at, id)
    if (ref) this.db.prepare("update offers set because = json_set(case when json_type(because) = 'object' then because else '{}' end, '$.ref', ?) where id = ?").run(ref, id)
  }

  ofKind(kind: string): Offer[] {
    return (this.db.prepare(`select ${COLUMNS} from offers where kind = ? order by id desc`).all(kind) as unknown as Row[]).map(fromRow)
  }

  latest(limit: number): Offer[] {
    return (this.db.prepare(`select ${COLUMNS} from offers order by id desc limit ?`).all(limit) as unknown as Row[]).map(fromRow)
  }

  byRef(ref: string): Offer | undefined {
    const row = this.db.prepare(`select ${COLUMNS} from offers where json_extract(because, '$.ref') = ? order by id desc`).get(ref) as Row | undefined
    return row && fromRow(row)
  }

  clear(): void {
    this.db.exec('delete from offers')
  }
}

export class MemoryOffers implements OfferStore {
  private rows: Offer[] = []

  add(o: NewOffer): number {
    const id = this.rows.length + 1
    this.rows.push({ ...o, id, outcome: 'shown' })
    return id
  }

  settle(id: number, outcome: Outcome, at: number, ref?: string): void {
    const row = this.rows.find((r) => r.id === id)
    if (row) Object.assign(row, { outcome, outcomeAt: at }, ref ? { ref } : {})
  }

  ofKind(kind: string): Offer[] {
    return this.rows.filter((r) => r.kind === kind).reverse()
  }

  latest(limit: number): Offer[] {
    return [...this.rows].reverse().slice(0, limit)
  }

  byRef(ref: string): Offer | undefined {
    return [...this.rows].reverse().find((r) => r.ref === ref)
  }

  clear(): void {
    this.rows = []
  }
}
