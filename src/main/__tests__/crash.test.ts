import { existsSync, mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  app: new Map<string, (...a: unknown[]) => void>(),
  dir: '',
  logged: [] as string[],
  box: vi.fn(),
  windows: new Map<unknown, unknown>()
}))

vi.mock('electron', () => ({
  app: { on: (e: string, cb: (...a: unknown[]) => void) => fake.app.set(e, cb), getPath: () => fake.dir, relaunch: vi.fn(), quit: vi.fn() },
  BrowserWindow: { fromWebContents: (c: unknown) => fake.windows.get(c) ?? null },
  dialog: { showMessageBox: fake.box }
}))
vi.mock('../../core/log', () => ({ logCrash: (where: string, why: string) => fake.logged.push(`${where} · ${why}`) }))
vi.mock('../ipc/check', () => ({ viewOf: (c: { view?: string }) => c.view }))

import { broke, limiter, quitCleanly, watchCrashes } from '../crash'

const reload = vi.fn()
function window(view: string) {
  const on = new Map<string, () => void>()
  const webContents = { view, on: vi.fn(), isDevToolsOpened: () => false, forcefullyCrashRenderer: vi.fn() }
  const win = { webContents, on: (e: string, cb: () => void) => on.set(e, cb), destroy: vi.fn(), isDestroyed: () => false, fire: (e: string) => on.get(e)!() }
  fake.windows.set(webContents, win)
  return win
}
const gone = (win: ReturnType<typeof window>, reason = 'crashed') => {
  fake.app.get('render-process-gone')!({}, win.webContents, { reason, exitCode: 5 })
  vi.advanceTimersByTime(1)
}
const listeners = () => ['uncaughtException', 'unhandledRejection'].map((e) => [e, process.listeners(e as 'exit')] as const)
let before: ReturnType<typeof listeners>

beforeEach(() => {
  vi.useFakeTimers()
  fake.dir = mkdtempSync(join(tmpdir(), 'otty-crash-'))
  fake.logged = []
  fake.box.mockReset().mockReturnValue(new Promise(() => {}))
  reload.mockReset()
  before = listeners()
  watchCrashes({ reload })
})
afterEach(() => {
  vi.useRealTimers()
  for (const [event, was] of before) for (const l of process.listeners(event as 'exit')) if (!was.includes(l)) process.off(event, l)
})

describe('crashes', () => {
  it('reloads a lasting window, closes one that is opened afresh, and ignores a clean exit', () => {
    const panel = window('panel')
    const viewer = window('viewer')
    gone(panel, 'clean-exit')
    expect(fake.logged).toEqual([])
    gone(panel)
    gone(viewer)
    expect(reload.mock.calls).toEqual([[panel]])
    expect(viewer.destroy).toHaveBeenCalledOnce()
    expect(fake.logged).toEqual(['The chat window · crashed, 5', 'The viewer · crashed, 5'])
  })

  it('stops after three in five minutes and asks once', () => {
    const panel = window('panel')
    for (let i = 0; i < 5; i++) gone(panel)
    broke(panel.webContents as never, 'm', 's')
    expect(reload).toHaveBeenCalledTimes(3)
    expect(fake.box).toHaveBeenCalledOnce()
  })

  it('counts again once five minutes have passed', () => {
    let now = 0
    const allow = limiter(3, 1000, () => now)
    expect([allow('a'), allow('a'), allow('a'), allow('a'), allow('b')]).toEqual([true, true, true, false, true])
    now = 1000
    expect(allow('a')).toBe(true)
  })

  it('crashes a page that stays hung, not one that answers again', () => {
    const win = window('panel')
    fake.app.get('browser-window-created')!({}, win)
    win.fire('unresponsive')
    vi.advanceTimersByTime(5_000)
    win.fire('responsive')
    vi.advanceTimersByTime(10_000)
    expect(win.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled()
    win.fire('unresponsive')
    vi.advanceTimersByTime(10_000)
    expect(win.webContents.forcefullyCrashRenderer).toHaveBeenCalledOnce()
  })

  it('knows when the last run didn’t quit', () => {
    expect(fake.logged).toEqual([])
    quitCleanly()
    expect(existsSync(join(fake.dir, 'running'))).toBe(false)
    writeFileSync(join(fake.dir, 'running'), '')
    watchCrashes({ reload })
    expect(fake.logged).toEqual(['Otty · didn’t quit normally last time'])
  })
})
