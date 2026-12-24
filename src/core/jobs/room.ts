import { estimateTokens } from '../files/budget'
import { withoutUrls } from '../knownUrls'
import type { Message } from '../providers'

// Room for long jobs (ROADMAP 1.7), in code only. Old pages are swapped for a stub in what's sent; the saved steps stay
// whole, and trust (known addresses) always reads those. Plus the two ways a job goes nowhere: reading the same thing
// again, and rounds that bring nothing new.

const NO_WINDOW = 40_000
const KEEP_PAGES = 4
/** How far down one masking goes, so the prefix is rewritten rarely and the cache holds in between. */
const LOW = 35 / 60
const EVERY = 8

const PAGE = /^(?:# (.*)\n)?Source: (\S+)\n\n/
const FOUND = /^[ \t]*(?:\*\*)?Found[:：](?:\*\*)?[ \t]*(.+)$/gm
const READ_ALREADY = 'You read this already: '
const SEARCHED_ALREADY = 'You searched for this already. Use what it found.'

/** Where masking starts, in tokens. */
export const roomLine = (window?: number): number => (window ? Math.floor(window * 0.6) : NO_WINDOW)

export const tokensIn = (history: readonly Message[]): number => history.reduce((n, m) => n + estimateTokens(JSON.stringify(m)), 0)

interface Result {
  at: number
  name: string
  args: Record<string, unknown>
  text: string
}

/** Every tool result in order, with the call it answered. */
function results(history: readonly Message[]): Result[] {
  const calls = new Map<string, { name: string; args: Record<string, unknown> }>()
  const out: Result[] = []
  history.forEach((m, at) => {
    if (m.role === 'assistant') {
      for (const c of m.tool_calls ?? []) {
        let args: Record<string, unknown> = {}
        try {
          args = JSON.parse(c.function.arguments || '{}')
        } catch {
          // Bad JSON from the model: the tool saw empty args.
        }
        calls.set(c.id, { name: c.function.name, args })
      }
    }
    if (m.role === 'tool') {
      const call = calls.get(m.tool_call_id)
      if (call) out.push({ at, ...call, text: m.content })
    }
  })
  return out
}

/** The "Found:" line the model wrote about the page at `at`, or the page's first words. */
function findingFor(history: readonly Message[], at: number): string {
  let nth = 0
  for (let i = at - 1; i >= 0 && history[i].role === 'tool'; i--) nth++
  const next = history.slice(at + 1).find((m) => m.role === 'assistant')
  const lines = typeof next?.content === 'string' ? [...next.content.matchAll(FOUND)].map((f) => f[1].trim()) : []
  const body = (history[at] as { content: string }).content.replace(PAGE, '')
  return (lines[nth] ?? body.replace(/\s+/g, ' ').trim().slice(0, 200)).slice(0, 400)
}

function stub(history: readonly Message[], at: number): string {
  const [, title = 'a page', url] = PAGE.exec((history[at] as { content: string }).content)!
  return `[Read earlier: "${title}" ${url} Notes: ${withoutUrls(findingFor(history, at))}]`
}

/** Once over the line, shortens pages older than the last four until it's well under. Returns how many; edits in place. */
export function maskPages(history: Message[], window?: number): number {
  const line = roomLine(window)
  let total = tokensIn(history)
  if (total <= line) return 0
  const pages = results(history).filter((r) => r.name === 'read_page' && PAGE.test(r.text))
  // Stubs are worked out from the history as it is, before any of it changes.
  const stubs = pages.slice(0, -KEEP_PAGES).map((r) => ({ at: r.at, text: stub(history, r.at) }))
  let masked = 0
  for (const s of stubs) {
    if (total <= line * LOW) break
    const m = history[s.at] as Extract<Message, { role: 'tool' }>
    total -= estimateTokens(m.content) - estimateTokens(s.text)
    history[s.at] = { ...m, content: s.text }
    masked++
  }
  return masked
}

const href = (url: unknown): string => {
  try {
    return new URL(String(url)).href
  } catch {
    return String(url)
  }
}
const words = (q: unknown): string => String(q).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ')
/** A result that brought something back: not a refusal, an error about a repeat, or a failed read. */
const fresh = (r: Result): boolean => (r.name === 'read_page' ? PAGE.test(r.text) : !r.text.startsWith(SEARCHED_ALREADY) && r.text !== 'The user declined.' && !r.text.startsWith('Tool failed'))

/** Words for the model when it asks for something this job already has, or null. */
export function readAlready(history: readonly Message[], name: string, args: Record<string, unknown>): string | null {
  if (name !== 'read_page' && name !== 'search_web') return null
  const had = results(history).find((r) =>
    r.name === name && fresh(r) && (name === 'read_page' ? href(r.args.url) === href(args.url) : words(r.args.query) === words(args.query))
  )
  if (!had) return null
  return name === 'read_page' ? READ_ALREADY + stub(history, had.at) : SEARCHED_ALREADY
}

const LOOKUPS = new Set(['search_web', 'read_page', 'delegate'])

/** True when looking further is going nowhere: two empty rounds in a row, or eight lookups with no new finding. */
export function goingNowhere(history: readonly Message[]): boolean {
  const all = results(history)
  const seen = new Set<string>()
  const found = new Set<string>()
  let empty = 0
  let lookups = 0
  let news = 0
  let at = 0
  for (const m of history) {
    if (m.role !== 'assistant' || !m.tool_calls?.length) continue
    const ids = new Set(m.tool_calls.map((c) => c.id))
    const round = all.filter((r) => LOOKUPS.has(r.name) && ids.has((history[r.at] as { tool_call_id: string }).tool_call_id))
    if (!round.length) continue
    at = 0
    for (const r of round) {
      const body = r.text.replace(PAGE, '')
      const isNew = fresh(r) && !seen.has(body)
      if (isNew) {
        seen.add(body)
        at++
      }
      lookups++
      // A search only finds places to look; a page or a part's report is what brings a finding.
      const finding = r.name === 'search_web' || !isNew ? null : r.name === 'read_page' ? findingFor(history, r.at) : body
      if (finding && !found.has(finding)) {
        found.add(finding)
        news++
      }
      if (lookups % EVERY === 0) {
        if (!news) return true
        news = 0
      }
    }
    empty = at ? 0 : empty + 1
    if (empty >= 2) return true
  }
  return false
}
