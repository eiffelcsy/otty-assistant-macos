// ROADMAP 1.7, 1.8, 4.6: room for long jobs, a second look before "done", and deep looks.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatRequest, Message, Provider, ProviderEvent } from '../../providers'
import { isKnownUrl, urlsIn } from '../../knownUrls'
import { goingNowhere, maskPages, readAlready, tokensIn } from '../room'
import { MemoryJobStore } from '../stores'
import type { JobStore } from '../types'

const { send, search, page } = vi.hoisted(() => ({
  send: vi.fn(async () => new Response('')),
  search: vi.fn(async (_cfg: unknown, query: string) => `Results for ${query}: https://found.example/${query.length}`),
  page: vi.fn(async (_cfg: unknown, url: string) => `# Page ${url.split('/').at(-1)}\nSource: ${url}\n\n${`Words about ${url}. `.repeat(400)}Next: https://next.example/${url.split('/').at(-1)}`)
}))
vi.mock('electron', () => ({ clipboard: {}, shell: {}, ClipboardItem: class {} }))
vi.mock('../../net', async (original) => ({ ...(await original<object>()), send }))
vi.mock('../../web', async (original) => ({ ...(await original<object>()), deepseekSearch: search, deepseekFetch: page }))
vi.mock('../../settings', () => ({
  getConnections: () => [],
  saveConnections: () => {},
  keychain: () => ({ available: () => false, lock: (s: string) => s, unlock: (s: string) => s }),
  isDev: () => true,
  getApiKey: () => 'sk-test',
  getStored: () => ({ baseUrl: 'https://api.deepseek.com', model: 'm' })
}))

const { JobRunner } = await import('../runner')
const { toolDefs, currentSetup } = await import('../../tools')

const call = (name: string, args: object, id: string): ProviderEvent => ({ type: 'tool', call: { id, type: 'function', function: { name, arguments: JSON.stringify(args) } } })
const stop: ProviderEvent = { type: 'done', stop: 'tools' }
const say = (text: string): ProviderEvent[] => [{ type: 'text', text }, { type: 'done', stop: 'end' }]
const site = (n: number) => `https://site.example/${n}`

let store: JobStore
let requests: ChatRequest[]
let completions: string[]

beforeEach(() => {
  store = new MemoryJobStore()
  requests = []
  completions = []
  page.mockClear()
  search.mockClear()
})

function rig(turn: (req: ChatRequest, n: number) => ProviderEvent[], extra: Partial<ConstructorParameters<typeof JobRunner>[0]> = {}) {
  let n = 0
  const provider = (): Provider => ({
    async *stream(req) {
      requests.push({ ...req, messages: [...req.messages] })
      yield* turn(req, n++)
    },
    complete: async (req) => {
      completions.push(req.messages[0].content as string)
      return { text: '{"holds": false}', usage: { input: 7, output: 1 } }
    }
  })
  const saved: { messages: { text?: string }[] }[] = []
  const runner = new JobRunner({
    store: () => store,
    provider,
    tools: (allowed, delegate) => toolDefs(allowed, { ...currentSetup(), delegate }),
    webOff: () => false,
    home: () => null,
    saveThread: async (t) => void saved.push(t as never),
    onChange: () => {},
    ...extra
  })
  return { runner, saved, report: () => saved.at(-1)!.messages.at(-1)!.text! }
}

const start = (r: ReturnType<typeof rig>, more: object = {}) => r.runner.start({ title: 'T', brief: 'Look it up', seedUrls: Array.from({ length: 30 }, (_, i) => site(i)), language: 'en', ...more })
const done = async () => {
  await vi.waitFor(async () => expect((await store.list())[0].status).toBe('done'), { timeout: 5000 })
  return (await store.list())[0]
}

