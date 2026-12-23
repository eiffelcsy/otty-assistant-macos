import { randomUUID } from 'node:crypto'
import { KEEPSAKES, PROMISE_CHARS, PROMISES_MAX, SNACKS_A_DAY, SNACKS_WAITING, type DenEvent, type DenPage, type DenStats, type KeepsakeId, type StoryItem } from '../shared/den'
import type { Db } from './store/sqlite'

// The den's store and rules (D-124). Never calls a model, and nothing here lowers a count except eating.

export interface PromiseRow {
  id: string
  text: string
  at: number
  /** The end of its day; null comes back every day. */
  dueAt: number | null
  keptAt: number | null
  droppedAt: number | null
}

export interface DenStore {
  /** Counts under the den's own keys, per local day (YYYYMMDD). */
  add(key: string, day: number, n: number): void
  sum(prefix: string, fromDay?: number): number
  keepsakes(): { id: string; at: number; seen: boolean }[]
  /** Does nothing if it's already there. */
  keep(id: KeepsakeId, at: number): void
  seen(): void
  promises(): PromiseRow[]
  put(row: PromiseRow): void
  /** When the den was last started again, or 0. */
  since(): number
  /** What the other stores say has happened for the first time since `after`. */
  firsts(after: number): { id: KeepsakeId; at: number }[]
  goals(after: number): { title: string; at: number }[]
  made(from: number): { words: number; kept: number; lookups: number }
  /** Empties the den and remembers when. */
  clear(now: number): void
}

/** How many words, documents and kept drawings make "a hundred things". */
const HUNDRED = 100

export class SqliteDen implements DenStore {
  constructor(private db: Db) {}

  add(key: string, day: number, n: number): void {
    this.db.prepare("insert into counters(kind, key, day, count) values ('den', ?, ?, ?) on conflict do update set count = count + excluded.count").run(key, day, n)
  }

  sum(prefix: string, fromDay = 0): number {
    return this.one("select coalesce(sum(count), 0) as n from counters where kind = 'den' and substr(key, 1, ?) = ? and day >= ?", prefix.length, prefix, fromDay)
  }

  keepsakes() {
    const rows = this.db.prepare('select id, at, ref from keepsakes order by at').all() as { id: string; at: number; ref: string | null }[]
    return rows.map((r) => ({ id: r.id, at: r.at, seen: r.ref === 'seen' }))
  }

  keep(id: KeepsakeId, at: number): void {
    this.db.prepare("insert or ignore into keepsakes(id, at, kind, title) values (?, ?, ?, '')").run(id, at, id)
  }

  seen(): void {
    this.db.exec("update keepsakes set ref = 'seen'")
  }

  promises(): PromiseRow[] {
    return this.db.prepare('select id, text, at, due_at as dueAt, kept_at as keptAt, dropped_at as droppedAt from promises order by at').all() as PromiseRow[]
  }

  put(p: PromiseRow): void {
    this.db
      .prepare(
        `insert into promises(id, text, at, due_at, kept_at, dropped_at) values (?, ?, ?, ?, ?, ?)
         on conflict(id) do update set kept_at = excluded.kept_at, dropped_at = excluded.dropped_at`
      )
      .run(p.id, p.text, p.at, p.dueAt, p.keptAt, p.droppedAt)
  }

  since(): number {
    return this.one("select coalesce(max(count), 0) as n from counters where kind = 'den' and key = 'since'")
  }

  firsts(after: number): { id: KeepsakeId; at: number }[] {
    const first: [KeepsakeId, string][] = [
      ['goal', "select min(updated_at) as n from goals where state = 'done' and updated_at > ?"],
      ['document', 'select min(created_at) as n from docs where created_at > ?'],
      ['word', 'select min(created_at) as n from phrases where created_at > ?'],
      ['routine', 'select min(created_at) as n from routines where created_at > ?'],
      ['feature', 'select min(created_at) as n from features where created_at > ?'],
      ['keep', 'select min(kept) as n from pebbles where kept > ?'],
      ['calendar', "select min(created) as n from events where made_by = 'otty' and created > ?"]
    ]
    const found = first.flatMap(([id, sql]) => {
      const at = this.one(sql, after)
      return at ? [{ id, at }] : []
    })
    const things = this.one(
      'select (select count(*) from pebbles where kept > ?) + (select count(*) from docs where created_at > ?) + (select count(*) from phrases where created_at > ?) as n',
      after,
      after,
      after
    )
    return things >= HUNDRED ? [...found, { id: 'hundred', at: Date.now() }] : found
  }

