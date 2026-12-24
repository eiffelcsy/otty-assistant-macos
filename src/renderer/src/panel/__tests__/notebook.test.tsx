// @vitest-environment jsdom
// D-61, D-116: the Notebook lists what Otty knows, where it came from, and lets the user change it; phrases are practised.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Memory, Phrase, RewindDone, RewindSheetPlan, Slip, WhyStep } from '../../../../shared/types'
import { Notebook } from '../Notebook'

const memory = (id: number, more: Partial<Memory> = {}): Memory => ({ id, text: `Fact ${id}`, kind: 'about', origin: 'told', status: 'active', confidence: 1, createdAt: new Date(2026, 0, 5).getTime(), updatedAt: 0, ...more })
const phrase = (id: string, more: Partial<Phrase> = {}): Phrase => ({ id, term: `term ${id}`, lang: 'en', meaning: `meaning ${id}`, example: `I saw a term ${id} today.`, source: '', dueAt: 0, days: 0, ease: 2.5, ...more }) as Phrase
const plan: RewindSheetPlan = {
  title: 'Forget “Fact 1”',
  cannot: [{ id: 'c', label: 'A mail went out', at: 1 }],
  undo: [{ id: 'u', label: 'Reminder removed', at: 1 }],
  built: [{ id: 'b', label: 'Event removed', at: 2 }],
  learned: [{ id: 'l', label: 'Likes short answers', at: 1 }],
  changed: [{ id: 'x', label: 'A note you edited', at: 1 }]
}

