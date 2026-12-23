import type { Manifest } from '../../shared/features/kit'

// When a feature's timers are next due (D-55). Kept with the feature's notes, so they survive a restart.

export interface TimerState {
  /** Started by the feature, by id: when it ends. */
  once: Record<string, number>
  /** A declared timer, by id: when it last ran (or when the feature was added). */
  last: Record<string, number>
}

export const noTimers = (): TimerState => ({ once: {}, last: {} })

function nextAt(clock: string, after: number): number {
  const [h, m] = clock.split(':').map(Number)
  const d = new Date(after)
  d.setHours(h, m, 0, 0)
  if (d.getTime() <= after) d.setDate(d.getDate() + 1)
  return d.getTime()
}

/** Each timer and when it's due. */
export function dueTimes(manifest: Manifest, state: TimerState): [string, number][] {
  if (!manifest.uses.includes('timer')) return []
  const declared = (manifest.timers ?? []).flatMap((t): [string, number][] => {
    const last = state.last[t.id]
    if (last === undefined) return []
    return [[t.id, t.every ? last + t.every * 60_000 : nextAt(t.at!, last)]]
  })
  return [...Object.entries(state.once), ...declared]
}
