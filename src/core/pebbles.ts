import type { Db } from './store/sqlite'
import type { KeptPebble, Look, PebbleKind, PebbleSource } from '../shared/pebbles'
import type { PouchItem } from '../shared/types'
import { parseChecklist } from '../shared/checklist'

// Kept Pebbles, the Pouch (D-77). Kept means kept: a Pebble outlives its chat (`chatGone`), and only "Forget my
// Pouch" empties it. `MemoryPebbles` is the fallback when the database fails.

export interface PebbleStore {
  keep(p: KeptPebble): void
  drop(answerId: string, index: number): void
  /** The kept indexes of one answer's Pebbles. */
  keptIn(answerId: string): number[]
  get(answerId: string, index: number): KeptPebble | undefined
  /** Every kept Pebble, newest kept first. */
  all(): KeptPebble[]
  /** null takes it off its shelf. */
  setShelf(answerId: string, index: number, shelf: string | null): void
  setState(answerId: string, index: number, state: boolean[] | null): void
  /** D-121: its question, and a new version being fetched or waiting. */
  setLook(answerId: string, index: number, look: Look): void
  /** The chat was deleted: its Pebbles stay, named after it. */
  chatGone(chatId: string): void
  clear(): void
  count(): number
}

interface Row {
  chat_id: string
  answer_id: string
  idx: number
  kind: string
  title: string
  drawing: string
  code: string
  kept: number
  chat_title: string | null
  chat_at: number | null
  shelf: string | null
  chat_gone: number
  state: string | null
}

const fromRow = (r: Row): KeptPebble => ({
  chatId: r.chat_id,
  answerId: r.answer_id,
  index: r.idx,
  kind: r.kind as PebbleKind,
  title: r.title,
  drawing: r.drawing as PebbleSource,
  code: r.code,
  kept: r.kept,
  chatTitle: r.chat_title ?? undefined,
  chatAt: r.chat_at ?? undefined,
  shelf: r.shelf ?? undefined,
  chatGone: r.chat_gone === 1,
  ...extra(r.state)
})

/** The `state` column: a checklist's ticks (a list), or for other kinds the question to ask again (D-121). */
function extra(json: string | null): Pick<KeptPebble, 'state' | 'look'> {
  if (!json) return {}
  try {
    const v: unknown = JSON.parse(json)
    if (Array.isArray(v)) return { state: v.map((x) => x === true) }
    return v && typeof v === 'object' && typeof (v as Look).ask === 'string' ? { look: v as Look } : {}
  } catch {
    return {}
  }
}

export class SqlitePebbles implements PebbleStore {
  constructor(private db: Db) {}

  keep(p: KeptPebble): void {
    // A re-keep updates the Pebble but keeps its shelf, so only a fresh keep (or an undo) sets one.
    this.db
      .prepare(
        `insert into pebbles(chat_id, answer_id, idx, kind, title, drawing, code, kept, chat_title, chat_at, shelf, chat_gone, state) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict(answer_id, idx) do update set kind = excluded.kind, title = excluded.title, drawing = excluded.drawing, code = excluded.code, kept = excluded.kept`
      )
      .run(p.chatId, p.answerId, p.index, p.kind, p.title, p.drawing, p.code, p.kept, p.chatTitle ?? null, p.chatAt ?? null, p.shelf ?? null, p.chatGone ? 1 : 0, p.state || p.look ? JSON.stringify(p.state ?? p.look) : null)
  }

  drop(answerId: string, index: number): void {
    this.db.prepare('delete from pebbles where answer_id = ? and idx = ?').run(answerId, index)
  }

  keptIn(answerId: string): number[] {
    return (this.db.prepare('select idx from pebbles where answer_id = ? order by idx').all(answerId) as { idx: number }[]).map((r) => r.idx)
  }

  get(answerId: string, index: number): KeptPebble | undefined {
    const row = this.db.prepare('select * from pebbles where answer_id = ? and idx = ?').get(answerId, index) as Row | undefined
    return row && fromRow(row)
  }

  all(): KeptPebble[] {
    return (this.db.prepare('select * from pebbles order by kept desc').all() as unknown as Row[]).map(fromRow)
  }

  setShelf(answerId: string, index: number, shelf: string | null): void {
    this.db.prepare('update pebbles set shelf = ? where answer_id = ? and idx = ?').run(shelf, answerId, index)
  }

  setState(answerId: string, index: number, state: boolean[] | null): void {
    this.db.prepare('update pebbles set state = ? where answer_id = ? and idx = ?').run(state ? JSON.stringify(state) : null, answerId, index)
  }

