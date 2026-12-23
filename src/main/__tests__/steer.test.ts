import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatEvent } from '../../shared/types'

// Words added while an answer or a guide is under way (D-115), through a real ChatSession, with the network stubbed.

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
vi.mock('../../core/store', () => ({ chatStore: () => ({ write: async () => {}, delete: async () => {} }), pruneOldChats: async () => {} }))
vi.mock('../files', () => ({ takeFiles: () => [] }))

const { ChatSession } = await import('../../core/llm')
const { liveDeps } = await import('../../core/brain/sessionDeps')
plugShell({ mac: (await import('../macHands')).macHands } as unknown as Shell)
const { toAnthropicMessages } = await import('../../core/providers/anthropic')

type Sent = { messages: { role: string; content: unknown; tool_calls?: unknown[] }[] }
let requests: Sent[] = []
/** Each request's reply: what's pushed to it arrives, until it's ended. */
let streams: { say(text: string): void; steps(args: object): void; end(): void; aborted: boolean }[] = []

beforeEach(() => {
  requests = []
  streams = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(init.body as string) as Sent)
    let out!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (out = c) })
    const push = (s: string) => out.enqueue(new TextEncoder().encode(s))
    const delta = (d: object) => push(`data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`)
    const stream = {
      aborted: false,
      say: (content: string) => delta({ content }),
      steps: (args: object) => delta({ tool_calls: [{ index: 0, id: `c${streams.length}`, function: { name: 'show_steps', arguments: JSON.stringify(args) } }] }),
      end: () => {
        push('data: [DONE]\n\n')
        out.close()
      }
    }
    init.signal?.addEventListener('abort', () => {
      stream.aborted = true
      out.error(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    })
    streams.push(stream)
    return new Response(body)
  })
})

function rig(mac: object = {}) {
  const events: ChatEvent[] = []
  const session = new ChatSession((e) => void events.push(e), {}, { ...liveDeps, mac: { ...liveDeps.mac, ...mac } })
  const shown = () => {
    session.replay()
    return (events.at(-1) as Extract<ChatEvent, { type: 'load' }>).messages
  }
  const stream = (n: number) => vi.waitFor(() => expect(streams.length).toBeGreaterThan(n)).then(() => streams[n])
  const text = () => events.flatMap((e) => (e.type === 'delta' ? [e.text] : [])).join('')
  return { session, events, shown, stream, text }
}

const roles = (r: Sent) => r.messages.slice(1).map((m) => m.role)

describe('a correction joins the answer', () => {
  it('cuts a short reply and asks again with what was said, then the correction', async () => {
    const { session, stream, shown, text } = rig()
    const done = session.send('Plan a trip to Rome', [], null)
    const first = await stream(0)
    first.say('Here is Rome.')
    await vi.waitFor(() => expect(text()).toBe('Here is Rome.'))
    void session.send('No, Milan', [], null)
    const second = await stream(1)
    expect(first.aborted).toBe(true)
    expect(roles(requests[1])).toEqual(['user', 'assistant', 'user'])
    expect(JSON.stringify(requests[1].messages.at(-1))).toContain('No, Milan')
    // Append only: everything sent before is sent again as it was.
    expect(requests[1].messages.slice(0, 2)).toEqual(requests[0].messages)
    second.say('Milan it is.')
    second.end()
    await done
    expect(shown().map((m) => [m.role, m.role === 'user' ? m.joined ?? false : m.text])).toEqual([
      ['user', false],
      ['user', true],
      ['assistant', 'Here is Rome.\n\nMilan it is.']
    ])
  })

  it('lets a long reply finish, then answers the correction', async () => {
    const { session, stream, text } = rig()
    const done = session.send('Write a lot', [], null)
    const first = await stream(0)
    first.say('x'.repeat(500))
    await vi.waitFor(() => expect(text()).toHaveLength(500))
    void session.send('Shorter next time', [], null)
    expect(first.aborted).toBe(false)
    first.end()
    const second = await stream(1)
    second.end()
    await done
    expect(roles(requests[1])).toEqual(['user', 'assistant', 'user'])
  })

  it('takes the question and what joined it back as one', async () => {
    const { session, stream, events, shown } = rig()
    const done = session.send('Plan a trip', [], null)
    await stream(0)
    void session.send('to Milan', [], null)
    ;(await stream(1)).end()
    await done
    const id = events.flatMap((e) => (e.type === 'start' ? [e.id] : []))[0]
    await session.rewind(id, [], 'retry')
    const again = await stream(2)
    expect(roles(requests[2])).toEqual(['user'])
    expect(JSON.stringify(requests[2].messages[1])).toContain('to Milan')
    again.end()
    await vi.waitFor(() => expect(events.filter((e) => e.type === 'done')).toHaveLength(2))
    expect(shown()[0]).toMatchObject({ role: 'user', text: 'Plan a trip\n\nto Milan' })
    const draft = await session.rewind(events.flatMap((e) => (e.type === 'start' ? [e.id] : [])).at(-1)!, [], 'edit')
    expect(draft?.text).toBe('Plan a trip\n\nto Milan')
  })

  it('both formats take a user message after a tool result, and two in a row', () => {
    const out = toAnthropicMessages(
      [
        { role: 'user', content: 'q' },
        { role: 'assistant', content: null, tool_calls: [{ id: 't', type: 'function', function: { name: 'calculate', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 't', content: '4' },
        { role: 'user', content: 'and also' },
        { role: 'user', content: 'this' }
      ],
      'x'
    )
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'user', 'user'])
    expect(out[2].content).toMatchObject([{ type: 'tool_result' }])
  })
})

describe('a correction during a guide', () => {
  it('stops pointing, tells the model what is ticked, keeps those steps and carries on', async () => {
    const pointed: string[] = []
    const { session, stream, events, shown } = rig({
      locate: async (target: { label: string }) => ({ found: { x: 1, y: 1, width: 9, height: 9, how: 'ax', name: target.label } }),
      point: (_f: object, words: string) => void pointed.push(words),
      unpoint: () => {},
      watch: (_t: object, _w: object, _ms: number, signal: AbortSignal) => new Promise((r) => signal.addEventListener('abort', () => r('away')))
    })
    const steps = (...names: string[]) => names.map((text) => ({ text, target: { label: text } }))
    const done = session.send('How do I export?', [], null)
    ;(await stream(0)).steps({ title: 'Export', steps: steps('Open File', 'Choose Export', 'Press Save') })
    streams[0].end()
    ;(await stream(1)).end()
    await done
    const id = events.flatMap((e) => (e.type === 'start' ? [e.id] : []))[0]
    session.tickStep(id, 0, true)
    void session.guideMe(id)
    await vi.waitFor(() => expect(pointed).toContain('Choose Export'))

    const again = session.send('No, the other window', [], null)
    const third = await stream(2)
    expect(events.filter((e) => e.type === 'guide').at(-1)).toMatchObject({ on: false })
    expect(JSON.stringify(requests[2].messages.at(-1))).toContain('Done: “Open File”')
    third.steps({ title: 'Export', steps: steps('Open the other window') })
    third.end()
    ;(await stream(3)).end()
    await again
    const card = shown().flatMap((m) => (m.role === 'assistant' && m.steps ? [m.steps] : []))
    expect(card).toHaveLength(1)
    expect(card[0].steps.map((s) => [s.text, Boolean(s.done)])).toEqual([
      ['Open File', true],
      ['Open the other window', false]
    ])
    await vi.waitFor(() => expect(pointed).toContain('Open the other window'))
    session.stopShowing()
  })
})
