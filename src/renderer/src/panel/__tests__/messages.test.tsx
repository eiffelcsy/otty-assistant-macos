// @vitest-environment jsdom
// An answer and everything under it: copy, try again with its undo list, errors, what was noted and kept.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Capture, RewindPlan } from '../../../../shared/types'
import type { Assistant, UiMessage } from '../../lib/useChat'
import { Added, AppTag, AssistantMessage, CaptureList, HiddenLine, sourceFor, UserText } from '../Messages'

vi.mock('../../draw/DrawingCard', () => ({ DrawingCard: ({ chart }: { chart?: { table: string } }) => <div>chart {chart?.table}</div> }))

let plan: RewindPlan | null
const otty = {
  copyText: vi.fn(async (_t: string) => {}),
  rewindPlan: vi.fn(async (_id: string) => plan),
  rewind: vi.fn(async (..._a: unknown[]) => ({ text: 'why?', captures: [], files: [] })),
  resetChat: vi.fn(async () => {}),
  openChat: vi.fn(async () => {}),
  undoMemory: vi.fn(async () => {}),
  openMemories: vi.fn(async () => {}),
  why: vi.fn(async () => []),
  keptPebbles: vi.fn(async (_id: string) => [] as number[]),
  keepPebble: vi.fn(async (_id: string, _i: number, _on: boolean) => true),
  showDrawing: vi.fn(),
  pickUpText: vi.fn(),
  hiddenLines: vi.fn(async () => [])
}
beforeEach(() => {
  plan = { undo: [], lasting: [] }
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(cleanup)

const answer = (more: Partial<Assistant> = {}): Assistant => ({ id: 'a1', role: 'assistant', text: 'Because **fur**.', tools: [], streaming: false, ...more })
const show = async (more: Partial<Assistant> = {}, props: Partial<Parameters<typeof AssistantMessage>[0]> = {}) => {
  const view = render(<AssistantMessage m={answer(more)} latest {...props} />)
  await act(async () => {})
  return view
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const item = (name: string) => act(async () => void fireEvent.click(screen.getByRole('menuitem', { name })))
const key = (k: string, more: object = {}) => act(async () => void fireEvent.keyDown(window, { key: k, metaKey: true, ...more }))

describe('copying and trying again', () => {
  it('copies the words without explain links, by button or ⇧⌘C', async () => {
    await show({ text: 'Dense [underfur](#explain).' })
    await press('Copy')
    await key('C', { shiftKey: true })
    expect(otty.copyText.mock.calls).toEqual([['Dense underfur.'], ['Dense underfur.']])
  })

  it('tries again at once when nothing would be undone, and with a twist', async () => {
    await show()
    await press('Try again')
    expect(otty.rewind).toHaveBeenLastCalledWith('a1', [], 'retry', undefined)
    await press('More')
    await item('Simpler')
    expect(otty.rewind).toHaveBeenLastCalledWith('a1', [], 'retry', 'simpler')
    await key('r')
    expect(otty.rewind).toHaveBeenCalledTimes(3)
    await key('r', { altKey: true })
    await key('x')
    expect(otty.rewind).toHaveBeenCalledTimes(3)
  })

  it('↑’s event edits the latest question, only where Edit is offered', async () => {
    const edit = () => act(async () => void window.dispatchEvent(new Event('otty:edit-question')))
    await show()
    await edit()
    expect(otty.rewind).not.toHaveBeenCalled()
    cleanup()
    await show({}, { onEdit: vi.fn() })
    await edit()
    expect(otty.rewind).toHaveBeenCalledWith('a1', [], 'edit', undefined)
  })

  it('first says what it will undo and what it can’t; unticked stays', async () => {
    plan = { undo: [{ id: 'u1', label: 'Remove the reminder' }, { id: 'u2', label: 'Forget a note' }], lasting: ['A mail was sent'] }
    const onEdit = vi.fn()
    await show({}, { onEdit })
    await press('More')
    await item('Edit question')
    const card = screen.getByRole('group', { name: 'Edit your question?' })
    expect(within(card).getByText('A mail was sent')).toBeTruthy()
    fireEvent.click(within(card).getByRole('checkbox', { name: 'Forget a note' }))
    fireEvent.click(within(card).getByRole('checkbox', { name: 'Remove the reminder' }))
    fireEvent.click(within(card).getByRole('checkbox', { name: 'Remove the reminder' }))
    await act(async () => void fireEvent.click(within(card).getByRole('button', { name: 'Edit question' })))
    expect(otty.rewind).toHaveBeenCalledWith('a1', ['u1'], 'edit', undefined)
    expect(onEdit).toHaveBeenCalledWith({ text: 'why?', captures: [], files: [] })
  })

  it('Keep this answer leaves it, and no plan means nothing happens', async () => {
    plan = { undo: [], lasting: ['Sent'] }
    await show()
    await press('Try again')
    await press('Keep this answer')
    expect(screen.queryByRole('group')).toBeNull()
    plan = null
    await press('Try again')
    expect(otty.rewind).not.toHaveBeenCalled()
  })

  it('an instant sum offers its working and copies only the result', async () => {
    await show({ text: '**4**', calc: { expression: '2+2', result: '4' } })
    expect(screen.getByText('= 4')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    await press('Copy')
    expect(otty.copyText).toHaveBeenCalledWith('4')
  })

  it('offers the other language', async () => {
    const onClick = vi.fn()
    await show({}, { again: { label: 'In 中文, please', onClick } })
    await press('More')
    await item('In 中文, please')
    expect(onClick).toHaveBeenCalled()
  })
})

describe('when it went wrong', () => {
  it('a key problem opens Settings', async () => {
    const onSettings = vi.fn()
    await show({ text: '', error: 'That key didn’t work.', errorKind: 'key' }, { onSettings })
    await press('Open Settings')
    expect(onSettings).toHaveBeenCalled()
  })

  it('a chat too long starts a new one', async () => {
    await show({ text: '', error: 'Too long.', errorKind: 'too-long' })
    await press('Start a new chat')
    expect(otty.resetChat).toHaveBeenCalled()
  })

  it('anything else can be tried again, from inside the card', async () => {
    await show({ text: '', error: 'Offline.' })
    await act(async () => void fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' })))
    expect(otty.rewind).toHaveBeenCalled()
  })

  it('a stopped answer says so', async () => {
    await show({ stopped: true })
    expect(screen.getByText('You stopped this answer.')).toBeTruthy()
  })
})

describe('under an answer', () => {
  it('shows what its tools did, and a result or source can be pressed', async () => {
    await show({
      tools: [
        { callId: '1', label: 'Reading', status: 'running' },
        { callId: '2', label: 'Searched', status: 'denied' },
        { callId: '3', label: 'Ran', status: 'error' },
        { callId: '4', label: '42', status: 'done', copy: '42' },
        { callId: '5', label: 'Otter chat', status: 'done', open: { chatId: 'c', messageId: 'm' } }
      ]
    })
    expect(screen.getByText(/Reading…/)).toBeTruthy()
    expect(screen.getByText(/\(skipped\)/)).toBeTruthy()
    expect(screen.getByText(/\(didn’t work\)/)).toBeTruthy()
    await press('42')
    expect(otty.copyText).toHaveBeenCalledWith('42')
    await press('Otter chat')
    expect(otty.openChat).toHaveBeenCalledWith('c', 'm')
  })

  it('shows what was noted, with Undo, why, and the Notebook', async () => {
    await show({
      memories: [
        { memoryId: 1, text: 'Lives in Hong Kong', action: 'added' },
        { memoryId: 2, text: 'Likes tea', action: 'updated', before: 'Likes coffee' },
        { memoryId: 3, text: 'Old', action: 'forgotten', undone: true },
        { memoryId: 4, text: 'New', action: 'added', undone: true }
      ]
    })
    expect(screen.getByText('(was: Likes coffee)')).toBeTruthy()
    expect(screen.getByText('Remembered again')).toBeTruthy()
    expect(screen.getByText('Forgotten')).toBeTruthy()
    await press('Undo: Noted: Lives in Hong Kong')
    expect(otty.undoMemory).toHaveBeenCalledWith('a1', 1)
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Why Otty knows this' })[0]))
    expect(otty.why).toHaveBeenCalledWith('memory', '1')
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Edit in the Notebook' })[0]))
    expect(otty.openMemories).toHaveBeenCalled()
  })

  it('lists the notes it used', async () => {
    await show({ used: [{ memoryId: 1, text: 'Is a nurse' }] })
    await press('Used 1 note from your Notebook')
    expect(screen.getByRole('menuitem', { name: 'Is a nurse' })).toBeTruthy()
    await item('Open the Notebook')
    expect(otty.openMemories).toHaveBeenCalled()
  })

  it('shows how numbers were worked out, even code full of backticks, and a sum that doesn’t add up', async () => {
    const { container } = await show({ worked: [{ table: 't', explain: 'Added the column.', code: 'const s = ```x```' }], mismatch: 'The total looks off.', charts: [{ title: 'c', code: 'pie', table: 'T1' }] })
    expect(screen.getByRole('note').textContent).toBe('The total looks off.')
    expect(screen.getByText('chart T1')).toBeTruthy()
    await press(/How this was worked out/)
    expect(screen.getByText('Added the column.')).toBeTruthy()
    expect(container.querySelector('.worked pre')!.textContent).toContain('const s = ```x```')
  })

  it('keeps the whole answer in the Pouch and takes it out again', async () => {
    await show()
    await press('More')
    await item('Keep this answer')
    expect(otty.keepPebble).toHaveBeenLastCalledWith('a1', expect.any(Number), true)
    await press('More')
    await item('Kept in your Pouch. Take it out')
    expect(otty.keepPebble).toHaveBeenLastCalledWith('a1', expect.any(Number), false)
  })
})

describe('around a question', () => {
  const app = { name: 'Safari', url: 'https://example.org/page' }
  const captures: Capture[] = [
    { id: '1', app, context: { kind: 'text', text: 'x'.repeat(200) } },
    { id: '2', app: { name: 'Notes', url: 'nonsense' }, context: { kind: 'image', dataUrl: 'data:image/png;base64,AA', width: 1, height: 1, wholeScreen: true } },
    { id: '3', app: null, context: { kind: 'image', dataUrl: '', width: 1, height: 1 } },
    { id: '4', app: null, context: { kind: 'image', dataUrl: '', width: 1, height: 1, wholeScreen: true } }
  ]

  it('lists what was captured and from where, and lets each be removed', async () => {
    const onRemove = vi.fn()
    const onForgetApp = vi.fn()
    render(<CaptureList captures={captures} compact onRemove={onRemove} onForgetApp={onForgetApp} />)
    expect(screen.getByText('example.org', { exact: false })).toBeTruthy()
    expect(screen.getByText('Screen snip (not saved)')).toBeTruthy()
    expect(screen.getByText('Whole screen (not saved)')).toBeTruthy()
    expect(screen.getByText(`${'x'.repeat(90)}…`)).toBeTruthy()
    await press('Open snip larger')
    expect(otty.showDrawing).toHaveBeenCalledWith(expect.objectContaining({ screenshot: true }))
    await press('Pick up text')
    expect(otty.pickUpText).toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0])
    expect(onRemove).toHaveBeenCalledWith('1')
    fireEvent.click(screen.getAllByRole('button', { name: 'Don’t tell Otty about this app' })[0])
    expect(onForgetApp).toHaveBeenCalledWith('1')
  })

  it('a sent highlight folds, and opens when pressed or when find asks', async () => {
    const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900)
    const { container } = render(<CaptureList captures={[captures[0]]} />)
    await press('Show all')
    await press('Show less')
    await act(async () => void container.querySelector('.context-text__body')!.dispatchEvent(new Event('otty-unfold')))
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy()
    cleanup()
    render(<UserText text="long" />)
    await press('Show all')
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy()
    height.mockRestore()
  })

  it('a comparison reads the highlight of the question just before', () => {
    const messages = [{ id: 'q', role: 'user', captures: [captures[0]] }, { id: 'a1', role: 'assistant' }] as UiMessage[]
    expect(sourceFor(messages, 'a1')).toContain('xxx')
    expect(sourceFor([messages[1]], 'a1')).toBe('')
  })

  it('says a key was hidden, and that a message joined', async () => {
    render(
      <>
        <AppTag app={{ name: 'Mail', title: 'Inbox' }} />
        <Added joined />
        <HiddenLine id="q" hidden={2} />
        <HiddenLine id="q2" hidden={0} />
      </>
    )
    expect(screen.getByText('Added')).toBeTruthy()
    await press('2 keys hidden')
    expect(screen.getByRole('button', { name: '2 keys hidden' }).getAttribute('aria-expanded')).toBe('true')
    expect(otty.hiddenLines).toHaveBeenCalled()
  })
})