  setLook(answerId: string, index: number, look: Look): void {
    this.db.prepare('update pebbles set state = ? where answer_id = ? and idx = ?').run(JSON.stringify(look), answerId, index)
  }

  chatGone(chatId: string): void {
    this.db.prepare('update pebbles set chat_gone = 1 where chat_id = ?').run(chatId)
  }

  clear(): void {
    this.db.exec('delete from pebbles')
  }

  count(): number {
    return (this.db.prepare('select count(*) as n from pebbles').get() as { n: number }).n
  }
}

/** With the database unavailable: kept while Otty runs. */
export class MemoryPebbles implements PebbleStore {
  private rows: KeptPebble[] = []

  keep(p: KeptPebble): void {
    const old = this.get(p.answerId, p.index)
    this.drop(p.answerId, p.index)
    this.rows.push({ ...p, shelf: old?.shelf ?? p.shelf, state: old ? old.state : p.state, look: old ? old.look : p.look })
  }

  drop(answerId: string, index: number): void {
    this.rows = this.rows.filter((r) => !(r.answerId === answerId && r.index === index))
  }

  keptIn(answerId: string): number[] {
    return this.rows.filter((r) => r.answerId === answerId).map((r) => r.index).sort((a, b) => a - b)
  }

  get(answerId: string, index: number): KeptPebble | undefined {
    return this.rows.find((r) => r.answerId === answerId && r.index === index)
  }

  all(): KeptPebble[] {
    return [...this.rows].sort((a, b) => b.kept - a.kept)
  }

  setShelf(answerId: string, index: number, shelf: string | null): void {
    const row = this.get(answerId, index)
    if (row) row.shelf = shelf ?? undefined
  }

  setState(answerId: string, index: number, state: boolean[] | null): void {
    const row = this.get(answerId, index)
    if (row) row.state = state ?? undefined
  }

  setLook(answerId: string, index: number, look: Look): void {
    const row = this.get(answerId, index)
    if (row) row.look = look
  }

  chatGone(chatId: string): void {
    for (const r of this.rows) if (r.chatId === chatId) r.chatGone = true
  }

  clear(): void {
    this.rows = []
  }

  count(): number {
    return this.rows.length
  }
}

/** What the Pouch shows, one line per kept Pebble. The one read-only query, so later features share it. */
export function pouchItems(store: PebbleStore): PouchItem[] {
  return store.all().map((p) => ({
    answerId: p.answerId,
    index: p.index,
    kind: p.kind,
    title: p.title,
    drawing: p.drawing,
    code: p.code,
    ...(p.shelf !== undefined ? { shelf: p.shelf } : {}),
    ...(p.chatGone ? {} : { chatId: p.chatId }),
    ...(p.state ? { state: p.state } : {}),
    ...(p.look ? { refresh: { ...(p.look.job ? { checking: true as const } : {}), ...(p.look.fresh ? { fresh: p.look.fresh } : {}) } } : {}),
    chatTitle: p.chatTitle || 'A chat',
    chatAt: p.chatAt ?? p.kept,
    kept: p.kept
  }))
}

// Put back: the row leaves the Pouch, and main keeps it 30 s so Undo can bring it back.
const UNDO_MS = 30_000
const dropped = new Map<string, { row: KeptPebble; timer: ReturnType<typeof setTimeout> }>()
const slot = (answerId: string, index: number) => `${answerId}\u0000${index}`

export function putBack(store: PebbleStore, answerId: string, index: number): boolean {
  const row = store.get(answerId, index)
  if (!row) return false
  store.drop(answerId, index)
  const key = slot(answerId, index)
  clearTimeout(dropped.get(key)?.timer)
  const timer = setTimeout(() => dropped.delete(key), UNDO_MS)
  timer.unref()
  dropped.set(key, { row, timer })
  return true
}

export function undoPutBack(store: PebbleStore, answerId: string, index: number): boolean {
  const key = slot(answerId, index)
  const found = dropped.get(key)
  if (!found) return false
  clearTimeout(found.timer)
  dropped.delete(key)
  store.keep(found.row)
  return true
}

/** Ticks one step of a kept checklist, or with step -1 clears them all. Only a checklist, and only a step it has. */
export function checkStep(store: PebbleStore, answerId: string, index: number, step: number, on: boolean): void {
  const row = store.get(answerId, index)
  const list = row?.kind === 'checklist' ? parseChecklist(row.code) : null
  if (!row || !list || step >= list.steps.length) return
  if (step < 0) return store.setState(answerId, index, null)
  store.setState(answerId, index, list.steps.map((_, i) => (i === step ? on : row.state?.[i] === true)))
}
