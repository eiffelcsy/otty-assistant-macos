// @vitest-environment jsdom
// FIRST_RUN: the first run's steps, the key never kept on screen, the permission tick, and the practice by doing.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRACTICE } from '../../../../shared/practice'
import type { Permissions, PublicSettings } from '../../../../shared/types'
import { Onboarding } from '../Onboarding'

let settings: PublicSettings
let perms: Permissions
let practiceKey: () => void
let chat: (e: { type: string }) => void
let copied: string | null
const otty = {
  saveSettings: vi.fn(async (s: object) => ({ ...settings, ...s, savedKeys: 'apiKey' in s ? ['deepseek'] : settings.savedKeys })),
  testConnection: vi.fn(async () => ({ ok: true, message: '' })),
  getSettings: vi.fn(async () => settings),
  getPermissions: vi.fn(async () => perms),
  openPermissionSettings: vi.fn(async (_p: string) => {}),
  openExternal: vi.fn(async (_u: string) => {}),
  copiedKey: vi.fn(async (_id: string) => copied),
  pickUpText: vi.fn(async (_p: string) => {}),
  setPracticing: vi.fn(async (_on: boolean) => {}),
  practiceAsk: vi.fn(async () => {}),
  onPracticeKey: vi.fn((f: () => void) => ((practiceKey = f), () => {})),
  onChatEvent: vi.fn((f: typeof chat) => ((chat = f), () => {}))
}
beforeEach(() => {
  settings = { askHotkey: 'Alt+Space', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', apiFormat: 'auto', savedKeys: [], keychain: true, hasApiKey: false, needsKey: true } as unknown as PublicSettings
  perms = { accessibility: false } as Permissions
  copied = null
  localStorage.clear()
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const onDone = vi.fn()
const show = async (step?: string) => {
  if (step) localStorage.setItem('otty.firstRun', step)
  const view = render(<Onboarding settings={settings} onDone={onDone} />)
  await act(async () => {})
  return view
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const title = () => screen.getByRole('heading', { level: 2 }).textContent

describe('moving through the first run', () => {
  it('starts with hello, remembers the step, and goes back', async () => {
    const view = await show()
    expect(title()).toBe('Hi, I’m Otty.')
    await press('Show me')
    expect(screen.getByRole('img', { name: 'Step 1 of 4' })).toBeTruthy()
    view.unmount()
    await show()
    expect(title()).toBe('Snip it, keep the words')
    await press('Back')
    expect(title()).toBe('Hi, I’m Otty.')
  })

  it('Return presses the main button, but leaves a focused control to itself', async () => {
    await show()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Show me' }), { key: 'Enter' })
    expect(title()).toBe('Hi, I’m Otty.')
    await act(async () => void fireEvent.keyDown(document.body, { key: 'a' }))
    await act(async () => void fireEvent.keyDown(document.body, { key: 'Enter' }))
    expect(title()).toBe('Snip it, keep the words')
  })

  it('a step saved by an older Otty that no longer exists starts again', async () => {
    await show('nonsense')
    expect(title()).toBe('Hi, I’m Otty.')
  })

  it('the picture can be tried or skipped', async () => {
    await show('words')
    await press('Pick up its words')
    expect(otty.pickUpText).toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toContain('press ⌘C')
    await press('Next')
    expect(title()).toBe('Connect a model')
    await press('Back')
    await press('Skip')
    expect(title()).toBe('Connect a model')
  })
})

describe('connecting a model', () => {
  it('saves and tests the pasted key, clears it, then moves on', async () => {
    await show('key')
    const test = screen.getByRole<HTMLButtonElement>('button', { name: 'Save & test' })
    expect(test.disabled).toBe(true)
    await press('Open DeepSeek’s key page')
    expect(otty.openExternal).toHaveBeenCalledWith('https://platform.deepseek.com/api_keys')
    fireEvent.change(screen.getByLabelText('Your key'), { target: { value: ' sk-abc ' } })
    await press('Save & test')
    expect(otty.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'sk-abc' }))
    expect(screen.getByRole('status').textContent).toContain('Connected.')
    expect(screen.getByLabelText<HTMLInputElement>('Your key').value).toBe('')
    expect(screen.queryByRole('button', { name: 'Later' })).toBeNull()
    await press('Next')
    expect(title()).toBe('One quick permission')
  })

  it('shows what went wrong, and typing again clears it', async () => {
    otty.testConnection.mockResolvedValueOnce({ ok: false, message: 'That key didn’t work.' })
    await show('key')
    fireEvent.change(screen.getByLabelText('Your key'), { target: { value: 'bad' } })
    await press('Save & test')
    expect(screen.getByRole('status').textContent).toBe('That key didn’t work.')
    fireEvent.change(screen.getByLabelText('Your key'), { target: { value: 'b' } })
    expect(screen.queryByRole('status')).toBeNull()
    await press('Later')
    expect(title()).toBe('One quick permission')
  })

  it('offers a key copied on the service’s page when the window comes back', async () => {
    await show('key')
    copied = 'sk-copied'
    await act(async () => void window.dispatchEvent(new Event('focus')))
    await press('Paste the key you copied')
    expect(otty.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'sk-copied' }))
    expect(screen.queryByRole('button', { name: 'Paste the key you copied' })).toBeNull()
  })

  it('warns when the Keychain can’t be reached', async () => {
    settings.keychain = false
    await show('key')
    expect(screen.getByText(/Otty can’t reach your Mac’s Keychain/)).toBeTruthy()
  })

  it('can use another service, or a model on this Mac without a key', async () => {
    await show('key')
    await press('Use another service')
    expect(screen.getByRole('radiogroup', { name: 'Service' })).toBeTruthy()
    await press('I have a model on this Mac')
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /On this Mac/ }).checked).toBe(true)
    expect(screen.queryByRole('button', { name: 'I have a model on this Mac' })).toBeNull()
  })
})

