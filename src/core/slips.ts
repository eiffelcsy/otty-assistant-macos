import type { DatabaseSync } from 'node:sqlite'
import { hunks, isChange, wordDiff } from '../shared/diff'
import { isMostlyHan } from '../shared/script'
import { maskSecrets } from '../shared/secrets'
import type { Slip } from '../shared/types'
import { isSecret } from './memory/guard'
import { database } from './store'

// The writing mistakes that keep coming back (ROADMAP 4.11). Only small pairs of words and a count are kept, never the
// sentence they were in.

export type Pair = Pick<Slip, 'was' | 'now' | 'kind'>

const MAX_WORDS = 4
const MAX_HAN = 8

const small = (s: string): boolean => {
  const han = s.match(/\p{Script=Han}/gu)?.length ?? 0
  return han ? [...s].length <= MAX_HAN : s.split(/\s+/).length <= MAX_WORDS
}

/** A capital that isn't just a case fix is likely a name. */
const named = (was: string, now: string): boolean => was.toLowerCase() !== now.toLowerCase() && /(?<![\p{L}’'])(?!I(?![\p{L}]))\p{Lu}/u.test(`${was} ${now}`)

const letters = (s: string) => s.replace(/[^\p{L}]/gu, '').toLowerCase()

function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 2) return false
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length] <= 2
}

function kindOf(was: string, now: string): string {
  const article = /^(a|an|the)$/i
  if (article.test(was) || article.test(now)) return 'article'
  if (letters(was) === letters(now)) return 'punctuation'
  if (/\s|\p{Script=Han}/u.test(was + now)) return ''
  const [short, long] = was.length <= now.length ? [was, now] : [now, was]
  if (long.startsWith(short) || /(ed|ing)$/.test(long)) return 'ending'
  return near(was.toLowerCase(), now.toLowerCase()) ? 'spelling' : 'word choice'
}

/** The pairs worth remembering from a proofread: the changes the user took (`kept` ones were left as they were). */
export function pairsFrom(source: string, fixed: string, kept: ReadonlySet<number>): Pair[] {
  const parts = wordDiff(source, fixed)
  if (!parts) return []
  return hunks(parts)
    .filter(isChange)
    .flatMap((h, i) => {
      const [was, now] = [h.was.trim(), h.now.trim()]
      if (kept.has(i) || !was || !now || was === now) return []
      if (!small(was) || !small(now) || /\p{N}/u.test(was + now) || named(was, now)) return []
      if ([was, now].some((s) => isSecret(s) || maskSecrets(s).hidden > 0)) return []
      return [{ was, now, kind: kindOf(was, now) }]
    })
}

export const slipLang = (text: string): string => (isMostlyHan(text) ? 'zh' : 'en')

export interface SlipStore {
  add(lang: string, pair: Pair, now?: number): void
  /** Made more than once, most often first. */
  recurring(lang?: string): Slip[]
  remove(id: number): void
  clear(): void
}

export class SqliteSlips implements SlipStore {
  constructor(private db: DatabaseSync) {}

  add(lang: string, { was, now, kind }: Pair, at = Date.now()): void {
    this.db
      .prepare('insert into slips(lang, was, now, kind, last_at) values (?, ?, ?, ?, ?) on conflict(lang, was, now) do update set count = count + 1, last_at = excluded.last_at')
      .run(lang, was, now, kind, at)
  }

  recurring(lang?: string): Slip[] {
    return this.db
      .prepare('select id, lang, was, now, kind, count from slips where count >= 2 and (? is null or lang = ?) order by count desc, last_at desc')
      .all(lang ?? null, lang ?? null)
      .map((r) => ({ ...r }) as unknown as Slip)
  }

  remove(id: number): void {
    this.db.prepare('delete from slips where id = ?').run(id)
  }

  clear(): void {
    this.db.exec('delete from slips')
  }
}

export class MemorySlips implements SlipStore {
  private rows: (Slip & { at: number })[] = []
  private ids = 0

  add(lang: string, { was, now, kind }: Pair, at = Date.now()): void {
    const had = this.rows.find((r) => r.lang === lang && r.was === was && r.now === now)
    if (had) Object.assign(had, { count: had.count + 1, at })
    else this.rows.push({ id: ++this.ids, lang, was, now, kind, count: 1, at })
  }

  recurring(lang?: string): Slip[] {
    return this.rows
      .filter((r) => r.count >= 2 && (!lang || r.lang === lang))
      .sort((a, b) => b.count - a.count || b.at - a.at)
      .map(({ at: _at, ...s }) => s)
  }

  remove(id: number): void {
    this.rows = this.rows.filter((r) => r.id !== id)
  }

  clear(): void {
    this.rows = []
  }
}

let saved: SqliteSlips | null = null
const unsaved = new MemorySlips()
export function slipStore(): SlipStore {
  try {
    return (saved ??= new SqliteSlips(database()))
  } catch (err) {
    console.error('Could not open writing mistakes', err)
    return unsaved
  }
}

/** The line a proofread's question carries, so its reason can say one comes up a lot. */
export function slipNote(store: SlipStore, source: string): string {
  const top = store.recurring(slipLang(source)).slice(0, 5)
  if (!top.length) return ''
  return `[Mistakes I keep making: ${top.map((s) => `“${s.was}” → “${s.now}”`).join(', ')}. If you fix one of these here, you may say once that it comes up a lot.]`
}
