import type { Db } from '../store/sqlite'

// Your features (D-55) as kept: the feature, its versions, and its own notes. `MemoryFeatures` is the fallback when the
// database fails, and both pass the same tests.

/** `draft`: built but not yet added. `broken`: it failed too often and Otty turned it off. */
export type FeatureState = 'draft' | 'on' | 'off' | 'broken'

export interface FeatureRow {
  id: string
  name: string
  icon: string
  version: number
  state: FeatureState
  createdAt: number
}

export interface VersionRow {
  n: number
  manifest: string
  code: string
  asked: string
  at: number
}

export interface FeatureStore {
  list(): FeatureRow[]
  get(id: string): FeatureRow | undefined
  create(row: FeatureRow): void
  update(id: string, patch: Partial<Pick<FeatureRow, 'name' | 'icon' | 'version' | 'state'>>, at: number): void
  /** The feature, its versions and its notes. */
  remove(id: string): void
  versions(id: string): VersionRow[]
  addVersion(id: string, v: Omit<VersionRow, 'n'>): number
  dropVersion(id: string, n: number): void
  data(id: string, key: string): string | undefined
  setData(id: string, key: string, value: string | null): void
  dataKeys(id: string): string[]
}

interface Row {
  id: string
  name: string
  icon: string
  version: number
  state: string
  created_at: number
}

const COLUMNS = 'id, name, icon, version, state, created_at'
const fromRow = (r: Row): FeatureRow => ({ id: r.id, name: r.name, icon: r.icon, version: r.version, state: r.state as FeatureState, createdAt: r.created_at })

export class SqliteFeatures implements FeatureStore {
  constructor(private db: Db) {}

  list(): FeatureRow[] {
    return (this.db.prepare(`select ${COLUMNS} from features order by created_at, id`).all() as Row[]).map(fromRow)
  }

  get(id: string): FeatureRow | undefined {
    const r = this.db.prepare(`select ${COLUMNS} from features where id = ?`).get(id) as Row | undefined
    return r && fromRow(r)
  }

  create(f: FeatureRow): void {
    this.db.prepare(`insert into features(${COLUMNS}, updated_at) values (?, ?, ?, ?, ?, ?, ?)`).run(f.id, f.name, f.icon, f.version, f.state, f.createdAt, f.createdAt)
  }

  update(id: string, patch: Partial<Pick<FeatureRow, 'name' | 'icon' | 'version' | 'state'>>, at: number): void {
    const f = this.get(id)
    if (!f) return
    const next = { ...f, ...patch }
    this.db.prepare('update features set name = ?, icon = ?, version = ?, state = ?, updated_at = ? where id = ?').run(next.name, next.icon, next.version, next.state, at, id)
  }

  remove(id: string): void {
    this.db.prepare('delete from feature_data where feature_id = ?').run(id)
    this.db.prepare('delete from feature_versions where feature_id = ?').run(id)
    this.db.prepare('delete from features where id = ?').run(id)
  }

  versions(id: string): VersionRow[] {
    return this.db.prepare('select n, manifest, code, asked, at from feature_versions where feature_id = ? order by n').all(id) as VersionRow[]
  }

  addVersion(id: string, v: Omit<VersionRow, 'n'>): number {
    const last = this.db.prepare('select max(n) as n from feature_versions where feature_id = ?').get(id) as { n: number | null }
    const n = (last.n ?? 0) + 1
    this.db.prepare('insert into feature_versions(feature_id, n, manifest, code, asked, at) values (?, ?, ?, ?, ?, ?)').run(id, n, v.manifest, v.code, v.asked, v.at)
    return n
  }

  dropVersion(id: string, n: number): void {
    this.db.prepare('delete from feature_versions where feature_id = ? and n = ?').run(id, n)
  }

  data(id: string, key: string): string | undefined {
    return (this.db.prepare('select value from feature_data where feature_id = ? and key = ?').get(id, key) as { value: string } | undefined)?.value
  }

  setData(id: string, key: string, value: string | null): void {
    if (value === null) this.db.prepare('delete from feature_data where feature_id = ? and key = ?').run(id, key)
    else this.db.prepare('insert into feature_data(feature_id, key, value) values (?, ?, ?) on conflict(feature_id, key) do update set value = excluded.value').run(id, key, value)
  }

  dataKeys(id: string): string[] {
    return (this.db.prepare('select key from feature_data where feature_id = ? order by key').all(id) as { key: string }[]).map((r) => r.key)
  }
}

export class MemoryFeatures implements FeatureStore {
  private rows = new Map<string, FeatureRow>()
  private kept = new Map<string, VersionRow[]>()
  private notes = new Map<string, Map<string, string>>()

  list(): FeatureRow[] {
    return [...this.rows.values()].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)).map((f) => ({ ...f }))
  }

  get(id: string): FeatureRow | undefined {
    const f = this.rows.get(id)
    return f && { ...f }
  }

  create(row: FeatureRow): void {
    this.rows.set(row.id, { ...row })
  }

  update(id: string, patch: Partial<Pick<FeatureRow, 'name' | 'icon' | 'version' | 'state'>>): void {
    const f = this.rows.get(id)
    if (f) this.rows.set(id, { ...f, ...patch })
  }

  remove(id: string): void {
    this.rows.delete(id)
    this.kept.delete(id)
    this.notes.delete(id)
  }

  versions(id: string): VersionRow[] {
    return [...(this.kept.get(id) ?? [])]
  }

  addVersion(id: string, v: Omit<VersionRow, 'n'>): number {
    const list = this.kept.get(id) ?? []
    const n = (list.at(-1)?.n ?? 0) + 1
    this.kept.set(id, [...list, { ...v, n }])
    return n
  }

  dropVersion(id: string, n: number): void {
    this.kept.set(id, this.versions(id).filter((v) => v.n !== n))
  }

  data(id: string, key: string): string | undefined {
    return this.notes.get(id)?.get(key)
  }

  setData(id: string, key: string, value: string | null): void {
    const notes = this.notes.get(id) ?? new Map<string, string>()
    if (value === null) notes.delete(key)
    else notes.set(key, value)
    this.notes.set(id, notes)
  }

  dataKeys(id: string): string[] {
    return [...(this.notes.get(id)?.keys() ?? [])].sort()
  }
}
