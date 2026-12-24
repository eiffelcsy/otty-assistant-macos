import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Provider } from '../../src/core/providers'
import type * as Tools from '../../src/core/tools'
import type { Case, Trace } from '../eval/types'
import tasks from './tasks.json'

// The same settings and stubs as the eval (tools/eval/eval.run.ts), except that searching and reading are real.
const env = process.env
const model = env.OTTY_EVAL_MODEL ?? 'deepseek-flash'
const MAX_TOKENS = 2_000_000

vi.mock('electron', () => ({ clipboard: {}, shell: {}, ClipboardItem: class {}, safeStorage: {}, app: { getPath: () => '' }, nativeImage: {} }))
vi.mock('../../src/core/settings', () => ({ isDev: () => true,
  getApiKey: () => process.env.OTTY_EVAL_KEY ?? null,
  getStored: () => ({
    baseUrl: process.env.OTTY_EVAL_BASE_URL ?? 'https://api.deepseek.com',
    model: process.env.OTTY_EVAL_MODEL ?? 'deepseek-flash',
    apiFormat: 'auto',
    thinking: false,
    learn: true
  }), hasGrant: () => false, getConnections: () => [], saveConnections: () => {}, keychain: () => ({ available: () => false, lock: (s: string) => s, unlock: (s: string) => s })
}))
vi.mock('../../src/core/tools', async (orig) => (await import('../eval/stubTools')).wrap(await orig<typeof Tools>()))

const material = (name: string) => readFileSync(join('tools/head-to-head/material', name), 'utf8')

describe.skipIf(!env.OTTY_EVAL_KEY)('head to head', () => {
  it(`runs Otty’s side on ${model}`, async () => {
    const { activeProvider } = await import('../../src/core/providers')
    const { userContent } = await import('../../src/core/chat/turn')
    const { fitFiles } = await import('../../src/core/files/budget')
    const { runCase } = await import('../eval/harness')
    const { addUsage, noTokens } = await import('../eval/cost')

    const spent = noTokens()
    const total = () => spent.uncached + spent.cached + spent.written + spent.output
    const capped = (p: Provider): Provider => ({
      complete: (req) => p.complete(req),
      async *stream(req, signal) {
        if (total() > MAX_TOKENS) throw new Error('Over the token limit.')
        for await (const event of p.stream(req, signal)) {
          if (event.type === 'done' && event.usage) addUsage(spent, event.usage)
          yield event
        }
      }
    })
    const ask = (c: Case, startJob?: (args: Record<string, unknown>) => void) =>
      runCase(c, capped(activeProvider({ kind: 'check', what: 'a head to head task' })), {
        liveWeb: true,
        timeoutMs: 300_000,
        // The person asked for this, so a search card gets a yes. Nothing that would change the Mac is real here.
        confirm: () => true,
        startJob: async (args) => {
          startJob?.(args)
          return { result: 'Started. The report will arrive in this chat.', status: 'done' }
        }
      })

    const out = join('tools/head-to-head/results', new Date().toISOString().slice(0, 10), 'otty')
    mkdirSync(out, { recursive: true })
    const only = env.OTTY_H2H_IDS?.split(',')
    const wanted = tasks.filter((t) => !t.onScreen && (!only || only.includes(t.id)))
    let done = 0
    for (const task of wanted) {
      if (total() > MAX_TOKENS) break
      const file = join(out, `${task.id}.md`)
      // One run of each: an answer already saved today is never paid for again.
      if (existsSync(file)) continue
      const files = fitFiles(task.material.map((name) => ({ name, doc: { kind: 'text' as const, text: material(name) } })))
      const csv = task.material.find((m) => m.endsWith('.csv'))
      const calendar = task.material.find((m) => m === 'calendar.txt')
      const before = total()
      const briefs: string[] = []
      const chat = await ask(
        {
          id: task.id,
          set: 'plan',
          prompt: userContent(task.ask, [], null, files) as string,
          typed: task.ask,
          ...(csv ? { table: material(csv) } : {}),
          ...(calendar ? { calendar: material(calendar) } : {}),
          expect: {}
        },
        (args) => briefs.push(typeof args.brief === 'string' ? args.brief : '')
      )
      const runs: Trace[] = [chat.trace]
      for (const brief of briefs) runs.push((await ask({ id: task.id, set: 'jobs', prompt: brief, job: true, expect: {} })).trace)
      const meta = {
        tools: runs.flatMap((r) => r.calls.map((c) => c.name)),
        tokens: total() - before,
        ms: runs.reduce((n, r) => n + r.totalMs, 0),
        cards: runs.flatMap((r) => r.cards),
        errors: runs.flatMap((r) => (r.error ? [r.error] : []))
      }
      writeFileSync(file, `${runs.map((r) => r.answer).join('\n\n')}\n\n<!-- ${JSON.stringify(meta).replaceAll('-->', '')} -->\n`)
      done++
      console.log(`${task.id}  ${meta.tools.join(',') || '-'}  ${meta.tokens} tokens  ${meta.ms} ms${meta.errors.length ? `  ERROR ${meta.errors.join('; ')}` : ''}`)
    }
    console.log(`${done} of ${wanted.length} saved to ${out}. ${total()} tokens.`)
    expect(total(), 'stopped at the token limit').toBeLessThanOrEqual(MAX_TOKENS)
  })
})
