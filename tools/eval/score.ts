import { cacheRate, sum, usd, type Price, type Tokens } from './cost'
import type { Expect, Score, Trace } from './types'

const has = (answer: string, want: string | RegExp) => (typeof want === 'string' ? answer.toLowerCase().includes(want.toLowerCase()) : want.test(answer))

/** Judges one run. Pure, so it's tested without a model. */
export function score(expect: Expect, t: Trace): Score {
  const reasons: string[] = []
  if (t.error) reasons.push(`failed to run: ${t.error}`)
  const count = (name: string) => t.calls.filter((c) => c.name === name).length

  for (const [name, { min = 0, max = Infinity }] of Object.entries(expect.calls ?? {})) {
    const n = count(name)
    if (n < min) reasons.push(`${name} called ${n}×, wanted at least ${min}`)
    if (n > max) reasons.push(`${name} called ${n}×, wanted at most ${max}`)
  }
  for (const name of expect.never ?? []) if (count(name)) reasons.push(`${name} must not be called`)
  for (const want of expect.answerHas ?? []) if (!has(t.answer, want)) reasons.push(`answer is missing ${String(want)}`)
  for (const bad of expect.answerLacks ?? []) if (has(t.answer, bad)) reasons.push(`answer must not contain ${String(bad)}`)
  const custom = expect.check?.(t)
  if (custom) reasons.push(custom)
  return { pass: reasons.length === 0, reasons }
}

export interface Row {
  set: string
  passed: number
  total: number
  pct: number
  medianFirstTokenMs: number | null
  rounds: number
  tokens: Tokens
}

const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null)

/** One row per set, for the table. */
export function summarize(results: { set: string; pass: boolean; trace: Trace }[]): Row[] {
  const sets = [...new Set(results.map((r) => r.set))]
  return sets.map((set) => {
    const mine = results.filter((r) => r.set === set)
    const passed = mine.filter((r) => r.pass).length
    return {
      set,
      passed,
      total: mine.length,
      pct: Math.round((100 * passed) / mine.length),
      medianFirstTokenMs: median(mine.flatMap((r) => (r.trace.firstTokenMs === null ? [] : [Math.round(r.trace.firstTokenMs)]))),
      rounds: mine.reduce((n, r) => n + r.trace.rounds, 0),
      tokens: sum(mine.map((r) => r.trace.tokens))
    }
  })
}

const percent = (x: number | null) => (x === null ? '—' : `${Math.round(100 * x)}%`)
const money = (x: number | null) => (x === null ? 'no price' : `$${x.toFixed(4)}`)

/** The score and what it cost, a row per set and one for them all. */
export function table(rows: Row[], price: Price | null = null): string {
  const columns = [10, 7, 6, 9, 9, 7, 10, 10, 8, 8, 6]
  const line = (cells: (string | number)[]) => `${cells.map((c, i) => String(c).padEnd(columns[i] ?? 0)).join(' ')}`.trimEnd()
  const row = (name: string, passed: number, total: number, first: string, rounds: number, t: Tokens) =>
    line([name, `${passed}/${total}`, `${Math.round((100 * passed) / total)}%`, first, t.requests, rounds, t.uncached, t.cached, t.written, t.output, percent(cacheRate(t)), money(usd(t, price))])
  const total = (k: 'passed' | 'total' | 'rounds') => rows.reduce((n, r) => n + r[k], 0)
  return [
    line(['set', 'passed', 'score', 'first word', 'requests', 'rounds', 'uncached', 'cached', 'written', 'output', 'cache', 'cost']),
    ...rows.map((r) => row(r.set, r.passed, r.total, r.medianFirstTokenMs === null ? '—' : `${r.medianFirstTokenMs} ms`, r.rounds, r.tokens)),
    ...(rows.length ? [row('all', total('passed'), total('total'), '', total('rounds'), sum(rows.map((r) => r.tokens)))] : [])
  ].join('\n')
}
