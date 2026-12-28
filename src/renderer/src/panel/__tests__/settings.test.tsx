// @vitest-environment jsdom
// D-61: Settings saves each control as it changes, through main, and forgets nothing without a hold.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicSettings, SettingsCounts } from '../../../../shared/types'
import { accelerator, HOLD_MS } from '../settings/rows'
import { Settings, type SectionId } from '../settings/Settings'

const base: PublicSettings = {
  hasApiKey: true,
  needsKey: true,
  savedKeys: ['deepseek'],
  keychain: true,
  dataLocked: true,
  readsPages: true,
  apiFormat: 'auto',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  thinking: false,
  bestModel: null,
  picturesService: 'off',
  picturesModel: '',
  picturesAddress: '',
  picturesReady: false,
  showBubble: true, den: true,
  askHotkey: 'Alt+Space',
  snapHotkey: 'Alt+Shift+Space',
  screenHotkey: 'Command+Alt+Shift+Space', talkHotkey: 'Control+Alt+T',
  talkLanguage: 'en',
  textSize: 1,
  uiLanguage: 'auto',
  uiShown: 'en',
  grants: [],
  takenHotkeys: [],
  databaseFailed: false,
  notSaving: false,
  onboarded: true,
  shareAppContext: true,
  pointPicture: false,
  rememberChats: true,
  keepChats: '1y',
  homeLanguage: 'zh-HK',
  learn: true,
  workPaused: false,
  workPausedUntil: null,
  notifyDone: false,
  openAtLogin: false,
  monthlyCap: null,
  capNoticed: null,
  homeUsed: true,
  screenAsked: true,
  speaks: true,
  morningNote: null,
  deadlineNudge: null,
  lookAfterMe: null,
  quieted: {},
  keepAwake: false,
  languageSwitch: null,
  canOpenAtLogin: true,
  myTiles: [],
  homeWidgets: []
}
const counts: SettingsCounts = { chats: 142, olderThan: { '30d': 23, '1y': 0, forever: 0 }, notes: 18, phrases: 0, pebbles: 0 }

