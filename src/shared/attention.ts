import { localDay } from './morning'

// The attention budget (AUTONOMY.md): everything Otty brings up unprompted shares it. One thing a day at most, and
// each Not now doubles the wait, so a pet never becomes a nuisance. Taking Otty up on something sets it back to a day.

export interface Attention {
  /** The local day Otty last brought something up: "2026-12-22". */
  day: string
  /** Days to wait after it. */
  gap: number
}

const MAX_GAP = 8

export function mayBringUp(a: Attention | undefined, now: number): boolean {
  if (!a) return true
  const next = new Date(`${a.day}T00:00`)
  next.setDate(next.getDate() + a.gap)
  return now >= next.getTime()
}

export const broughtUp = (a: Attention | undefined, now: number): Attention => ({ day: localDay(now), gap: a?.gap ?? 1 })

export const reacted = (a: Attention, welcome: boolean): Attention => ({ ...a, gap: welcome ? 1 : Math.min(a.gap * 2, MAX_GAP) })