  goals(after: number) {
    return this.db.prepare("select title, updated_at as at from goals where state = 'done' and updated_at > ?").all(after) as { title: string; at: number }[]
  }

  made(from: number) {
    return {
      words: this.one('select count(*) as n from phrases where created_at >= ?', from),
      kept: this.one('select count(*) as n from pebbles where kept >= ?', from),
      lookups: this.one("select coalesce(sum(count), 0) as n from counters where kind = 'usage' and key = 'jobs' and day >= ?", dayNumber(from))
    }
  }

  clear(now: number): void {
    this.db.exec("delete from keepsakes; delete from promises; delete from counters where kind = 'den'")
    this.add('since', 0, now)
  }

  private one(sql: string, ...args: unknown[]): number {
    return Number((this.db.prepare(sql).get(...args) as { n: number | null } | undefined)?.n ?? 0)
  }
}

/** The fallback when the database fails: kept while Otty runs. Nothing to read from other stores. */
export class MemoryDen implements DenStore {
  private counts = new Map<string, number>()
  private kept = new Map<string, { at: number; seen: boolean }>()
  private rows = new Map<string, PromiseRow>()
  private started = 0

  add(key: string, day: number, n: number): void {
    const k = `${key}\n${day}`
    this.counts.set(k, (this.counts.get(k) ?? 0) + n)
  }
  sum(prefix: string, fromDay = 0): number {
    let total = 0
    for (const [k, n] of this.counts) {
      const [key, day] = k.split('\n')
      if (key.startsWith(prefix) && Number(day) >= fromDay) total += n
    }
    return total
  }
  keepsakes() {
    return [...this.kept].map(([id, k]) => ({ id, ...k })).sort((a, b) => a.at - b.at)
  }
  keep(id: KeepsakeId, at: number): void {
    if (!this.kept.has(id)) this.kept.set(id, { at, seen: false })
  }
  seen(): void {
    for (const k of this.kept.values()) k.seen = true
  }
  promises(): PromiseRow[] {
    return [...this.rows.values()].sort((a, b) => a.at - b.at)
  }
  put(row: PromiseRow): void {
    this.rows.set(row.id, { ...row })
  }
  since(): number {
    return this.started
  }
  firsts(): { id: KeepsakeId; at: number }[] {
    return []
  }
  goals(): { title: string; at: number }[] {
    return []
  }
  made() {
    return { words: 0, kept: 0, lookups: 0 }
  }
  clear(now: number): void {
    this.counts.clear()
    this.kept.clear()
    this.rows.clear()
    this.started = now
  }
}

/** Local date as YYYYMMDD, as the other counters use. */
const dayNumber = (d: number | Date) => {
  const x = new Date(d)
  return x.getFullYear() * 10_000 + (x.getMonth() + 1) * 100 + x.getDate()
}
const startOfDay = (now: number) => new Date(now).setHours(0, 0, 0, 0)
const endOfDay = (now: number) => new Date(now).setHours(23, 59, 59, 999)

