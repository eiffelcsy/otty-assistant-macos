import type { CalendarItem, DayPage } from '../shared/types'
import { t, uiLocale } from '../shared/i18n'
import { clock, dayKey } from './logbook/words'

// D-105: what the day holds, from the connections: the next event and what's due. Each source has its own time limit
// and cache, and one failing never hides the others. No electron: `core.ts` plugs in the sources.

const LIMIT_MS = 4_000
const TTL = 120_000
const DAY = 86_400_000
const SHOWN = 5

export type DueSource = 'reminders' | 'canvas' | 'otty'
export interface Due {
  title: string
  at: number
  source: DueSource
}

/** A source that isn't connected is null. A failed read rejects. */
export interface DaySources {
  events(from: number, to: number): Promise<CalendarItem[]>
  reminders: () => Promise<{ title: string; due?: number }[]> | null
  canvas: (from: number, to: number) => Promise<{ title: string; due: number }[]> | null
  lookups(): Promise<{ title: string; dueAt: number }[]>
}

export interface DayFacts {
  next?: CalendarItem
  /** Soonest first. */
  due: Due[]
  /** The names of the sources that couldn't be read. */
  failed: string[]
}

const midnight = (now: number, days: number) => new Date(new Date(now).setHours(24 * days, 0, 0, 0)).getTime()

export function createDay(sources: DaySources, now: () => number = Date.now) {
  const cache = new Map<string, { value: unknown; expires: number }>()

  async function read<T>(key: string, name: () => string, failed: string[], get: () => Promise<T[]> | null): Promise<T[]> {
    const hit = cache.get(key)
    if (hit && hit.expires > now()) return hit.value as T[]
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const pending = get()
      if (!pending) return []
      const value = await Promise.race([pending, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('took too long')), LIMIT_MS)))])
      cache.set(key, { value, expires: now() + TTL })
      return value
    } catch (err) {
      console.error(`Could not read ${key} for the day`, err)
      failed.push(name())
      return []
    } finally {
      clearTimeout(timer)
    }
  }

  async function facts(): Promise<DayFacts> {
    const at = now()
    const failed: string[] = []
    const noonTomorrow = midnight(at, 1) + DAY / 2
    const [events, reminders, canvas, lookups] = await Promise.all([
      read('calendar', () => t('your calendar'), failed, () => sources.events(midnight(at, 0), midnight(at, 2))),
      read('reminders', () => t('Reminders'), failed, () => sources.reminders()),
      read('canvas', () => 'Canvas', failed, () => sources.canvas(at, at + 3 * DAY)),
      read('lookups', () => 'Otty', failed, () => sources.lookups())
    ])
    const due: Due[] = [
      ...reminders.flatMap((r) => (r.due !== undefined && r.due < midnight(at, 1) ? [{ title: r.title, at: r.due, source: 'reminders' as const }] : [])),
      ...canvas.filter((c) => c.due <= at + 3 * DAY).map((c) => ({ title: c.title, at: c.due, source: 'canvas' as const })),
      ...lookups.flatMap((l) => (l.dueAt > at && l.dueAt < midnight(at, 1) ? [{ title: l.title, at: l.dueAt, source: 'otty' as const }] : []))
    ].sort((a, b) => a.at - b.at)
    const next = events.filter((e) => !e.allDay && e.start > at && e.start < noonTomorrow).sort((a, b) => a.start - b.start)[0]
    return { ...(next ? { next } : {}), due, failed }
  }

  return { facts, forget: () => cache.clear() }
}

/** "today", "late since Mon", "Fri 23:59". */
function whenWords(due: number, now: number): string {
  const day = new Date(due).toLocaleDateString(uiLocale(), { weekday: 'short' })
  if (due < now) return dayKey(due) === dayKey(now) ? t('late since {when}', { when: clock(due) }) : t('late since {when}', { when: day })
  return dayKey(due) === dayKey(now) ? t('today') : `${day} ${clock(due)}`
}

/** What Home draws: every word chosen here. */
export function dayPage(f: DayFacts, now: number): DayPage {
  const next = f.next
  return {
    ...(next ? { next: { title: next.title, time: dayKey(next.start) === dayKey(now) ? clock(next.start) : t('tomorrow {time}', { time: clock(next.start) }), at: next.start } } : {}),
    due: f.due.slice(0, SHOWN).map((d) => ({ title: d.title, when: whenWords(d.at, now), source: d.source })),
    more: Math.max(0, f.due.length - SHOWN),
    failed: f.failed.map((name) => t('Couldn’t read {name} just now', { name }))
  }
}