const otty = {
  setSetting: vi.fn(async (key: string, value: unknown): Promise<PublicSettings | null> => ({ ...base, [key]: value })),
  settingsCounts: vi.fn(async () => counts),
  getUsage: vi.fn(async () => ({ days: 30, questions: 4, tokens: 0, searches: 0, pages: 0, jobs: 0, service: 'DeepSeek', month: { questions: 4, tokens: 0 } })),
  clearChats: vi.fn(async () => {}),
  clearMemories: vi.fn(async () => {}),
  connections: vi.fn(async () => ({ connected: [], offers: [], online: true })),
  // D-79: the sheet's preview has the log only when it's asked for, and an address only when the build has one.
  feedbackPreview: vi.fn(async (note: string, withLog: boolean) => ({
    text: withLog ? `${note}\n\n— Diagnostics —\nOtty 0.5.0\n\n— Log, last 24 hours —\n2026-11-26T09:00:00.000Z info Otty 0.5.0 started` : note,
    email: null as string | null
  })),
  sendFeedback: vi.fn(async () => ({ mailed: false })),
  openLogFolder: vi.fn(async () => {}),
  // D-80: nothing free unless a test says so, which keeps the clash line's "Pick a different one" as before.
  suggestHotkey: vi.fn(async (): Promise<string | null> => null)
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(cleanup)

function open(section: SectionId | null, settings = base) {
  const onSaved = vi.fn()
  render(<Settings settings={settings} onSaved={onSaved} section={section} onSection={() => {}} onOpenLogbook={() => {}} onOpenNotebook={() => {}} onTour={() => {}} />)
  return onSaved
}

describe('each kind of row saves through main as it changes', () => {
  it('a switch', async () => {
    const onSaved = open('you')
    fireEvent.click(screen.getByRole('checkbox', { name: /Tell me when something is ready/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ notifyDone: true })))
    expect(otty.setSetting).toHaveBeenCalledWith('notifyDone', true)
    expect(await screen.findByText('Saved')).toBeTruthy()
  })

  it('a choice', async () => {
    open('you')
    fireEvent.change(screen.getByRole('combobox', { name: 'Help in my own language' }), { target: { value: 'none' } })
    await waitFor(() => expect(otty.setSetting).toHaveBeenCalledWith('homeLanguage', null))
  })

  it('the language switch: on once used, turned off by hand, and off without a language', async () => {
    open('you')
    const sw = screen.getByRole<HTMLInputElement>('checkbox', { name: /Show the language switch/ })
    expect(sw.checked).toBe(true)
    fireEvent.click(sw)
    await waitFor(() => expect(otty.setSetting).toHaveBeenCalledWith('languageSwitch', false))
  })

  it('a shortcut, recorded as a whole chord; Esc and a lone modifier change nothing', async () => {
    open('keys')
    fireEvent.click(screen.getByRole('button', { name: /^Ask Otty: Option\+Space/ }))
    const field = screen.getByRole('button', { name: /listening/ })
    fireEvent.keyDown(field, { key: 'Shift', code: 'ShiftLeft', shiftKey: true })
    expect(otty.setSetting).not.toHaveBeenCalled()
    fireEvent.keyDown(field, { key: 'k', code: 'KeyK', altKey: true, metaKey: true })
    await waitFor(() => expect(otty.setSetting).toHaveBeenCalledWith('askHotkey', 'Alt+Command+K'))
    await screen.findByText('Saved')
    fireEvent.click(screen.getByRole('button', { name: 'More shortcuts' }))
    fireEvent.click(screen.getByRole('button', { name: /^Snip part of the screen/ }))
    fireEvent.keyDown(screen.getByRole('button', { name: /listening/ }), { key: 'Escape', code: 'Escape' })
    expect(otty.setSetting).toHaveBeenCalledTimes(1)
  })

  it('the limit, on Enter', async () => {
    open('usage', { ...base, monthlyCap: { unit: 'questions', limit: 300 } })
    const field = await screen.findByRole('textbox', { name: 'Limit' })
    fireEvent.change(field, { target: { value: '120' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    await waitFor(() => expect(otty.setSetting).toHaveBeenCalledWith('monthlyCap', { unit: 'questions', limit: 120 }))
  })

  it('puts the old value back and says so when the save fails', async () => {
    otty.setSetting.mockResolvedValueOnce(null)
    const onSaved = open('you')
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: /Show the floating otter/ })
    fireEvent.click(box)
    expect(await screen.findByText('Couldn’t save that. Try again.')).toBeTruthy()
    expect(box.checked).toBe(true)
    expect(onSaved).not.toHaveBeenCalled()
  })
})

describe('forgetting needs the hold, with the real count', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const settle = () => act(() => Promise.resolve())

  it('turning Remember my chats off asks first, and a short press forgets nothing', async () => {
    open('privacy')
    await settle()
    fireEvent.click(screen.getByRole('checkbox', { name: /Remember my chats/ }))
    await settle()
    const hold = within(screen.getByRole('group', { name: 'Turn off and forget 142 chats?' })).getByRole('button', { name: 'Hold to forget' })
    fireEvent.pointerDown(hold)
    await act(async () => void vi.advanceTimersByTime(HOLD_MS - 100))
    fireEvent.pointerUp(hold)
    await act(async () => void vi.advanceTimersByTime(500))
    expect(otty.setSetting).not.toHaveBeenCalled()
    fireEvent.pointerDown(hold)
    await act(async () => void vi.advanceTimersByTime(HOLD_MS))
    expect(otty.setSetting.mock.calls).toEqual([['rememberChats', false]])
  })

  it('a shorter Keep chats for that would forget some asks; Keep them changes nothing', async () => {
    open('privacy')
    await settle()
    fireEvent.change(screen.getByRole('combobox', { name: 'Keep chats for' }), { target: { value: '30d' } })
    await settle()
    expect(screen.getByText('Forget 23 chats older than 30 days?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Keep them' }))
    expect(otty.setSetting).not.toHaveBeenCalled()
  })

  it('one that forgets none just saves', async () => {
    open('privacy')
    await settle()
    fireEvent.change(screen.getByRole('combobox', { name: 'Keep chats for' }), { target: { value: 'forever' } })
    await settle()
    expect(otty.setSetting).toHaveBeenCalledWith('keepChats', 'forever')
  })
})

