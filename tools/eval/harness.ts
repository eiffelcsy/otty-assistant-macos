import { runLoop } from '../../src/core/loop'
import { turnHints } from '../../src/core/hints'
import { onlyOwnWords } from '../../src/core/ownWords'
import { jobPrompt, systemPrompt } from '../../src/core/prompts'
import { toolDefs } from '../../src/core/tools'
import { webSetup } from '../../src/core/tools/web'
import { getStored } from '../../src/core/settings'
import { CHAT_TOOLS, JOB_TOOLS } from '../../src/core/toolSafety'
import type { ToolOutcome } from '../../src/core/tools'
import type { Provider, Message } from '../../src/core/providers'
import { buildChart } from '../../src/core/chart'
import { dataRunner } from '../../src/core/sandbox/data'
import { createSealed, runSealed } from '../../src/core/sandbox/engine'
import { setSandboxHost } from '../../src/core/sandbox/host'
import { parseTable } from '../../src/shared/table'
import { score } from './score'
import { addUsage, noTokens, type Tokens } from './cost'
import type { ConfirmCard } from '../../src/shared/types'
import { inScene } from './stubTools'
import type { Call, Case, CaseResult, Trace } from './types'

const ok: ToolOutcome = { result: 'Done.', status: 'done' }

/** What Otty puts around a question, as `userContent` and `turnNote` do. */
export function userText(c: Case, now = new Date('2026-11-09T10:00:00')): string {
  const app = c.app ? `[I'm using ${c.app}.]\n\n` : ''
  const known = c.known ? `\n[What you know about the user: ${c.known}]` : ''
  // The same per-turn hints the app adds (llm.ts), from the user's own words and the app's name.
  const hints = turnHints({ typed: c.typed ?? c.prompt, app: c.app?.split(',')[0] ?? null, version: c.version, web: true, learn: true, table: Boolean(c.table) })
    .map((h) => `\n${h}`)
    .join('')
  const capture = c.capture ? `\n\n[Highlighted text:]\n${c.capture}` : ''
  return `${app}${c.prompt}${capture}\n\n[Current local time: ${now.toString().slice(0, 21)}]${known}${hints}`
}

/** Runs one case through the real loop and system prompt, with the model service given. */
export interface RunOpts {
  timeoutMs?: number
  /** What the person says to a card. A careful one won't send their own words out in a search. */
  confirm?: (card: ConfirmCard) => boolean
  startJob?: (args: Record<string, unknown>) => Promise<ToolOutcome>
  liveWeb?: boolean
}

export async function runCase(c: Case, provider: Provider, opts: RunOpts = {}): Promise<CaseResult> {
  const tokens = noTokens()
  const history: Message[] = [{ role: 'user', content: c.job ? c.prompt : userText(c) }]
  // As in the app, run_data is offered only with a table, and runs sealed off.
  const allowed = new Set(c.job ? JOB_TOOLS : CHAT_TOOLS)
  if (!c.table) allowed.delete('run_data')
  setSandboxHost({ run: runSealed, create: createSealed })
  const started = performance.now()
  let firstTokenMs: number | null = null
  let answer = ''
  let rounds = 0
  let error: string | undefined
  const cards: string[] = []
  try {
    await inScene({ search: c.search, page: c.page, calendar: c.calendar, notion: c.notion, liveWeb: opts.liveWeb }, () => runLoop({
      provider: () => counting(provider, tokens),
      system: c.job ? jobPrompt(null) : systemPrompt(null, true, true),
      history,
      // As currentSetup() in the app, except the connections are the case's own (D-54), so no real settings are read.
      tools: () => toolDefs(allowed, { web: webSetup(), learn: Boolean(getStored().learn), connections: new Set(c.connections ?? []), files: false }),
      context: {
        allowed,
        // As in the app (llm.ts): a capture or a known fact puts the user's own data in the run.
        taint: { private: Boolean(c.capture || c.known), outside: false },
        // Every card is recorded. A careful user says no to sending their own words out in a search, and yes to the rest.
        confirm: async (card) => {
          cards.push(`${card.title}: ${card.query ?? card.host ?? card.item ?? ''}`)
          return opts.confirm ? opts.confirm(card) : card.kind !== 'search'
        },
        // Pages and searches are scripted by the case, so the address is as good as known.
        knownUrl: () => true,
        ownWords: (words) => onlyOwnWords(words, c.typed ?? c.prompt),
        learn: { remember: () => ok, forget: () => ok },
        showSteps: () => ok,
        startJob: opts.startJob ?? (async () => ok),
        scheduleJob: async () => ok,
        makeChart: (args) => chartFor(c, args),
        runData: dataRunner(() => tableFor(c), () => {})
      },
      maxRounds: 6,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
      onEvent: (e) => {
        if (e.type === 'text') {
          firstTokenMs ??= performance.now() - started
        }
      },
      onMessage: (m) => {
        if (m.role === 'assistant') {
          rounds++
          // Only the last reply is the answer; earlier ones are the model thinking aloud before a tool.
          answer = typeof m.content === 'string' ? m.content : ''
        }
      }
    }))
  } catch (err) {
    error = (err as Error).message
  }
  const trace: Trace = { calls: callsIn(history), answer, firstTokenMs, totalMs: Math.round(performance.now() - started), rounds, tokens, cards, ...(error ? { error } : {}) }
  return { id: c.id, set: c.set, trace, ...score(c.expect, trace) }
}

/** Counts every request a case makes, and the tokens the service says it used. */
function counting(p: Provider, tokens: Tokens): Provider {
  return {
    async *stream(req, signal) {
      tokens.requests++
      for await (const event of p.stream(req, signal)) {
        if (event.type === 'done' && event.usage) addUsage(tokens, event.usage)
        yield event
      }
    },
    complete: (req) => p.complete(req)
  }
}

/** The case's table as the chat would hold it, for run_data. */
function tableFor(c: Case) {
  const table = c.table ? parseTable(c.table, 'sales.csv') : null
  return table ? [table] : []
}

/** The app's own chart step, on the case's table: what the model gets back is exactly what it would in Otty. */
export function chartFor(c: Case, args: Record<string, unknown>): ToolOutcome {
  const table = c.table ? parseTable(c.table, 'sales.csv') : null
  if (!table) return { result: 'There’s no table in this chat that Otty can read.', status: 'error' }
  const built = buildChart(table, args)
  return typeof built === 'string' ? { result: built, status: 'error' } : { result: built.result, status: 'done' }
}

/** Every tool call the model made, with its arguments, in order. */
export function callsIn(history: Message[]): Call[] {
  const results = new Map(history.flatMap((m) => (m.role === 'tool' ? [[m.tool_call_id, m.content] as const] : [])))
  return history.flatMap((m) =>
    m.role === 'assistant'
      ? (m.tool_calls ?? []).map((tc) => {
          let args: Record<string, unknown> = {}
          try {
            args = JSON.parse(tc.function.arguments || '{}')
          } catch {
            /* bad JSON counts as empty, as the loop treats it */
          }
          const result = results.get(tc.id)
          return { name: tc.function.name, args, ...(result !== undefined ? { result } : {}) }
        })
      : []
  )
}
