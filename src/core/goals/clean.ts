import type { GoalDraft } from '../../shared/plans'

// D-110: a goal's words and dates, checked whoever wrote them.

export const STEPS_MAX = 12
export const TITLE = 80

export const line = (x: unknown, max: number): string => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** "2027-01-08" as 9:00 that day, the Mac's time. Null for anything that isn't a real day. */
export function dayAt(x: unknown): number | null {
  const m = typeof x === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(x) : null
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 9)
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d.getTime() : null
}

export function dayOf(at: number): string {
  const d = new Date(at)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

export function cleanGoal(x: unknown): GoalDraft | null {
  const g = x as Record<string, unknown> | null
  const title = line(g?.title, TITLE)
  if (!g || !title) return null
  const steps = (Array.isArray(g.steps) ? g.steps : []).slice(0, STEPS_MAX).flatMap((s: Record<string, unknown> | null) => {
    const step = line(s?.title, TITLE)
    if (!step) return []
    return [{ title: step, who: s?.who === 'otty' ? ('otty' as const) : ('user' as const), ...(dayAt(s?.due) !== null ? { due: s!.due as string } : {}) }]
  })
  return { title, why: line(g.why, 200), ...(dayAt(g.due) !== null ? { due: g.due as string } : {}), steps }
}
