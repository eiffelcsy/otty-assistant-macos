// @vitest-environment jsdom
// The windows only hear ChatEvents from main: each one has to land on the right message, and only that one.
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatEvent } from '../../../../shared/types'
import { useChat, type Assistant } from '../useChat'

let send: (e: ChatEvent) => void
const chatReady = vi.fn()
beforeEach(() => {
  Object.assign(window, { otty: { onChatEvent: (f: typeof send) => ((send = f), () => {}), chatReady } })
})
afterEach(cleanup)

const start = (onReset?: () => void) => {
  const hook = renderHook(() => useChat(onReset))
  // The events are loose on purpose: only the fields the hook reads.
  const emit = (...events: object[]) => act(() => events.forEach((e) => send(e as ChatEvent)))
  const answer = () => hook.result.current.messages.find((m) => m.id === 'a1') as Assistant
  return { ...hook, emit, answer }
}
const asked = { type: 'user', id: 'q1', text: 'why?', captures: [], app: null }
const begun = { type: 'start', id: 'a1' }

describe('a turn', () => {
  it('is busy from the question until its answer is done, and waits for the first word', () => {
    const chat = start()
    expect(chatReady).toHaveBeenCalled()
    chat.emit(asked)
    expect(chat.result.current).toMatchObject({ busy: true, waitingFirstToken: true })
    chat.emit(begun)
    expect(chat.result.current.waitingFirstToken).toBe(true)
    chat.emit({ type: 'delta', id: 'a1', text: 'Be' }, { type: 'delta', id: 'a1', text: 'cause' })
    expect(chat.answer()).toMatchObject({ text: 'Because', streaming: true, live: true })
    expect(chat.result.current.waitingFirstToken).toBe(false)
    chat.emit({ type: 'done', id: 'a1' })
    expect(chat.answer().streaming).toBe(false)
    expect(chat.answer().stopped).toBeUndefined()
    expect(chat.result.current.busy).toBe(false)
  })

  it('a stopped turn’s late end doesn’t unbusy the newer one', () => {
    const chat = start()
    chat.emit(asked, begun, { ...asked, id: 'q2' }, { type: 'start', id: 'a2' }, { type: 'done', id: 'a1', stopped: true })
    expect(chat.answer().stopped).toBe(true)
    expect(chat.result.current.busy).toBe(true)
    chat.emit({ type: 'error', id: 'a1', message: 'late' })
    expect(chat.result.current.busy).toBe(true)
    chat.emit({ type: 'error', id: 'a2', message: 'Offline', kind: 'offline' })
    expect(chat.result.current.busy).toBe(false)
    expect(chat.result.current.messages.at(-1)).toMatchObject({ error: 'Offline', errorKind: 'offline', streaming: false })
  })

  it('an error of no particular kind has none', () => {
    const chat = start()
    chat.emit(asked, begun, { type: 'error', id: 'a1', message: 'Oh', kind: 'other' })
    expect(chat.answer().errorKind).toBeUndefined()
  })

  it('words added while it answers sit above the answer (D-115)', () => {
    const chat = start()
    chat.emit(asked, begun, { ...asked, id: 'q2', joined: true })
    expect(chat.result.current.messages.map((m) => m.id)).toEqual(['q1', 'q2', 'a1'])
    // The answer it joined has since left the window: it goes at the end.
    chat.emit({ type: 'load', messages: [], streaming: 'gone' }, { ...asked, id: 'q3', joined: true })
    expect(chat.result.current.messages.map((m) => m.id)).toEqual(['q3'])
  })

  it('hangs everything the answer did on that answer, replacing what has the same id', () => {
    const chat = start()
    chat.emit(
      asked,
      begun,
      { type: 'calc', id: 'a1', expression: '2+2', result: '4' },
      { type: 'steps', id: 'a1', card: { steps: [] } },
      { type: 'guide', id: 'a1', on: true },
      { type: 'job', id: 'a1', job: { id: 'j', title: 'old' } },
      { type: 'job', id: 'a1', job: { id: 'j', title: 'new' } },
      { type: 'doc', id: 'a1', doc: { id: 'd' } },
      { type: 'doc', id: 'a1', doc: { id: 'd' } },
      { type: 'chart', id: 'a1', chart: 'c1' },
      ...[1, 2, 3, 4].map((n) => ({ type: 'worked', id: 'a1', worked: n })),
      { type: 'feature', id: 'a1', feature: { card: 'f', v: 1 } },
      { type: 'feature', id: 'a1', feature: { card: 'f', v: 2 } },
      { type: 'picture', id: 'a1', picture: { id: 'p', state: 'making' } },
      { type: 'picture', id: 'a1', picture: { id: 'p', state: 'made' } },
      { type: 'mismatch', id: 'a1', note: 'sum is off' },
      { type: 'memory-used', id: 'a1', used: [{ text: 'u' }] },
      { type: 'memory', id: 'a1', note: { memoryId: 1, text: 'a' } },
      { type: 'memory', id: 'a1', note: { memoryId: 2, text: 'b' } },
      { type: 'memory', id: 'a1', note: { memoryId: 1, text: 'a', undone: true } }
    )
    expect(chat.answer()).toMatchObject({
      text: '**4**',
      calc: { expression: '2+2', result: '4' },
      guiding: true,
      jobs: [{ id: 'j', title: 'new' }],
      docs: [{ id: 'd' }],
      charts: ['c1'],
      worked: [2, 3, 4],
      features: [{ card: 'f', v: 2 }],
      pictures: [{ id: 'p', state: 'made' }],
      mismatch: 'sum is off',
      used: [{ text: 'u' }],
      memories: [{ memoryId: 1, undone: true }, { memoryId: 2 }]
    })
    // The question is left alone.
    expect(chat.result.current.messages[0]).not.toHaveProperty('charts')
  })

  it('a card waits on the answer, its tool keeps it while running, and the receipt takes its place', () => {
    const chat = start()
    chat.emit(asked, begun, { type: 'confirm', id: 'a1', confirmId: 'c', card: { kind: 'read' } })
    expect(chat.answer().confirm).toMatchObject({ confirmId: 'c' })
    expect(chat.result.current.waitingFirstToken).toBe(false)
    chat.emit({ type: 'tool', id: 'a1', callId: 't', label: 'Reading', icon: 'eye', status: 'running' })
    expect(chat.answer().confirm).toBeTruthy()
    chat.emit({ type: 'tool', id: 'a1', callId: 't', label: 'Read', icon: 'eye', status: 'done' })
    expect(chat.answer().confirm).toBeUndefined()
    expect(chat.answer().tools).toEqual([expect.objectContaining({ label: 'Read' })])
    chat.emit({ type: 'confirm', id: 'a1', confirmId: 'c2', card: { kind: 'read' } }, { type: 'receipt', id: 'a1', at: 0, receipt: { line: 'Opened' } })
    expect(chat.answer()).toMatchObject({ confirm: undefined, receipts: [{ line: 'Opened' }] })
    chat.emit({ type: 'receipt', id: 'a1', at: 0, receipt: { line: 'Undone' } })
    expect(chat.answer().receipts).toEqual([{ line: 'Undone' }])
  })
})

