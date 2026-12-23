import { LIMITS } from '../jobs/limits'
import { JOB_TOOLS, ruleOfTwo, SAFETY, safetyOf, type ToolName } from '../toolSafety'

// What a run may do (D-100): plain data and pure functions. A run's scope can only ever be narrowed, in code.

export interface Scope {
  /** Tool names it may use. */
  tools: string[]
  /** Hosts it may read. Null: any public site, by the usual asking. */
  sites: string[] | null
  /** Connection kinds it may read. */
  sources: string[]
  limits: { rounds: number; lookups: number; workMs: number }
}

const jobLimits = () => ({ rounds: LIMITS.rounds, lookups: LIMITS.lookups, workMs: LIMITS.workMs })

export const PUBLIC_SCOPE: Scope = { tools: [...JOB_TOOLS], sites: null, sources: [], limits: jobLimits() }

/** Their rows say words may leave; from Apple Mail alone they don't, and a run only ever has Apple Mail. */
const APPLE_MAIL = new Set(['mail_search', 'mail_read'])

/** Tools that read the user's own things, and can't send anything out or change anything; and sums. */
export const PRIVATE_TOOLS: ReadonlySet<string> = new Set(
  (Object.keys(SAFETY) as ToolName[]).filter((n) => {
    const s = SAFETY[n]
    // A kept file belongs to its chat, and earlier chats are only a chat's to look through; a run has neither.
    return n === 'calculate' || APPLE_MAIL.has(n) || (n !== 'read_file' && n !== 'recall_chats' && s.reads === 'private' && !s.leaves && s.changes === 'nothing')
  })
)

/** The connections each private tool reads. Otty's own calendar is always a source, so it isn't listed. */
const SOURCES: Record<string, string[]> = {
  calendar_events: ['apple', 'google', 'microsoft'],
  calendar_free: ['apple', 'google', 'microsoft'],
  mail_search: ['applemail'],
  mail_read: ['applemail'],
  reminders_due: ['apple'],
  canvas_due: ['canvas'],
  canvas_announcements: ['canvas']
}

export function privateScope(tools: string[] = [...PRIVATE_TOOLS]): Scope {
  const mine = tools.filter((t) => PRIVATE_TOOLS.has(t))
  return { tools: mine, sites: [], sources: [...new Set(mine.flatMap((t) => SOURCES[t] ?? []))], limits: jobLimits() }
}

export class ScopeError extends Error {}

/** Exact host, or a subdomain of a listed one. */
const covers = (sites: string[], host: string): boolean => {
  const h = host.toLowerCase()
  return sites.some((s) => h === s.toLowerCase() || h.endsWith(`.${s.toLowerCase()}`))
}

/** Whether a page is on the list. No list (null or left out) means any site. */
export function onSites(url: URL, sites: string[] | null | undefined): boolean {
  return !sites || covers(sites, url.hostname)
}

/** The parent's scope with `asked` in place of what it names. Refuses anything the parent lacks; never trims. */
export function narrow(parent: Scope, asked: Partial<Scope>): Scope {
  const refuse = (what: string): never => {
    throw new ScopeError(`A run can't be given more than its parent has: ${what}.`)
  }
  for (const t of asked.tools ?? []) if (!parent.tools.includes(t)) refuse(`the tool ${t}`)
  if (asked.sites !== undefined && parent.sites !== null) {
    if (asked.sites === null) refuse('every site')
    for (const s of asked.sites!) if (!covers(parent.sites, s)) refuse(`the site ${s}`)
  }
  for (const s of asked.sources ?? []) if (!parent.sources.includes(s)) refuse(`the source ${s}`)
  const limits = asked.limits ?? parent.limits
  for (const k of ['rounds', 'lookups', 'workMs'] as const) if (!(limits[k] <= parent.limits[k])) refuse(`more ${k}`)
  const sites = asked.sites === undefined ? parent.sites : asked.sites
  return {
    tools: [...(asked.tools ?? parent.tools)],
    sites: sites && [...sites],
    sources: [...(asked.sources ?? parent.sources)],
    limits: { rounds: limits.rounds, lookups: limits.lookups, workMs: limits.workMs }
  }
}

/** Throws unless a run may really hold this: read-only, the Rule of Two, and no way out beside anything private. */
export function checkScope(s: Scope): void {
  ruleOfTwo(s.tools.filter((t) => !APPLE_MAIL.has(t) || s.sources.some((x) => x === 'gmail' || x === 'microsoft')), false)
  const rows = s.tools.map((t) => safetyOf(t)!)
  if (rows.some((r) => r.changes !== 'nothing')) throw new ScopeError('A run can’t change things.')
  const onlineMail = s.sources.some((x) => x === 'gmail' || x === 'microsoft')
  const leaves = s.tools.some((t, i) => rows[i].leaves && (onlineMail || !APPLE_MAIL.has(t)))
  if (rows.some((r) => r.reads === 'private') && leaves) throw new ScopeError('A run that reads private things can’t send anything out.')
}

const words = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === 'string')
const count = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0

/** A scope as read from the database. Damaged reads as null, never as something wider. */
export function cleanScope(x: unknown): Scope | null {
  const s = x as Partial<Scope> | null
  const l = s?.limits
  if (!s || !words(s.tools) || !words(s.sources) || !(s.sites === null || words(s.sites))) return null
  if (!l || !count(l.rounds) || !count(l.lookups) || !count(l.workMs)) return null
  return { tools: s.tools, sites: s.sites, sources: s.sources, limits: { rounds: l.rounds, lookups: l.lookups, workMs: l.workMs } }
}
