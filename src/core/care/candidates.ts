// D-105b: what might be worth saying, found in code from facts. Pure.
import { t } from '../../shared/i18n'
import type { CalendarEvent } from '../connections/types'
import { clock } from '../logbook/words'
import { clashLine, prepLine } from './lines'

export interface Candidate {
  kind: 'care-clash' | 'care-prep' | 'care-stretch' | 'care-bed' | 'care-push'
  key: string
  title: string
  line: string
  /** Up to three short reasons. */
  because: string[]
}

const DAY = 86_400_000
const GAP = 15 * 60_000
export const short = (s: string): string => (s.length > 40 ? `${s.slice(0, 39).trim()}…` : s)

/** Timed events that overlap, each pair once, soonest first. */
export function overlaps(events: CalendarEvent[]): [CalendarEvent, CalendarEvent][] {
  const timed = events.filter((e) => !e.allDay).sort((a, b) => a.start - b.start)
  const out: [CalendarEvent, CalendarEvent][] = []
  timed.forEach((a, i) => {
    for (const b of timed.slice(i + 1)) if (b.start < a.end && (a.title !== b.title || a.start !== b.start)) out.push([a, b])
  })
  return out
}

/** Midnight to midnight of the day after `now`. */
export function tomorrow(now: number): { from: number; to: number } {
  const from = new Date(now).setHours(24, 0, 0, 0)
  return { from, to: from + DAY }
}

export function dayCandidates(events: CalendarEvent[]): Candidate[] {
  const out: Candidate[] = overlaps(events).map(([a, b]) => ({
    kind: 'care-clash' as const,
    key: `${b.start}:${a.title}:${b.title}`.slice(0, 160),
    title: t('Tomorrow'),
    line: clashLine(short(a.title), short(b.title), clock(b.start)),
    because: [t('Two things on your calendar overlap tomorrow')]
  }))
  const timed = events.filter((e) => !e.allDay)
  for (const e of timed)
    if ((e.others ?? 0) > 0 && timed.some((p) => p !== e && p.end <= e.start && e.start - p.end < GAP))
      out.push({ kind: 'care-prep', key: `${e.start}:${e.title}`.slice(0, 160), title: t('Tomorrow'), line: prepLine(short(e.title), clock(e.start)), because: [t('Other people are in it, and something ends just before')] })
  return out
}