describe('a chat as a whole', () => {
  it('load picks up an answer still running, its draft, focus and learn switch', () => {
    const chat = start()
    const messages = [{ id: 'q1', role: 'user', text: 'hi' }, { id: 'a1', role: 'assistant', text: 'he' }]
    chat.emit({ type: 'load', messages, streaming: 'a1', guiding: 'a1', focusMessageId: 'q1', learn: false, draft: 'next' })
    expect(chat.answer()).toMatchObject({ streaming: true, guiding: true })
    expect(chat.result.current).toMatchObject({ busy: true, focusId: 'q1', learn: false, draft: { text: 'next', n: 1 } })
    chat.emit({ type: 'done', id: 'a1' })
    expect(chat.result.current.busy).toBe(false)
    chat.emit({ type: 'load', messages })
    expect(chat.result.current).toMatchObject({ busy: false, focusId: null, learn: true, draft: { text: '', n: 2 } })
  })

  it('takes another window’s words, the learn switch, and a message added at the end', () => {
    const chat = start()
    chat.emit({ type: 'draft', text: 'same' }, { type: 'draft', text: 'same' }, { type: 'learn', on: false })
    expect(chat.result.current).toMatchObject({ draft: { text: 'same', n: 2 }, learn: false })
    chat.emit({ type: 'append', message: { id: 'a1', role: 'assistant', text: 'report' } }, { type: 'append', message: { id: 'q9', role: 'user', text: 'note' } })
    expect(chat.answer().streaming).toBe(false)
    expect(chat.result.current.messages.map((m) => m.text)).toEqual(['report', 'note'])
  })

  it('reset empties it and tells the window; clear only empties what’s shown', () => {
    const onReset = vi.fn()
    const chat = start(onReset)
    chat.emit(asked, { type: 'reset' })
    expect(chat.result.current).toMatchObject({ messages: [], busy: false })
    expect(onReset).toHaveBeenCalled()
    chat.emit(asked)
    act(() => chat.result.current.clear())
    expect(chat.result.current).toMatchObject({ messages: [], busy: false })
  })
})