let memories: Memory[]
let phrases: Phrase[]
let slips: Slip[]
let why: WhyStep[]
const otty = {
  listMemories: vi.fn(async () => memories),
  listPhrases: vi.fn(async () => phrases),
  listSlips: vi.fn(async () => slips),
  addMemory: vi.fn(async (text: string) => (memories = text.includes('password') ? memories : [...memories, memory(99, { text, origin: 'settings' })])),
  updateMemory: vi.fn(async (id: number, change: Partial<Memory>) => (memories = memories.map((m) => (m.id === id ? { ...m, ...change } : m)))),
  removeMemory: vi.fn(async (id: number) => (memories = memories.filter((m) => m.id !== id))),
  removeSlip: vi.fn(async (_id: number) => (slips = [])),
  removePhrase: vi.fn(async (id: string) => (phrases = phrases.filter((p) => p.id !== id))),
  answerPhrase: vi.fn(async (_id: string, _a: string) => phrases),
  openChat: vi.fn(async (_id: string) => {}),
  why: vi.fn(async (_k: string, _id: string) => why),
  planUndo: vi.fn(async (_k: string, _id: string, _keep: string[]): Promise<RewindSheetPlan | null> => plan),
  runUndo: vi.fn(async (_k: string, _id: string, _keep: string[]): Promise<RewindDone> => ({ line: 'Done. 2 things undone.', failed: '1 is still there.' }))
}
beforeEach(() => {
  memories = [memory(1, { sourceChatId: 'c1' }), memory(2, { kind: 'preference', origin: 'observed' }), memory(3, { kind: 'goal', origin: 'settings' }), memory(4)]
  phrases = []
  slips = []
  why = []
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const onOpenChat = vi.fn()
const show = async (props: Partial<Parameters<typeof Notebook>[0]> = {}) => {
  const view = render(<Notebook onOpenChat={onOpenChat} {...props} />)
  await act(async () => {})
  return view
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const first = (name: string) => act(async () => void fireEvent.click(screen.getAllByRole('button', { name })[0]))

describe('what Otty knows', () => {
  it('groups by kind, says where each came from, and opens the chat', async () => {
    const onBack = vi.fn()
    await show({ onBack })
    for (const label of ['About you', 'How you like answers', 'What you’re working towards']) expect(screen.getByText(label)).toBeTruthy()
    expect(screen.getByText('Noticed from how you use Otty')).toBeTruthy()
    expect(screen.getByText('Added by you')).toBeTruthy()
    expect(screen.getAllByText('From a chat on 5 Jan').length).toBe(2)
    await press('From a chat on 5 Jan')
    expect(otty.openChat).toHaveBeenCalledWith('c1')
    expect(onOpenChat).toHaveBeenCalled()
    await press('All settings')
    expect(onBack).toHaveBeenCalled()
  })

  it('says so when there’s nothing', async () => {
    memories = []
    await show()
    expect(screen.getByText(/Nothing yet\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'All settings' })).toBeNull()
  })

  it('edits one; Esc and an empty edit leave it as it was', async () => {
    await show()
    const box = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Edit what Otty knows' })
    await first('Edit')
    fireEvent.change(box(), { target: { value: 'oops' } })
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(screen.getByText('Fact 1')).toBeTruthy()
    await first('Edit')
    fireEvent.change(box(), { target: { value: '  ' } })
    await act(async () => void fireEvent.blur(box()))
    expect(otty.updateMemory).not.toHaveBeenCalled()
    await first('Edit')
    fireEvent.change(box(), { target: { value: ' Fact one ' } })
    await act(async () => void fireEvent.keyDown(box(), { key: 'Enter' }))
    expect(otty.updateMemory).toHaveBeenCalledWith(1, { text: 'Fact one' })
  })

  it('pauses, resumes and deletes', async () => {
    await show()
    await first('Pause: keep it, but don’t use it')
    expect(otty.updateMemory).toHaveBeenLastCalledWith(1, { status: 'paused' })
    await press('Use this again')
    expect(otty.updateMemory).toHaveBeenLastCalledWith(1, { status: 'active' })
    await first('Delete')
    expect(otty.removeMemory).toHaveBeenCalledWith(1)
    expect(screen.queryByText('Fact 1')).toBeNull()
  })

  it('adds one, and says why a secret was refused', async () => {
    await show()
    const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'Add something Otty should know' })
    await act(async () => void fireEvent.keyDown(box, { key: 'Enter' }))
    expect(otty.addMemory).not.toHaveBeenCalled()
    fireEvent.change(box, { target: { value: 'my password is x' } })
    await press('Add')
    expect(screen.getByText('Otty never keeps passwords, keys or codes.')).toBeTruthy()
    fireEvent.change(box, { target: { value: 'I’m a nurse' } })
    expect(screen.queryByText(/never keeps/)).toBeNull()
    await act(async () => void fireEvent.keyDown(box, { key: 'Enter' }))
    expect(screen.getByText('I’m a nurse')).toBeTruthy()
    expect(box.value).toBe('')
  })

  it('shows the fixes Otty keeps making once there are three', async () => {
    slips = [1, 2, 3].map((id) => ({ id, lang: 'en', was: `teh${id}`, now: 'the', kind: 'spelling', count: 4 }))
    await show()
    expect(screen.getByText('“teh1” → “the”')).toBeTruthy()
    const writing = screen.getByRole('heading', { name: 'Writing' }).parentElement!
    await act(async () => void fireEvent.click(within(writing).getAllByRole('button', { name: 'Delete' })[0]))
    expect(otty.removeSlip).toHaveBeenCalledWith(1)
    expect(screen.queryByRole('heading', { name: 'Writing' })).toBeNull()
  })
})