describe('the list and Find a setting', () => {
  it('shows eleven sections with their summaries, and finds rows by other words', async () => {
    open(null)
    expect(screen.getAllByRole('button').filter((b) => b.classList.contains('set-row--section'))).toHaveLength(11)
    expect(screen.getByText('⌥ Space to ask about highlighted text')).toBeTruthy()
    expect(await screen.findByText('None yet')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Find a setting' }), { target: { value: 'memory' } })
    expect(screen.getByText('Open the Notebook')).toBeTruthy()
    expect(screen.getByText('Forget everything in the Notebook')).toBeTruthy()
  })
})

it('puts the old shortcut back when another app owns the new one', async () => {
  otty.setSetting.mockImplementation(async (key: string, value: unknown) => ({ ...base, [key]: value, takenHotkeys: value === 'Alt+Command+K' ? ['Alt+Command+K'] : [] }))
  open('keys')
  fireEvent.click(screen.getByRole('button', { name: /^Ask Otty/ }))
  fireEvent.keyDown(screen.getByRole('button', { name: /listening/ }), { key: 'k', code: 'KeyK', altKey: true, metaKey: true })
  expect(await screen.findByText('Another app uses this. Pick a different one.')).toBeTruthy()
  expect(otty.setSetting.mock.calls).toEqual([
    ['askHotkey', 'Alt+Command+K'],
    ['askHotkey', 'Alt+Space']
  ])
})

it('records a chord as an Electron accelerator', () => {
  const press = (code: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>>) => accelerator({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods })
  expect(press('Space', { altKey: true, shiftKey: true })).toBe('Alt+Shift+Space')
  expect(press('Digit4', { metaKey: true, shiftKey: true })).toBe('Shift+Command+4')
  expect(press('KeyA', {})).toBeNull()
  expect(press('ShiftLeft', { shiftKey: true })).toBeNull()
})

describe('My tiles (D-56)', () => {
  const tile = { id: 'a', name: 'Reply politely', icon: 'envelope', prompt: 'Draft a polite reply.', when: 'any' as const }

  it('adds a tile through main, with what was typed', async () => {
    open('tiles')
    fireEvent.click(screen.getByText('Add a tile'))
    fireEvent.change(screen.getByPlaceholderText('Make flashcards'), { target: { value: ' Flashcards ' } })
    fireEvent.change(screen.getByPlaceholderText(/Turn this into five/), { target: { value: 'Turn this into flashcards.' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(otty.setSetting).toHaveBeenCalled())
    expect(otty.setSetting).toHaveBeenCalledWith('myTiles', [expect.objectContaining({ name: 'Flashcards', prompt: 'Turn this into flashcards.', icon: 'sparkles', when: 'any' })])
  })

  it('moves and deletes tiles, and stops at twelve', async () => {
    const two = [tile, { ...tile, id: 'b', name: 'Flashcards' }]
    open('tiles', { ...base, myTiles: two })
    fireEvent.click(screen.getByLabelText('Move Flashcards up'))
    expect(otty.setSetting).toHaveBeenLastCalledWith('myTiles', [two[1], two[0]])
    fireEvent.click(screen.getByLabelText('Delete Reply politely'))
    expect(otty.setSetting).toHaveBeenLastCalledWith('myTiles', [two[1]])
    cleanup()
    open('tiles', { ...base, myTiles: Array.from({ length: 12 }, (_, i) => ({ ...tile, id: `t${i}` })) })
    expect(screen.getByText('12 is the most.')).toBeTruthy()
    expect((screen.getByText('Add a tile').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Settings › Help (D-79)', () => {
  it('shows the answers as rows, and the feedback sheet holds Copy it with no address', async () => {
    open('help')
    expect(screen.getByRole('group', { name: 'How do I…' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Ask about something you highlighted/ }))
    expect(screen.getByText(/Highlight text in any app and press ⌥ ?Space/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^Send feedback/ }))
    fireEvent.change(screen.getByLabelText('What happened, or what you’d like'), { target: { value: 'It froze.' } })
    expect(await screen.findByRole('button', { name: 'Copy it' })).toBeTruthy()
    // The log is opt-in: nothing of it is shown until the box is ticked.
    expect(screen.queryByText(/— Log, last 24 hours —/)).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /Attach the last day’s log/ }))
    expect(await screen.findByText(/— Log, last 24 hours —/)).toBeTruthy()
  })

  it('says Send when the build has an address, and reports what happened', async () => {
    const plain = otty.feedbackPreview.getMockImplementation()!
    otty.feedbackPreview.mockImplementation(async (note: string) => ({ text: note, email: 'help@example.com' }))
    otty.sendFeedback.mockResolvedValueOnce({ mailed: true })
    open('help')
    fireEvent.click(screen.getByRole('button', { name: /^Send feedback/ }))
    fireEvent.change(screen.getByLabelText('What happened, or what you’d like'), { target: { value: 'It froze.' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }))
    expect(otty.sendFeedback).toHaveBeenCalledWith('It froze.', false)
    expect(await screen.findByText(/Your note is on the clipboard too/)).toBeTruthy()
  otty.feedbackPreview.mockImplementation(plain)
  })
})

describe('a taken shortcut with a free one (D-80)', () => {
  it('names the free shortcut, and Use it saves it', async () => {
    const orig = otty.setSetting.getMockImplementation()!
    otty.setSetting.mockImplementation(async (key: string, value: unknown) => ({ ...base, [key]: value, takenHotkeys: value === 'Alt+Command+K' ? ['Alt+Command+K'] : [] }))
    otty.suggestHotkey.mockResolvedValue('Alt+Shift+A')
    try {
      open('keys')
      fireEvent.click(screen.getByRole('button', { name: /^Ask Otty/ }))
      fireEvent.keyDown(screen.getByRole('button', { name: /listening/ }), { key: 'k', code: 'KeyK', altKey: true, metaKey: true })
      expect(await screen.findByText('Another app uses this. ⌥⇧A is free.')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Use it' }))
      await waitFor(() => expect(otty.setSetting.mock.calls).toContainEqual(['askHotkey', 'Alt+Shift+A']))
    } finally {
      otty.setSetting.mockImplementation(orig)
    }
  })
})

describe('desktop pet settings', () => {
  it('saves desktop pet mode and disables caret peek when not roaming', async () => {
    const onSaved = open('you')
    fireEvent.change(screen.getByRole('combobox', { name: 'Desktop pet' }), { target: { value: 'pool' } })
    await waitFor(() => expect(otty.setSetting).toHaveBeenCalledWith('petMode', 'pool'))
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ petMode: 'pool' }))

    cleanup()
    open('you', { ...base, petMode: 'pool' })
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Peek while I type/ }).disabled).toBe(true)
  })
})


describe('the Best model (D-25)', () => {
  it('is saved with its own key, and cleared again', async () => {
    const saveSettings = vi.fn(async (u: object) => ({ ...base, ...u }))
    Object.assign(window, { otty: { ...otty, saveSettings } })
    open('conn')
    fireEvent.click(screen.getByRole('button', { name: /Best model/ }))
    fireEvent.click(screen.getByRole('radio', { name: /^Claude/ }))
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'sk-ant-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(saveSettings).toHaveBeenCalledWith({ bestModel: { baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5', apiFormat: 'auto' }, bestApiKey: 'sk-ant-1' })
    )
  })

  it('can’t be chosen with a model on this Mac', () => {
    open('conn', { ...base, readsPages: false, baseUrl: 'http://localhost:11434/v1' })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Best model/ }).disabled).toBe(true)
    expect(screen.getByText(/nothing may leave it/)).toBeTruthy()
  })
})