export function createDen(store: () => DenStore, enabled: () => boolean, clock: () => number = () => Date.now()) {
  const snacks = () => Math.max(0, store().sum('snack:') - store().sum('eaten'))

  const snack = (key: string) => {
    const day = dayNumber(clock())
    const today = store().sum('snack:', day)
    // One of each kind a day, a few a day, a few waiting.
    if (store().sum(`snack:${key}`, day) || today >= SNACKS_A_DAY || snacks() >= SNACKS_WAITING) return
    store().add(`snack:${key}`, day, 1)
  }

  /** Today's promises: one-offs made today, and the every-day ones. Yesterday's are simply not here. */
  const live = () => store().promises().filter((p) => !p.droppedAt && (p.dueAt === null || p.dueAt >= clock()))
  const keptToday = (p: PromiseRow) => p.keptAt !== null && p.keptAt >= startOfDay(clock())

  const story = (keepsakes: { id: KeepsakeId; at: number }[]): StoryItem[] => {
    const items: StoryItem[] = [
      ...keepsakes.map((k) => ({ kind: 'keepsake' as const, id: k.id, at: k.at })),
      ...store()
        .goals(store().since())
        .map((g) => ({ kind: 'goal' as const, title: g.title, at: g.at }))
    ]
    const began = keepsakes.find((k) => k.id === 'question')?.at
    if (began) {
      const after = (months: number) => new Date(began).setMonth(new Date(began).getMonth() + months)
      if (after(1) <= clock()) items.push({ kind: 'month', at: after(1) })
      for (let years = 1; after(years * 12) <= clock(); years++) items.push({ kind: 'year', years, at: after(years * 12) })
    }
    return items.sort((a, b) => b.at - a.at)
  }

  const page = (): DenPage => {
    const s = store()
    for (const f of s.firsts(s.since())) s.keep(f.id, f.at)
    const known = s.keepsakes().flatMap((k) => (KEEPSAKES.includes(k.id as KeepsakeId) ? [{ id: k.id as KeepsakeId, at: k.at, fresh: !k.seen }] : []))
    s.seen()
    const month = new Date(clock())
    month.setDate(1)
    month.setHours(0, 0, 0, 0)
    const from = Math.max(month.getTime(), s.since())
    const stats: DenStats = { ...s.made(from), promises: s.sum('kept:', dayNumber(from)) }
    return {
      keepsakes: known,
      snacks: snacks(),
      promises: live().map((p) => ({ id: p.id, text: p.text, everyDay: p.dueAt === null, kept: keptToday(p) })),
      story: story(known),
      stats
    }
  }

  return {
    /** Never throws: the den must never be the reason something else fails. */
    did(event: DenEvent): void {
      try {
        if (!enabled()) return
        snack(event)
        if (event !== 'phrase') store().keep(event, clock())
      } catch (err) {
        console.error('Could not note something for the den', err)
      }
    },
    page: (): DenPage | null => (enabled() ? page() : null),
    eat(): DenPage | null {
      if (!enabled()) return null
      if (snacks() > 0) store().add('eaten', dayNumber(clock()), 1)
      return page()
    },
    promise(text: string, everyDay: boolean): DenPage | null {
      if (!enabled()) return null
      const words = text.replace(/\s+/g, ' ').trim().slice(0, PROMISE_CHARS)
      if (words && live().length < PROMISES_MAX) {
        store().put({ id: randomUUID(), text: words, at: clock(), dueAt: everyDay ? null : endOfDay(clock()), keptAt: null, droppedAt: null })
      }
      return page()
    },
    tick(id: string, on: boolean): DenPage | null {
      if (!enabled()) return null
      const row = live().find((p) => p.id === id)
      if (row && keptToday(row) !== on) {
        store().put({ ...row, keptAt: on ? clock() : null })
        const day = dayNumber(clock())
        // Unticking takes nothing back, so ticking again gives nothing more.
        if (on && !store().sum(`kept:${id}`, day)) {
          store().add(`kept:${id}`, day, 1)
          snack(`promise:${id}`)
          store().keep('promise', clock())
        }
      }
      return page()
    },
    drop(id: string): DenPage | null {
      if (!enabled()) return null
      const row = live().find((p) => p.id === id)
      if (row) store().put({ ...row, droppedAt: clock() })
      return page()
    },
    reset(): DenPage | null {
      store().clear(clock())
      return enabled() ? page() : null
    }
  }
}

export type Den = ReturnType<typeof createDen>

let den: Den | null = null
export function setDen(d: Den | null): void {
  den = d
}

/** Says something happened, for the den's snack and keepsake. Does nothing until main plugs one in. */
export function denDid(event: DenEvent): void {
  den?.did(event)
}