describe('why, and taking it back (D-116)', () => {
  it('lists the steps oldest first with a way to the chat', async () => {
    why = [{ at: 2, line: 'Otty noted it', when: 'Today' }, { at: 1, line: 'You told Otty', when: '', open: { chatId: 'c1', messageId: 'm1' } }]
    await show()
    await first('Why Otty knows this')
    expect(within(screen.getByRole('list', { name: 'Why' })).getAllByRole('listitem')[0].textContent).toContain('You told Otty')
    await press('Open: You told Otty')
    expect(onOpenChat).toHaveBeenCalled()
  })

  it('says when Otty can’t tell why any more', async () => {
    otty.why.mockRejectedValueOnce(new Error('gone'))
    await show()
    await first('Why Otty knows this')
    expect(screen.getByText('Otty can’t tell why any more.')).toBeTruthy()
  })

  const sheet = async () => {
    await show()
    await first('Why Otty knows this')
    await press('Remove it and what rests on it')
    return screen.getByRole('dialog')
  }

  it('lists what can’t be undone first, honours a tick, and runs only when held', async () => {
    const dialog = await sheet()
    expect(within(dialog).getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toStrictEqual(['Can’t be undone', 'Will be undone (2)', 'What Otty learned from it', 'Left as it is, because it’s changed since'])
    await act(async () => void fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Likes short answers' })))
    expect(otty.planUndo).toHaveBeenLastCalledWith('memory', '1', ['l'])
    await act(async () => void fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Likes short answers' })))
    expect(otty.planUndo).toHaveBeenLastCalledWith('memory', '1', [])
    vi.useFakeTimers()
    fireEvent.pointerDown(within(dialog).getByRole('button', { name: 'Rewind' }))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(otty.runUndo).toHaveBeenCalledWith('memory', '1', [])
    expect(within(dialog).getByText('Done. 2 things undone.')).toBeTruthy()
    expect(within(dialog).getByText('1 is still there.')).toBeTruthy()
    memories = []
    await press('Done')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('Fact 1')).toBeNull()
  })

  it('says it didn’t work when main fails', async () => {
    otty.runUndo.mockRejectedValueOnce(new Error('no'))
    const dialog = await sheet()
    vi.useFakeTimers()
    fireEvent.pointerDown(within(dialog).getByRole('button', { name: 'Rewind' }))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(within(dialog).getByText('That didn’t work.')).toBeTruthy()
  })

  it('nothing to undo closes with Esc, leaving the list alone', async () => {
    otty.planUndo.mockRejectedValueOnce(new Error('no'))
    const dialog = await sheet()
    expect(within(dialog).getByText('There’s nothing here to undo.')).toBeTruthy()
    otty.listMemories.mockClear()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(otty.listMemories).not.toHaveBeenCalled()
  })
})

describe('the phrasebook', () => {
  beforeEach(() => {
    phrases = [phrase('a'), phrase('b', { lang: 'zh-HK', dueAt: Number.MAX_SAFE_INTEGER, example: '' })]
  })
  const open = async () => {
    await show()
    await press('Phrasebook')
  }

  it('searches, opens and removes a phrase', async () => {
    await open()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zebra' } })
    expect(screen.getByText('No phrase matches that.')).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'TERM A' } })
    await press(/term a/)
    expect(screen.getByText('I saw a term a today.')).toBeTruthy()
    await press('Remove')
    expect(otty.removePhrase).toHaveBeenCalledWith('a')
    await press('Notes')
    expect(screen.getByText('Fact 1')).toBeTruthy()
  })

  it('practises only what is due: the word hidden until shown, answered by key', async () => {
    await open()
    await press('Practise 1')
    expect(screen.getByText('I saw a ＿＿＿ today.')).toBeTruthy()
    await act(async () => void fireEvent.keyDown(window, { key: '1' }))
    expect(otty.answerPhrase).not.toHaveBeenCalled()
    await act(async () => void fireEvent.keyDown(window, { key: ' ' }))
    expect(screen.getByText('meaning a')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Again/ }).textContent).toContain('10 min')
    await act(async () => void fireEvent.keyDown(window, { key: '2' }))
    expect(otty.answerPhrase).toHaveBeenCalledWith('a', 'good')
    expect(screen.getByText('That’s all for today.')).toBeTruthy()
    await press('Back to the phrasebook')
    expect(screen.getByRole('searchbox')).toBeTruthy()
  })

  it('opens straight into practice when asked, and can be stopped', async () => {
    const onPractised = vi.fn()
    await show({ practise: true, onPractised })
    expect(onPractised).toHaveBeenCalled()
    await press(/^Show/)
    await press(/Easy/)
    expect(otty.answerPhrase).toHaveBeenCalledWith('a', 'easy')
    await press('Back to the phrasebook')
    await press('Practise 1')
    await press('Stop practising')
    expect(screen.getByRole('searchbox')).toBeTruthy()
  })
})
