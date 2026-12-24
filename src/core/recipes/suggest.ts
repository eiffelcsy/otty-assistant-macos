import { createHash } from 'crypto'
import type { Db } from '../store/sqlite'
import { t } from '../../shared/i18n'
import type { Offering } from '../attention'
import type { Offer } from '../attention/offers'

// "Otty could do this for you": after the same kind of question three times in 30 days. Only a count of a scrambled
// key is kept, never the question (D-110).

const WEEK = 7 * 86_400_000
const dayNumber = (d: Date) => d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate()

/** A quick action or tile by its name, else the first five words. Null when there's too little to go by. */
export function askKey(typed: string, action?: string): string | null {
  const words = typed.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  const what = action ?? (words.length >= 3 ? words.slice(0, 5).join(' ') : null)
  return what ? createHash('sha256').update(what).digest('hex').slice(0, 16) : null
}

/** Counts this one and returns how many in the last 30 days. */
export function countAsk(db: Db, key: string, now = new Date()): number {
  db.prepare("insert into counters(kind, key, day, count) values ('ask', ?, ?, 1) on conflict do update set count = count + 1").run(key, dayNumber(now))
  const since = new Date(now)
  since.setDate(since.getDate() - 29)
  return (db.prepare("select sum(count) as n from counters where kind = 'ask' and key = ? and day >= ?").get(key, dayNumber(since)) as { n: number | null }).n ?? 0
}

/** One a week at most, and a key is only ever offered once: a no is for good. */
export function suggestion(key: string, past: Offer[], now: number, show: Offering['show']): Offering | null {
  if (past.some((p) => p.key === key) || (past[0] && now - past[0].at < WEEK)) return null
  return { kind: 'recipe', key, title: t('Do this for you regularly?'), because: [t('You’ve asked this a few times lately')], show }
}
