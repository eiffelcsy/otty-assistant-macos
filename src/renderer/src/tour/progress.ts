import type { Part } from './steps'

// What's seen and where the tour was left, the window's own like the first run's step (Spec 15, Part 3).

const KEY = 'otty.tour'

export interface Progress {
  seen: string[]
  at?: string
}

/** Anything unreadable, or ids this Otty doesn't have, reads as nothing. */
export function readProgress(parts: Part[]): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<Progress>
    const seen = parts.map((p) => p.id).filter((id) => Array.isArray(saved.seen) && saved.seen.includes(id))
    const at = parts.some((p) => p.stops.some((s) => s.id === saved.at)) ? saved.at : undefined
    return at ? { seen, at } : { seen }
  } catch {
    return { seen: [] }
  }
}

/** The stop on show is remembered (not the end), and a part is seen once its last stop has been shown. */
export function showed(parts: Part[], stopId: string): void {
  const done = parts.find((p) => p.stops.at(-1)?.id === stopId)
  const { seen } = readProgress(parts)
  const next: Progress = { seen: done && !seen.includes(done.id) ? [...seen, done.id] : seen }
  if (parts.some((p) => p.stops.some((s) => s.id === stopId))) next.at = stopId
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Without storage the tour still runs, it just isn't remembered.
  }
}
