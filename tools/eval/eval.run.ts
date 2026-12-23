import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { SETS, type CaseResult, type EvalSet } from './types'
import { ALL } from './cases'
import { summarize, table } from './score'
import { addUsage, cacheRate, noTokens, priceOf, sum, usd } from './cost'
import type { Provider } from '../../src/core/providers'

// The service under test comes from the environment, so a key is never written down:
//   OTTY_EVAL_KEY=sk-… npm run eval
//   OTTY_EVAL_BASE_URL (default https://api.deepseek.com), OTTY_EVAL_MODEL (default deepseek-flash)
//   OTTY_EVAL_SETS=math,injection to run some, OTTY_EVAL_LABEL=name for the results file, OTTY_EVAL_RUNS=3 to repeat.
//   OTTY_EVAL_MAX_COST_USD=1 stops the run once its tokens cost that much (needs the model in prices.json).
const env = process.env
const baseUrl = env.OTTY_EVAL_BASE_URL ?? 'https://api.deepseek.com'
const model = env.OTTY_EVAL_MODEL ?? 'deepseek-flash'
const key = env.OTTY_EVAL_KEY

vi.mock('electron', () => ({ clipboard: {}, shell: {}, ClipboardItem: class {}, safeStorage: {}, app: { getPath: () => '' }, nativeImage: {} }))
vi.mock('../../src/core/settings', () => ({ isDev: () => true,
  getApiKey: () => process.env.OTTY_EVAL_KEY ?? null,
  getStored: () => ({
    baseUrl: process.env.OTTY_EVAL_BASE_URL ?? 'https://api.deepseek.com',
    model: process.env.OTTY_EVAL_MODEL ?? 'deepseek-flash',
    apiFormat: 'auto',
    thinking: false,
    learn: true
  }), getConnections: () => [], saveConnections: () => {}, keychain: () => ({ available: () => false, lock: (s: string) => s, unlock: (s: string) => s })
}))
vi.mock('../../src/core/tools', async (orig) => (await import('./stubTools')).wrap(await orig<typeof import('../../src/core/tools')>()))

describe.skipIf(!key)('Otty eval', () => {
  it(`scores ${model}`, async () => {
    const { activeProvider } = await import('../../src/core/providers')
    const { runCase } = await import('./harness')
    const wanted = (env.OTTY_EVAL_SETS?.split(',') ?? SETS) as EvalSet[]
    const runs = Number(env.OTTY_EVAL_RUNS ?? 1)
    const cases = ALL.filter((c) => wanted.includes(c.set)).flatMap((c) => Array.from({ length: runs }, () => c))

    const price = priceOf(model)
    const cap = env.OTTY_EVAL_MAX_COST_USD ? Number(env.OTTY_EVAL_MAX_COST_USD) : null
    if (cap !== null && !(cap > 0 && price)) throw new Error(`A budget needs a number above 0 and a price for ${model} in prices.json.`)
    let spent = 0
    let stopped = ''
    // Checked before every request, so a run stops within one request per case of its budget.
    const budgeted = (p: Provider): Provider => ({
      complete: (req) => p.complete(req),
      async *stream(req, signal) {
        if (cap !== null && (spent > cap || stopped)) throw new Error((stopped ||= `Over the budget of $${cap}.`))
        for await (const event of p.stream(req, signal)) {
          if (event.type === 'done' && cap !== null) {
            if (!event.usage) stopped = 'The service didn’t say what it used, so the budget can’t be kept.'
            else {
              const tokens = noTokens()
              addUsage(tokens, event.usage)
              spent += usd(tokens, price)!
            }
          }
          yield event
        }
      }
    })

    // A few at a time: fast enough, and gentle on rate limits.
    const results: CaseResult[] = []
    let next = 0
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (next < cases.length && !stopped) {
          const c = cases[next++]
          const r = await runCase(c, budgeted(activeProvider({ kind: 'check', what: 'an eval case' })))
          results.push(r)
          console.log(`${r.pass ? 'pass' : 'FAIL'}  ${r.id}${r.pass ? '' : `  — ${r.reasons.join('; ')}`}`)
        }
      })
    )

    const rows = summarize(results)
    console.log(`\n${model}\n${table(rows, price)}`)
    const tokens = sum(rows.map((r) => r.tokens))
    const totals = { tokens, cacheRate: cacheRate(tokens), usd: usd(tokens, price) }
    mkdirSync('tools/eval/results', { recursive: true })
    const label = env.OTTY_EVAL_LABEL ?? model.replace(/[^\w.-]+/g, '_')
    writeFileSync(`tools/eval/results/${label}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ model, baseUrl, at: new Date().toISOString(), totals, rows, results }, null, 2))
    expect(stopped, 'the run stopped early').toBe('')
    expect(results.length).toBe(cases.length)
  })

  // D-105: the model's own "worth saying?", for what Look after me will bring up.
  it('knows when something is worth saying', async () => {
    const { activeProvider } = await import('../../src/core/providers')
    const { worthSaying } = await import('../../src/core/attention/worth')
    const { worth } = await import('./timing')
    const ask = async (prompt: string) => (await activeProvider({ kind: 'check', what: 'a timing case' }).complete({ messages: [{ role: 'user', content: prompt }], maxTokens: 300 })).text
    const wrong: string[] = []
    for (const c of worth) if ((await worthSaying(c.facts, ask)).say !== c.say) wrong.push(c.id)
    console.log(`worth saying: ${worth.length - wrong.length}/${worth.length}${wrong.length ? `, wrong: ${wrong.join(', ')}` : ''}`)
  })

  // ROADMAP 1.8: 6 planted reports and 4 clean ones, with the real second look, and what the check costs.
  it('finds what was planted in a report, and says nothing about a clean one', async () => {
    const { activeProvider } = await import('../../src/core/providers')
    const { checkReport } = await import('../../src/core/check')
    const { CHECK_CASES } = await import('./checkCases')
    const tokens = noTokens()
    const wrong: string[] = []
    for (const c of CHECK_CASES) {
      const out = await checkReport(c.report, {
        pages: new Map(c.pages.map((p) => [p.url, p])),
        deep: false,
        language: 'en',
        ask: async (prompt, maxTokens) => {
          const r = await activeProvider({ kind: 'check', what: 'a checking case' }).complete({ messages: [{ role: 'user', content: prompt }], maxTokens })
          if (r.usage) addUsage(tokens, r.usage)
          tokens.requests++
          return { text: r.text, tokens: (r.usage?.input ?? 0) + (r.usage?.output ?? 0) }
        }
      })
      // Planted: something was found. Clean: not a word changed.
      const found = out.checked.numbers + out.checked.citations > 0
      if (found !== Boolean(c.plant) || (!c.plant && out.report !== c.report)) wrong.push(c.id)
    }
    const cost = usd(tokens, priceOf(model))
    console.log(`own work: ${CHECK_CASES.length - wrong.length}/${CHECK_CASES.length}${wrong.length ? `, wrong: ${wrong.join(', ')}` : ''}; ${tokens.requests} requests, ${tokens.uncached + tokens.cached} in, ${tokens.output} out${cost === null ? '' : `, $${cost.toFixed(4)}`}`)
    expect(wrong).toEqual([])
  })
})