describe('room for long jobs', () => {
  it('reads 30 long pages inside the window, and keeps the saved steps and known addresses whole', async () => {
    const WINDOW = 30_000
    let kept: Message[] = []
    const r = rig(
      (req, n) => {
        kept = req.messages
        // The last look is a link that only the first page, long since shortened, gave.
        if (n < 23) return [{ type: 'text', text: `Found: fact ${n - 1}` }, call('read_page', { url: site(n) }, `c${n}`), stop]
        if (n === 23) return [call('read_page', { url: 'https://next.example/0' }, 'last'), stop]
        return say('All read.')
      },
      { window: () => WINDOW }
    )
    await start(r)
    const job = await done()
    expect(job.waitUrl).toBeUndefined()
    expect(page).toHaveBeenCalledTimes(24)
    expect(Math.max(...requests.map((q) => tokensIn(q.messages)))).toBeLessThan(WINDOW)
    const shown = kept.flatMap((m) => (m.role === 'tool' ? [m.content] : []))
    expect(shown[0]).toMatch(/^\[Read earlier: "Page 0" https:\/\/site\.example\/0 Notes: fact 0\]$/)
    expect(shown.slice(-4).every((c) => c.startsWith('# Page'))).toBe(true)
  })

  it('knows the same addresses after shortening as before', () => {
    const history: Message[] = [{ role: 'user', content: 'go' }]
    for (let i = 0; i < 30; i++) {
      history.push({ role: 'assistant', content: null, tool_calls: [{ id: `c${i}`, type: 'function', function: { name: 'read_page', arguments: JSON.stringify({ url: site(i) }) } }] })
      history.push({ role: 'tool', tool_call_id: `c${i}`, content: `Source: ${site(i)}\n\n${'long '.repeat(2000)} https://link.example/${i}` })
    }
    const urls = (h: Message[]) => h.flatMap((m) => (m.role === 'tool' ? urlsIn(m.content) : []))
    const full = [...history]
    const before = urls(full)
    expect(maskPages(history, 40_000)).toBeGreaterThan(0)
    // Trust reads the full copy, which masking never touches.
    expect(urls(full)).toEqual(before)
    expect(before.every((u) => isKnownUrl(u, full))).toBe(true)
    // In one step, well under the line: the next request changes nothing.
    expect(maskPages(history, 40_000)).toBe(0)
  })

  it('answers a repeat read or search from what it has', async () => {
    const r = rig((_req, n) => {
      if (n === 0) return [call('read_page', { url: site(1) }, 'a'), stop]
      if (n === 1) return [call('search_web', { query: 'fast trains' }, 's'), stop]
      if (n === 2) return [call('read_page', { url: site(1) }, 'b'), call('search_web', { query: 'Trains, FAST' }, 't'), stop]
      return say('Done.')
    })
    await start(r)
    const job = await done()
    expect(page).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledTimes(1)
    expect(job.lookups).toBe(2)
    const results = requests.at(-1)!.messages.flatMap((m) => (m.role === 'tool' ? [m.content] : []))
    expect(results[2]).toContain('You read this already: [Read earlier: "Page 1"')
    expect(results[3]).toContain('You searched for this already')
  })

  it('wraps up after two rounds that bring nothing', async () => {
    const r = rig((req) => (req.toolsOff ? say('Part of it.') : [call('read_page', { url: site(1) }, `c${requests.length}`), stop]))
    await start(r)
    await done()
    expect(requests).toHaveLength(4)
    expect(requests.at(-1)!.toolsOff).toBe(true)
  })

  it('wraps up after eight lookups with no new finding', () => {
    const history: Message[] = []
    for (let i = 0; i < 8; i++) {
      history.push({ role: 'assistant', content: null, tool_calls: [{ id: `c${i}`, type: 'function', function: { name: 'search_web', arguments: `{"query":"q${i}"}` } }] })
      history.push({ role: 'tool', tool_call_id: `c${i}`, content: `new result ${i}` })
      expect(goingNowhere(history)).toBe(i === 7)
    }
    expect(readAlready(history, 'search_web', { query: 'q9' })).toBeNull()
  })
})

describe('the second look and deep looks', () => {
  it('lists what the cited page doesn’t say, hides the notes, and records the cost', async () => {
    const r = rig((_req, n) => (n === 0 ? [call('read_page', { url: site(1) }, 'a'), stop] : say(`Found: a price\n\nShort answer.\n\n\`\`\`doc\n# R\n\nA seat costs ¥999 ([source](${site(1)})).\n\`\`\``)))
    await start(r)
    const job = await done()
    expect(r.report()).toContain('## Couldn’t confirm')
    expect(r.report()).not.toContain('Found:')
    expect(job.checked).toMatchObject({ citations: 1, unsure: 1, tokens: 16 })
  })

  it('gives a deep look longer limits, its own prompt and splitting, and its parts the usual ones', async () => {
    const r = rig((req, n) => {
      if (n === 0) return [call('delegate', { parts: [{ title: 'P', brief: 'part' }] }, 'd'), stop]
      return say(String(req.system).includes('This is a deep look') ? '```doc\n# R\n\nOk.\n\n## What I couldn’t find\n\nNothing.\n```' : 'Part report.')
    })
    await start(r, { deep: true })
    await done()
    expect(String(requests[0].system)).toContain('This is a deep look')
    expect(JSON.stringify(requests[0].tools)).toContain('"delegate"')
    expect(String(requests[1].system)).not.toContain('This is a deep look')
    const parts = (await store.list()).filter((j) => j.parentId)
    expect(parts[0].scope!.limits.lookups).toBe(10)
    expect((await store.list())[0].scope!.limits).toEqual({ rounds: 40, lookups: 60, workMs: 1_800_000 })
  })
})
