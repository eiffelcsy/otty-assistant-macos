// The morning note (D-93): when it's due, worked out without a Mac, so main's timer and Settings agree.

/** The times Settings offers. Anything else a window sends is refused (`SETTABLE.morningNote`). */
export const MORNING_TIMES = ['06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00'] as const

export const isMorningTime = (x: unknown): x is string => typeof x === 'string' && (MORNING_TIMES as readonly string[]).includes(x)

/** A late note is no use: after noon the day's note is skipped. */
const LAST_HOUR = 12

/** The local day, "2026-12-03", so a note is made once a day. */
export const localDay = (at: number): string => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Today at the set time, in local time. */
export function morningAt(time: string, now: number): number {
  const [h, m] = time.split(':').map(Number)
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime()
}

/** Due now: the time has come today, it's still morning, and today's note isn't made yet. */
export function morningDue(time: string | null, made: string | null, now: number): boolean {
  if (!isMorningTime(time) || made === localDay(now)) return false
  return now >= morningAt(time, now) && new Date(now).getHours() < LAST_HOUR
}

/** How long until the next set time, today's if it's still ahead, else tomorrow's. */
export function untilNextMorning(time: string, now: number): number {
  const today = morningAt(time, now)
  if (today > now) return today - now
  const d = new Date(now)
  const [h, m] = time.split(':').map(Number)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, h, m).getTime() - now
}
