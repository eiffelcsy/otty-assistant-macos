import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import { existsSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { logCrash } from '../core/log'
import { t } from '../shared/i18n'
import type { View } from '../shared/api'
import { viewOf } from './ipc/check'

// Crashes are written down on this Mac and the window comes back. Electron's crashReporter is deliberately not used:
// its memory dumps could hold a chat in the clear. Nothing here is ever sent anywhere by itself.

const NAMES: Record<View, string> = {
  panel: 'The chat window',
  quick: 'The quick view',
  bubble: 'The floating Otty',
  say: 'The speech box',
  viewer: 'The viewer',
  pickup: 'The pick up text window',
  point: 'The paw'
}
/** The rest are opened afresh each time, so they're only closed. */
const RELOADED: View[] = ['panel', 'quick', 'bubble', 'say']
const HANG_MS = 10_000

/** True while `key` has had at most `max` turns in the last `windowMs`, this one counted. */
export function limiter(max = 3, windowMs = 5 * 60_000, now = Date.now): (key: string) => boolean {
  const turns = new Map<string, number[]>()
  return (key) => {
    const recent = (turns.get(key) ?? []).filter((at) => now() - at < windowMs)
    const ok = recent.length < max
    turns.set(key, ok ? [...recent, now()] : recent)
    return ok
  }
}

let reload: (win: BrowserWindow) => void = () => {}
let allow = limiter()
let asking = false
let quitting = false

const nameOf = (contents: WebContents): string => NAMES[viewOf(contents)!] ?? 'A hidden window'

async function giveUp(): Promise<void> {
  if (asking) return
  asking = true
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message: t('Otty’s window keeps closing'),
    detail: t('Your chats are safe. Opening Otty again usually fixes it.'),
    buttons: [t('Reopen Otty'), t('Not now')],
    defaultId: 0,
    cancelId: 1
  })
  asking = false
  if (response !== 0) return
  app.relaunch()
  app.quit()
}

function recover(contents: WebContents): void {
  const view = viewOf(contents)
  const ok = allow(view ?? 'hidden')
  if (!ok) void giveUp()
  // Not from inside the event that says it's gone.
  setImmediate(() => {
    const win = BrowserWindow.fromWebContents(contents)
    if (!win || win.isDestroyed()) return
    if (!view || !RELOADED.includes(view)) win.destroy()
    else if (ok) reload(win)
  })
}

/** A page that threw while drawing left an empty window: the same as a crash. */
export function broke(contents: WebContents, message: string, stack: string): void {
  logCrash(nameOf(contents), 'a page that couldn’t be drawn', { message, stack })
  recover(contents)
}

const marker = () => join(app.getPath('userData'), 'running')

export function watchCrashes(options: { reload: (win: BrowserWindow) => void }): void {
  reload = options.reload
  allow = limiter()
  quitting = false
  try {
    if (existsSync(marker())) logCrash('Otty', 'didn’t quit normally last time')
    writeFileSync(marker(), '')
  } catch (err) {
    console.warn('Could not mark Otty as running', err)
  }
  app.on('render-process-gone', (_e, contents, d) => {
    if (quitting || d.reason === 'clean-exit') return
    logCrash(nameOf(contents), `${d.reason}, ${d.exitCode}`)
    recover(contents)
  })
  app.on('child-process-gone', (_e, d) => {
    // A utility process's own name is `name`; `serviceName` is Chromium's. The brain logs its own.
    const name = d.name ?? d.serviceName ?? d.type
    if (quitting || d.reason === 'clean-exit' || name === 'Otty brain') return
    logCrash(name, `${d.reason}, ${d.exitCode}`)
  })
  app.on('browser-window-created', (_e, win) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const answered = () => {
      clearTimeout(timer)
      timer = undefined
    }
    win.on('unresponsive', () => {
      if (timer || win.webContents.isDevToolsOpened()) return
      logCrash(nameOf(win.webContents), 'stopped answering')
      timer = setTimeout(() => {
        timer = undefined
        // Comes back through render-process-gone.
        if (!win.isDestroyed()) win.webContents.forcefullyCrashRenderer()
      }, HANG_MS)
    })
    win.on('responsive', answered)
    win.webContents.on('render-process-gone', answered)
  })
  // Instead of Electron's dialog with the raw error in it; Otty carries on, as it would after that.
  const uncaught = (why: string) => (err: unknown) => {
    logCrash('Otty', why, err)
    if (!app.isPackaged) process.stderr.write(`${(err as Error)?.stack ?? String(err)}\n`)
  }
  process.on('uncaughtException', uncaught('an error nothing caught'))
  process.on('unhandledRejection', uncaught('a promise nothing caught'))
}

/** Called as Otty quits, so the next start doesn't take this for a crash. */
export function quitCleanly(): void {
  quitting = true
  try {
    rmSync(marker(), { force: true })
  } catch (err) {
    console.warn('Could not clear the running mark', err)
  }
}