describe('the permission', () => {
  it('opens System Settings, ticks by itself once it’s on, and comes to the front', async () => {
    vi.useFakeTimers()
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    settings.hasApiKey = true
    await show('permission')
    await press('Open Accessibility settings')
    expect(otty.openPermissionSettings).toHaveBeenCalledWith('accessibility')
    expect(screen.queryByRole('checkbox')).toBeNull()
    perms = { accessibility: true } as Permissions
    await act(() => vi.advanceTimersByTimeAsync(1500))
    expect(screen.getByRole('status').textContent).toBe('Accessibility is on.')
    expect(focus).toHaveBeenCalled()
    await press('Next')
    expect(title()).toBe('Try it once')
    focus.mockRestore()
  })

  it('without a model this is the last step, and saves how Otty swims', async () => {
    await show('permission')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Let Otty swim around your screen' }))
    await press('Later')
    expect(otty.saveSettings).toHaveBeenCalledWith({ onboarded: true, petMode: 'pool' })
    expect(onDone).toHaveBeenCalledWith(expect.anything(), false)
    expect(localStorage.getItem('otty.firstRun')).toBeNull()
  })
})

describe('practising', () => {
  const select = (words: string) => vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => words } as Selection)

  it('nudges until the sentence is highlighted, asks main, and finishes once answered', async () => {
    await show('practice')
    expect(otty.setPracticing).toHaveBeenCalledWith(true)
    const selection = select('something else entirely')
    await act(async () => practiceKey())
    expect(screen.getByRole('status').textContent).toContain('Highlight the sentence first')
    expect(otty.practiceAsk).not.toHaveBeenCalled()
    // An answer from elsewhere doesn't count before the practice asks.
    await act(async () => chat({ type: 'done' }))
    expect(title()).toBe('Try it once')
    selection.mockReturnValue({ toString: () => PRACTICE.slice(0, 40) } as Selection)
    await act(async () => practiceKey())
    expect(otty.practiceAsk).toHaveBeenCalled()
    await act(async () => chat({ type: 'done' }))
    expect(title()).toBe('That’s it.')
    await press('Let’s go!')
    expect(otty.saveSettings).toHaveBeenCalledWith({ onboarded: true, petMode: 'roam' })
    expect(onDone).toHaveBeenCalledWith(expect.anything(), true)
    selection.mockRestore()
  })

  it('can be left for later, and stops practising', async () => {
    const view = await show('practice')
    await press('Later')
    expect(onDone).toHaveBeenCalledWith(expect.anything(), false)
    view.unmount()
    expect(otty.setPracticing).toHaveBeenLastCalledWith(false)
  })
})
