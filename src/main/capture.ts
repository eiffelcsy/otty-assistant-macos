import { clipboard, ClipboardItem, desktopCapturer, nativeImage, systemPreferences, type Display, type NativeImage } from 'electron'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { existsSync, readFileSync, rmSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { AppInfo, PanelOpenPayload } from '../shared/types'
import { getStored } from '../core/settings'
import { cleanUrl } from '../core/web'

const run = promisify(execFile)
const isMac = process.platform === 'darwin'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const MAX_TEXT = 12_000
const MAX_IMAGE_SIDE = 1600
/** A whole screen needs more pixels than a snip, so its text stays readable. */
const MAX_SCREEN_SIDE = 2048
/** Long enough for the screen to redraw without Otty's windows. */
const CLEAR_MS = 80

/** A size that fits inside `max` on its long side, never larger than it started. */
export function fitTo(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** Downscales a picture to at most 1600px on its long side and encodes it as a JPEG data URL (FR-4.2). */
export function encodeImage(img: NativeImage, maxSide = MAX_IMAGE_SIDE): { dataUrl: string; width: number; height: number } {
  const { width, height } = img.getSize()
  const scale = Math.min(1, maxSide / Math.max(width, height))
  if (scale < 1) {
    img = img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' })
  }
  const size = img.getSize()
  return { dataUrl: `data:image/jpeg;base64,${img.toJPEG(85).toString('base64')}`, width: size.width, height: size.height }
}

/** Eagerly copies every format on the clipboard so it survives being overwritten. */
export async function snapshotClipboard(): Promise<ClipboardItem[]> {
  const items = await clipboard.read().catch(() => [])
  const copies: ClipboardItem[] = []
  for (const item of items) {
    const record: Record<string, Blob> = {}
    for (const type of item.types) {
      try {
        const data = await item.getType(type)
        if (data instanceof Blob) record[type] = data
      } catch {
        /* format vanished or unreadable; skip it */
      }
    }
    if (Object.keys(record).length) copies.push(new ClipboardItem(record))
  }
  return copies
}

export async function restoreClipboard(items: ClipboardItem[]): Promise<void> {
  clipboard.clear()
  if (items.length) await clipboard.write(items).catch(() => {})
}

/**
 * Reads the user's current selection in the frontmost app by simulating ⌘C,
 * then puts their clipboard back exactly as it was.
 * `delayMs` lets the user release hotkey modifiers first (⌥ held + ⌘C = ⌘⌥C).
 */
export async function captureSelection(delayMs = 0): Promise<PanelOpenPayload> {
  if (!isMac) {
    // Dev convenience on other platforms: use whatever is on the clipboard.
    const text = (await clipboard.readText()).trim()
    return { context: text ? { kind: 'text', text: text.slice(0, MAX_TEXT) } : null }
  }

  if (!systemPreferences.isTrustedAccessibilityClient(false)) {
    return { context: null, notice: 'needs-accessibility' }
  }

  if (delayMs) await sleep(delayMs)

  const before = await snapshotClipboard()
  const sentinel = `__otty_${Date.now()}_${Math.random()}`
  await clipboard.writeText(sentinel)

  try {
    await run('osascript', ['-e', 'tell application "System Events" to keystroke "c" using {command down}'])
  } catch {
    await restoreClipboard(before)
    return { context: null, notice: 'needs-accessibility' }
  }

  let text = ''
  // Slow apps need this long; a missed selection would draw the box instead (D-114).
  for (let i = 0; i < 12; i++) {
    await sleep(35)
    const now = await clipboard.readText()
    if (now !== sentinel) {
      text = now
      break
    }
  }
  await restoreClipboard(before)

  text = text.trim()
  return { context: text ? { kind: 'text', text: text.slice(0, MAX_TEXT) } : null }
}

interface FadingWindow {
  setOpacity(opacity: number): void
  isDestroyed(): boolean
}

/**
 * Runs `work` with these windows invisible, so they stay out of a capture. Content protection would avoid the blink,
 * but newer macOS capture APIs may ignore it, while an invisible window can't appear on any version.
 */
export async function withWindowsHidden<T>(windows: FadingWindow[], work: () => Promise<T>): Promise<T> {
  for (const w of windows) w.setOpacity(0)
  if (windows.length) await sleep(CLEAR_MS)
  try {
    return await work()
  } finally {
    for (const w of windows) if (!w.isDestroyed()) w.setOpacity(1)
  }
}

/** The whole of one display. Without Screen Recording, asking for sources fails outright rather than giving a blank. */
export async function captureWholeScreen(display: Display): Promise<PanelOpenPayload> {
  if (!isMac) return { context: null, notice: 'snip-mac-only' }
  const thumbnailSize = fitTo(display.size.width * display.scaleFactor, display.size.height * display.scaleFactor, MAX_SCREEN_SIDE)
  try {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize })
    const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
    if (!source || source.thumbnail.isEmpty()) return { context: null, notice: 'needs-screen' }
    const notice = screenAllowed() ? undefined : 'needs-screen'
    return { context: { kind: 'image', wholeScreen: true, ...encodeImage(source.thumbnail, MAX_SCREEN_SIDE) }, notice }
  } catch {
    return { context: null, notice: 'needs-screen' }
  }
}

export const screenAllowed = (): boolean => systemPreferences.getMediaAccessStatus('screen') === 'granted'

