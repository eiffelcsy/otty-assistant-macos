// @vitest-environment jsdom
// The saved chats: newest first, searched as you type, and forgotten only after a second yes.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatSearchHit, ChatSummary } from '../../../../shared/types'
import { History } from '../History'

const now = Date.now()
const chat = (id: string, more: Partial<ChatSummary> = {}): ChatSummary => ({ id, title: `Chat ${id}`, updatedAt: now, ...more })
const hit = (chatId: string, text = '', more: Partial<ChatSearchHit> = {}): ChatSearchHit => ({ chatId, title: `Chat ${chatId}`, updatedAt: now, snippet: { text, ranges: text ? [[0, 5]] : [] }, ...more })

let chats: ChatSummary[]
let event: (e: { type: string }) => void
const otty = {
  listChats: vi.fn(async () => chats),
  onChatEvent: vi.fn((f: typeof event) => ((event = f), () => {})),
  searchChats: vi.fn(async (_q: string): Promise<ChatSearchHit[]> => []),
  searchMeaning: vi.fn(async (_q: string): Promise<ChatSearchHit[]> => []),
  openChat: vi.fn(async (_id: string, _m?: string) => {}),
  deleteChat: vi.fn(async (_id: string) => {})
}
beforeEach(() => {
  chats = [chat('a'), chat('b')]
  vi.clearAllMocks()
  Object.assign(window, { otty })
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const onOpen = vi.fn()
const show = async () => {
  const view = render(<History onOpen={onOpen} focusSearch={1} keep="30d" />)
  await act(async () => {})
  return view
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const search = async (q: string) => {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: q } })
  await act(() => vi.advanceTimersByTimeAsync(200))
}

describe('the list of chats', () => {
  it('invites a first chat when there are none', async () => {
    chats = []
    await show()
    expect(screen.getByRole('heading', { name: 'No chats yet' })).toBeTruthy()
  })

  it('shows when each was, the app it came from, or the draft left in it', async () => {
    const min = 60_000
    chats = [chat('a'), chat('b', { updatedAt: now - 5 * min, app: 'Safari' }), chat('c', { updatedAt: now - 180 * min }), chat('d', { updatedAt: now - 26 * 60 * min }), chat('e', { updatedAt: now - 3 * 1440 * min }), chat('f', { updatedAt: new Date(2020, 0, 2).getTime() }), chat('g', { draft: 'half a question' })]
    const { container } = await show()
    const metas = [...container.querySelectorAll('.history__meta')].map((m) => m.textContent)
    expect(metas.slice(0, 5)).toEqual(['just now', 'Safari · 5 min ago', '3 h ago', 'yesterday', '3 days ago'])
    expect(metas[5]).toMatch(/Jan/)
    expect(metas[6]).toBe('Draft: half a question')
    expect(screen.getByText(/keeps chats for 30 days/)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
  })

  it('reloads when a chat changes, and opens one', async () => {
    await show()
    chats = [chat('z')]
    await act(async () => event({ type: 'delta' }))
    expect(screen.queryByText('Chat z')).toBeNull()
    await act(async () => event({ type: 'done' }))
    await press(/^Chat z/)
    expect(otty.openChat).toHaveBeenCalledWith('z', undefined)
    expect(onOpen).toHaveBeenCalled()
  })
})

describe('searching', () => {
  it('marks the match, opens at that message, and adds what is close in meaning (not twice)', async () => {
    await show()
    vi.useFakeTimers()
    otty.searchChats.mockResolvedValueOnce([hit('a', 'otter facts', { messageId: 'm1', app: 'Notes' })])
    otty.searchMeaning.mockResolvedValueOnce([hit('a'), hit('n')])
    await search('otter')
    expect(document.querySelector('mark')!.textContent).toBe('otter')
    const meant = screen.getByRole('region', { name: 'Close in meaning' })
    expect(within(meant).getByRole('button', { name: /Chat n/ })).toBeTruthy()
    expect(within(meant).queryByRole('button', { name: /Chat a/ })).toBeNull()
    await press(/otter facts/)
    expect(otty.openChat).toHaveBeenCalledWith('a', 'm1')
  })

  it('says nothing was found, and Esc clears the search first', async () => {
    await show()
    vi.useFakeTimers()
    await search('  zebra ')
    expect(screen.getByText('No chats mention “zebra”')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('')
    expect(screen.queryByText(/No chats mention/)).toBeNull()
  })

  it('drops an answer to an older keystroke', async () => {
    await show()
    vi.useFakeTimers()
    let late!: (h: ChatSearchHit[]) => void
    otty.searchChats.mockImplementationOnce(() => new Promise((r) => (late = r)))
    await search('o')
    await search('ot')
    await act(async () => late([hit('stale', 'stale words')]))
    expect(screen.queryByText('Chat stale')).toBeNull()
  })
})

describe('forgetting', () => {
  it('asks by name, and Cancel keeps it', async () => {
    await show()
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Forget this chat' })[0]))
    expect(screen.getByRole('heading', { name: 'Forget “Chat a”?' })).toBeTruthy()
    await press('Cancel')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(otty.deleteChat).not.toHaveBeenCalled()
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Forget this chat' })[0]))
    await press('Forget')
    expect(otty.deleteChat).toHaveBeenCalledWith('a')
    expect(screen.queryByText('Chat a')).toBeNull()
  })

  it('forgets several picked at once', async () => {
    await show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select “Chat a”' }))
    expect(screen.getByRole('toolbar', { name: 'Selected chats' }).textContent).toContain('1 selected')
    await press('Select all')
    await press('Forget selected chats')
    expect(screen.getByRole('heading', { name: 'Forget 2 chats?' })).toBeTruthy()
    await press('Forget')
    expect(otty.deleteChat.mock.calls).toEqual([['a'], ['b']])
  })

  it('a selection is cleared by its button, by Esc, or by unticking', async () => {
    await show()
    const box = () => screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select “Chat a”' })
    fireEvent.click(box())
    fireEvent.click(box())
    expect(screen.queryByRole('toolbar')).toBeNull()
    fireEvent.click(box())
    await press('Clear selection')
    fireEvent.click(box())
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box().checked).toBe(false)
  })
})
