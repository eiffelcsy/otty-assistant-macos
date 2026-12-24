import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatEvent } from '../../shared/types'

// D-87: a look-up's card and report stay in the chat that asked for it, through a real ChatSession with the network
// stubbed. The report only ever adds to the end, so everything already sent stays byte for byte and the cache holds.

import { plugShell, type Shell } from '../../core/brain/shell'
vi.mock('electron', () => ({
  clipboard: { writeText: async () => {}, write: async () => {} },
  ClipboardItem: class {},
  shell: { openExternal: async () => {} },
  nativeImage: { createFromBitmap: () => ({ toPNG: () => Buffer.from('png') }) },
  app: { isPackaged: true, getPath: () => '' }
}))
vi.mock('../../core/settings', () => ({ getConnections: () => [], saveConnections: () => {}, keychain: () => ({ available: () => false, lock: (s: string) => s, unlock: (s: string) => s }), isDev: () => false,
  getStored: () => ({ baseUrl: 'https://api.deepseek.com/', apiFormat: 'auto', model: 'm', thinking: false, homeLanguage: null, rememberChats: false, learn: false }),
  getApiKey: () => 'key'
}))
vi.mock('../../core/store', () => ({ chatStore: () => ({ write: async () => {}, delete: async () => {}, get: async () => undefined }), pruneOldChats: async () => {} }))
vi.mock('../files', () => ({ takeFiles: () => [] }))

const { ChatSession } = await import('../../core/llm')
const { liveDeps } = await import('../../core/brain/sessionDeps')
plugShell({ mac: (await import('../macHands')).macHands } as unknown as Shell)

let requests: { messages: { role: string; content: unknown }[] }[] = []
let replies: object[][] = []
const call = (id: string, name: string, args: object) => [{ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: JSON.stringify(args) } }] } }] }]
const answer = (text: string) => [{ choices: [{ delta: { content: text } }] }]

beforeEach(() => {
  requests = []
  replies = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(init.body as string))
    const chunks = replies.shift() ?? answer('Done.')
    return new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n')
  })
})

function rig() {
  const events: ChatEvent[] = []
  const started: string[] = []
  const session = new ChatSession(
    (e) => {
      events.push(e)
      if (e.type === 'confirm') queueMicrotask(() => session.respondConfirm(e.confirmId, true))
    },
    {
      startJob: async (job) => {
        started.push(job.id)
        return null
      }
    }
  , liveDeps)
  return { session, events, started }
}

const REPORT = 'The fastest is the 8:36.\n\n```doc\n# Train times to Sendai\nDetail\n```'

describe('a look-up in its chat (D-87)', () => {
  it('tells the window which look-up an answer started, so it can draw the card', async () => {
    const { session, events, started } = rig()
    replies = [call('c1', 'start_job', { title: 'Trains', brief: 'Train times to Sendai.' }), answer('Looking into it.')]
    await session.send('Find trains to Sendai', [], null)
    const answerId = events.find((e) => e.type === 'start')!.id
    expect(events).toContainEqual({ type: 'job', id: answerId, job: { id: started[0], title: 'Trains' } })
  })

  it('adds the report at the end, and the next question extends what was sent before', async () => {
    const { session, events, started } = rig()
    replies = [call('c1', 'start_job', { title: 'Trains', brief: 'Train times to Sendai.' }), answer('Looking into it.')]
    await session.send('Find trains to Sendai', [], null)
    const before = requests.at(-1)!.messages

    expect(await session.deliverReport(session.threadId, started[0], 'Trains', REPORT, 'en')).toBe(true)
    const added = events.at(-1)!
    expect(added).toMatchObject({ type: 'append', message: { role: 'assistant', text: REPORT, report: { jobId: started[0] } } })

    await session.send('Which is cheapest?', [], null)
    const after = requests.at(-1)!.messages
    // Everything sent before is still there, unchanged, then the look-up's note and its report.
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after.slice(before.length + 1, before.length + 3)).toEqual([
      { role: 'user', content: '[Otty finished looking into “Trains” in the background. Its report follows.]' },
      { role: 'assistant', content: REPORT }
    ])
  })

  it('waits for an answer running in the chat, so one history never takes two turns at once', async () => {
    const { session, events } = rig()
    replies = [answer('First answer.')]
    const running = session.send('A question', [], null)
    const delivered = session.deliverReport(session.threadId, 'job-1', 'Trains', REPORT, 'en')
    await Promise.all([running, delivered])
    const order = events.flatMap((e) => (e.type === 'user' ? ['question'] : e.type === 'done' ? ['answer'] : e.type === 'append' ? ['report'] : []))
    expect(order).toEqual(['question', 'answer', 'report'])
  })

  it('takes nothing back once a report has arrived after the latest question', async () => {
    const { session, events } = rig()
    replies = [answer('An answer.')]
    await session.send('A question', [], null)
    const answerId = events.find((e) => e.type === 'start')!.id
    await session.deliverReport(session.threadId, 'job-1', 'Trains', REPORT, 'en')
    expect(await session.rewindPlan(answerId)).toBeNull()
  })

  it('remembers what the chat has read, so a later search of new words asks first (D-106)', async () => {
    const { session, events } = rig()
    replies = [answer('An answer.')]
    await session.send('A question', [{ id: 'c', context: { kind: 'text', text: 'the code is zebra-4417' }, app: null }], null)
    await session.deliverReport(session.threadId, 'job-1', 'Trains', REPORT, 'en')
    replies = [call('c1', 'search_web', { query: 'zebra-4417' }), answer('Done.')]
    await session.send('Go on', [], null)
    expect(events.filter((e) => e.type === 'confirm')).toHaveLength(1)
  })

  it('says no for a chat that’s gone, so the report gets a chat of its own', async () => {
    const { session } = rig()
    replies = [answer('An answer.')]
    await session.send('A question', [], null)
    const id = session.threadId
    session.forget(id)
    expect(await session.deliverReport(id, 'job-1', 'Trains', REPORT, 'en')).toBe(false)
    expect(await session.deliverReport('never-saved', 'job-1', 'Trains', REPORT, 'en')).toBe(false)
  })
})