/** Native crosshair snip (`screencapture -i`). Resolves with null context if the user presses Esc. */
export async function captureScreenshot(signal?: AbortSignal): Promise<PanelOpenPayload> {
  if (!isMac) return { context: null, notice: 'snip-mac-only' }
  // Asked here, at the first snip, rather than in onboarding (FIRST_RUN): a crosshair without it would only see the wallpaper.
  if (!screenAllowed()) return { context: null, notice: 'ask-screen' }

  const path = join(tmpdir(), `otty-snip-${Date.now()}.png`)
  try {
    // Aborting ends the crosshair, for a second ⌥Space.
    await run('screencapture', ['-i', '-x', '-t', 'png', path], { signal })
  } catch {
    // Non-zero exit = cancelled.
  }
  if (!existsSync(path)) return { context: null }

  try {
    const img = nativeImage.createFromPath(path)
    if (img.isEmpty()) return { context: null }
    return { context: { kind: 'image', ...encodeImage(img) } }
  } finally {
    try {
      unlinkSync(path)
    } catch {
      /* already gone */
    }
  }
}

/** One window's picture, for reading its words on this Mac (Show me). Null without Screen Recording. */
export async function captureWindow(id: number): Promise<Buffer | null> {
  if (!isMac || !screenAllowed()) return null
  const path = join(tmpdir(), `otty-window-${Date.now()}.png`)
  try {
    await run('screencapture', ['-x', '-o', '-t', 'png', '-l', String(id), path])
    return readFileSync(path)
  } catch {
    return null
  } finally {
    rmSync(path, { force: true })
  }
}

// The files selected in Finder, when Finder is in front. Nothing from outside goes into the script.
const FINDER_SCRIPT = [
  'tell application "System Events" to set b to bundle identifier of first application process whose frontmost is true',
  'if b is not "com.apple.finder" then return ""',
  'tell application "Finder" to set chosen to selection as alias list',
  'set out to ""',
  'repeat with i from 1 to count of chosen',
  'if i > 5 then exit repeat',
  'set out to out & POSIX path of (item i of chosen) & linefeed',
  'end repeat',
  'return out'
]

/** At most five. Empty when Finder isn't in front, nothing is selected, or Automation isn't allowed. */
export async function finderSelection(): Promise<string[]> {
  if (!isMac) return []
  try {
    const { stdout } = await run('osascript', FINDER_SCRIPT.flatMap((l) => ['-e', l]), { timeout: 1_500 })
    // A folder's path ends in a slash: Otty reads files.
    return String(stdout).split('\n').filter((p) => p.startsWith('/') && !p.endsWith('/')).slice(0, 5)
  } catch {
    return []
  }
}

// Browsers whose current page address can be read over AppleScript. Firefox has no such dictionary.
const BROWSERS: Record<string, string> = {
  'com.apple.Safari': 'URL of front document',
  'com.google.Chrome': 'URL of active tab of front window',
  'com.brave.Browser': 'URL of active tab of front window',
  'com.microsoft.edgemac': 'URL of active tab of front window',
  'com.vivaldi.Vivaldi': 'URL of active tab of front window',
  'com.operasoftware.Opera': 'URL of active tab of front window',
  'company.thebrowser.Browser': 'URL of active tab of front window'
}

const FRONTMOST_SCRIPT = [
  'tell application "System Events"',
  'set p to first application process whose frontmost is true',
  'set b to ""',
  'try',
  'set b to bundle identifier of p',
  'end try',
  'set t to ""',
  'try',
  'set t to name of front window of p',
  'end try',
  'set v to ""',
  'try',
  'set v to short version of application file of p',
  'end try',
  'return (unix id of p as text) & linefeed & name of p & linefeed & b & linefeed & t & linefeed & v',
  'end tell'
]

async function browserUrl(bundle: string): Promise<ReturnType<typeof cleanUrl>> {
  const expr = BROWSERS[bundle]
  if (!expr) return undefined
  try {
    // The bundle id comes from the fixed list above, never from the system.
    const { stdout } = await run('osascript', ['-e', `tell application id "${bundle}" to return ${expr}`], { timeout: 600 })
    return cleanUrl(stdout.trim())
  } catch {
    return undefined // Automation not allowed yet, no window open, or too slow
  }
}

/**
 * The app the user is working in (name, window title and, for browsers, the page address),
 * so Otty can tailor its help. Null when it's Otty itself, when sharing is off, or off macOS.
 */
export async function frontmostApp(): Promise<AppInfo | null> {
  if (!isMac || !getStored().shareAppContext) return null
  try {
    const { stdout } = await run('osascript', FRONTMOST_SCRIPT.flatMap((l) => ['-e', l]), { timeout: 800 })
    const [pid, name, bundle, title, version] = stdout.replace(/\n$/, '').split('\n')
    if (!name || Number(pid) === process.pid) return null
    const info: AppInfo = { name, pid: Number(pid), ...(bundle ? { bundleId: bundle } : {}) }
    if (title && title !== name) info.title = title.slice(0, 200)
    if (/^\d+(\.\d+){0,3}$/.test(version ?? '')) info.version = version
    const page = await browserUrl(bundle)
    if (page) {
      info.url = page.url
      if (page.trimmed) info.trimmed = true
    }
    return info
  } catch {
    return null
  }
}
