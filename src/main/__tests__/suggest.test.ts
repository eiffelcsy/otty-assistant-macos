import { beforeEach, describe, expect, it, vi } from 'vitest'

// D-80: suggestHotkey tries a fixed list with globalShortcut, skipping Otty's other two shortcuts.
const shortcut = vi.hoisted(() => ({ taken: new Set<string>(), register: vi.fn(), unregister: vi.fn() }))
const stored = vi.hoisted(() => ({ askHotkey: 'Alt+Space', snapHotkey: 'Alt+Shift+Space', screenHotkey: 'Command+Alt+Shift+Space' }))
const windows = vi.hoisted(() => {
  const win = (id: number) => ({ isDestroyed: () => false, webContents: { id, reload: vi.fn() } })
  return { panel: win(1), bubble: win(2), replay: vi.fn() }
})

vi.mock('electron', () => ({
  app: {},
  globalShortcut: { register: shortcut.register, unregister: shortcut.unregister, unregisterAll: vi.fn() },
  Menu: {},
  Tray: class {}
}))
vi.mock('../../core/settings', () => ({ getStored: () => stored, update: vi.fn(), setTakenHotkeys: vi.fn() }))
vi.mock('../captureRoute', () => ({}))
vi.mock('../brain', () => ({ brain: { replay: windows.replay } }))
vi.mock('../shell', () => ({ onWatching: vi.fn(), watchingCount: () => null }))
vi.mock('../scheduler', () => ({ scheduler: { register: vi.fn(), poke: vi.fn() } }))
vi.mock('../notify', () => ({ answerPool: vi.fn(), askedNow: () => null, askFromPool: vi.fn(), onAsking: vi.fn(), dropQuestion: vi.fn(), setQuiet: vi.fn(), tellLogbook: vi.fn(), tellSettings: vi.fn() }))
vi.mock('../trayIcon', () => ({ trayIcon: vi.fn() }))
vi.mock('../roomy', () => ({ setAppMenu: vi.fn() }))
vi.mock('../windows', () => ({ expandPanel: vi.fn(), getBubble: () => windows.bubble, getPanel: () => windows.panel, getQuick: () => null, openSettings: vi.fn(), shrinkPanel: vi.fn(), syncBubble: vi.fn() }))

import { chatReady, refreshOtty, suggestHotkey } from '../controls'

beforeEach(() => {
  shortcut.taken = new Set()
  shortcut.register.mockReset().mockImplementation((accel: string) => !shortcut.taken.has(accel))
  shortcut.unregister.mockReset()
  Object.assign(stored, { askHotkey: 'Alt+Space', snapHotkey: 'Alt+Shift+Space', screenHotkey: 'Command+Alt+Shift+Space' })
})

describe('suggestHotkey (D-80)', () => {
  it('returns the first candidate that registers, and undoes its test registration', () => {
    shortcut.taken = new Set(['Alt+Space', 'Control+Alt+Space'])
    expect(suggestHotkey('askHotkey')).toBe('Alt+Shift+A')
    expect(shortcut.unregister).toHaveBeenCalledWith('Alt+Shift+A')
    expect(shortcut.unregister).toHaveBeenCalledTimes(1)
  })

  it('skips the other two Otty shortcuts even when they are free', () => {
    stored.snapHotkey = 'Alt+Shift+A'
    shortcut.taken = new Set(['Alt+Space', 'Control+Alt+Space'])
    expect(suggestHotkey('askHotkey')).toBe('Control+Shift+Space')
    expect(shortcut.register).not.toHaveBeenCalledWith('Alt+Shift+A', expect.any(Function))
  })

  it('treats a candidate that throws as taken', () => {
    shortcut.register.mockImplementation((accel: string) => {
      if (accel === 'Alt+Space') throw new Error('invalid')
      return true
    })
    expect(suggestHotkey('askHotkey')).toBe('Control+Alt+Space')
  })

  it('returns null when none registers', () => {
    shortcut.register.mockReturnValue(false)
    expect(suggestHotkey('snapHotkey')).toBeNull()
    expect(shortcut.unregister).not.toHaveBeenCalled()
  })
})

describe('Refresh Otty (D-89)', () => {
  it('sends the chat back once the reloaded window says it’s listening, and not to one that wasn’t reloaded', () => {
    chatReady(1)
    expect(windows.replay).not.toHaveBeenCalled()
    refreshOtty()
    expect(windows.panel.webContents.reload).toHaveBeenCalled()
    expect(windows.bubble.webContents.reload).toHaveBeenCalled()
    expect(windows.replay).not.toHaveBeenCalled()
    chatReady(1)
    chatReady(1)
    expect(windows.replay).toHaveBeenCalledTimes(1)
  })
})
