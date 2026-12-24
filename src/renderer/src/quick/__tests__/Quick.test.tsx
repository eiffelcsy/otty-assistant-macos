// @vitest-environment jsdom
// The quick view: collect what was captured, ask with ↵, follow up, carry on in the chat, or put it away.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PanelOpenPayload } from '../../../../shared/types'
import { Quick } from '../Quick'

let open: (p: PanelOpenPayload) => void
let chat: ((e: object) => void)[]
let settings: object
const otty = {
  onQuickOpen: vi.fn((f: typeof open) => ((open = f), () => {})),
  onChatEvent: vi.fn((f: (e: object) => void) => (chat.push(f), () => void (chat = chat.filter((x) => x !== f)))),
  chatReady: vi.fn(),
  onOttyMood: vi.fn(() => () => {}),
  getSettings: vi.fn(async () => settings),
  saveSettings: vi.fn(async () => settings),
  quickState: vi.fn(),
  quickResize: vi.fn(),
  sendMessage: vi.fn(),
  closeQuick: vi.fn(),
  expandQuick: vi.fn(),
  setDraft: vi.fn(),
  stop: vi.fn(async () => {}),
  setChatLearn: vi.fn(async () => {}),
  listPhrases: vi.fn(async () => []),
  keptPebbles: vi.fn(async () => [])
}
beforeEach(() => {
  chat = []
  settings = { homeLanguage: null, languageSwitch: false, homeUsed: false, workPaused: false, readsPages: true, learn: true, askHotkey: 'Alt+Space' }
  vi.clearAllMocks()
  Object.assign(window, { otty })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  Element.prototype.scrollTo = () => {}
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const text = (words: string) => ({ kind: 'text' as const, text: words })
const show = async (p: Partial<PanelOpenPayload> = {}) => {
  render(<Quick />)
  await act(async () => open({ context: null, ...p }))
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const key = (k: string, target: Element | Window = window) => act(async () => void fireEvent.keyDown(target, { key: k }))
const events = (...all: object[]) => act(async () => all.forEach((e) => chat.forEach((f) => f(e))))
const box = () => screen.getAllByRole<HTMLTextAreaElement>('textbox')[0]
const answered = () => events({ type: 'user', id: 'q', text: 'Explain', captures: [], app: null }, { type: 'start', id: 'a' }, { type: 'delta', id: 'a', text: 'Fur.' }, { type: 'done', id: 'a' })

describe('asking', () => {
  it('↵ on an empty box runs the first action on the capture', async () => {
    await show({ context: text('Sea otters keep warm through thermoregulation, using dense underfur that traps air rather than a layer of blubber.'), app: { name: 'Safari' } })
    expect(box().placeholder).toBe('Ask about this, or press ↵ to explain it')
    await press(/ask Otty/)
    expect(otty.sendMessage).toHaveBeenCalledWith(expect.any(String), [expect.objectContaining({ app: { name: 'Safari' } })], expect.objectContaining({ fresh: true, action: expect.any(String) }))
    await events({ type: 'user', id: 'q', text: 'x', captures: [], app: null })
    expect(screen.getByText('Otty is thinking')).toBeTruthy()
    expect(otty.quickState).toHaveBeenLastCalledWith({ collecting: false, pinned: false, working: false })
  })

  it('a typed question goes as typed, about the app, which can be left out', async () => {
    await show({ app: { name: 'Mail' } })
    await key('Enter', box())
    expect(otty.sendMessage).not.toHaveBeenCalled()
    await press('Don’t tell Otty about this app')
    fireEvent.change(box(), { target: { value: ' why? ' } })
    await key('Enter', box())
    expect(otty.sendMessage).toHaveBeenCalledWith('why?', [], expect.objectContaining({ app: null, action: undefined }))
  })

  it('collects up to four, drops one, forgets its app, and says when it’s full', async () => {
    await show({ context: text('one'), app: { name: 'Notes' } })
    await press('Add more')
    expect(screen.getByText(/Highlight or snip more/)).toBeTruthy()
    for (const w of ['two', 'three', 'four', 'five']) await act(async () => open({ context: text(w), add: true }))
    expect(screen.getByText(/at once\. Ask about these first\./)).toBeTruthy()
    expect(box().placeholder).toBe('Ask about these, or press ↵ to compare them')
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Don’t tell Otty about this app' })))
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]))
    expect(screen.queryByText('one')).toBeNull()
  })

  it('offers to check writing', async () => {
    await show({ context: text('She go home every days after school, and she never do her homework before the dinner is ready.') })
    await press('Check writing')
    expect(otty.sendMessage).toHaveBeenCalledWith(expect.any(String), expect.any(Array), expect.objectContaining({ action: 'proofread' }))
  })

  it('asks nothing while paused, until let carry on', async () => {
    settings = { ...settings, workPaused: true }
    await show({ context: text('words') })
    expect(screen.queryByRole('button', { name: /ask Otty/ })).toBeNull()
    fireEvent.change(box(), { target: { value: 'why' } })
    await key('Enter', box())
    expect(otty.sendMessage).not.toHaveBeenCalled()
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: /Carry on/ }).at(-1)!))
    expect(otty.saveSettings).toHaveBeenCalledWith({ workPaused: false })
    expect(screen.getByRole('button', { name: /ask Otty/ })).toBeTruthy()
  })
})

describe('after the answer', () => {
  const asked = async () => {
    await show({ context: text('underfur') })
    await press(/ask Otty/)
    await answered()
    otty.sendMessage.mockClear()
  }

  it('follows up in the same chat; ↵ with nothing carries on in the panel', async () => {
    await asked()
    fireEvent.change(box(), { target: { value: 'more?' } })
    await key('Enter', box())
    expect(otty.sendMessage).toHaveBeenCalledWith('more?', [])
    expect(box().value).toBe('')
    await key('Enter', box())
    expect(otty.expandQuick).toHaveBeenCalledTimes(1)
    await key('Enter')
    await press(/continue in chat/)
    expect(otty.expandQuick).toHaveBeenCalledTimes(3)
  })

  it('takes words a picture card hands over, and takes them along to the chat', async () => {
    await asked()
    await act(async () => void window.dispatchEvent(new CustomEvent('otty:fill', { detail: 'make it blue' })))
    expect(box().value).toBe('make it blue')
    await press(/continue in chat/)
    expect(otty.setDraft).toHaveBeenCalledWith('make it blue')
  })

  it('“don’t learn” turns learning off for this chat', async () => {
    await asked()
    await press(/don’t learn/)
    expect(otty.setChatLearn).toHaveBeenCalledWith(false)
  })

  it('a new open starts again, and Esc puts it away', async () => {
    await asked()
    await key('Escape')
    expect(otty.closeQuick).toHaveBeenCalled()
    await press(/close/)
    await act(async () => open({ context: null }))
    await events({ type: 'reset' })
    expect(box().placeholder).toBe('Ask Otty anything…')
  })

  it('leaves Esc to an open explain card', async () => {
    await asked()
    const card = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'explain-card' }))
    await key('Escape')
    expect(otty.closeQuick).not.toHaveBeenCalled()
    card.remove()
  })
})
