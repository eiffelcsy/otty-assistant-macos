import { t } from '../shared/i18n'
import { spawn } from 'child_process'
import { exec } from './exec'
import type { ActResult } from './act/types'
import type { Click } from './routines/steps'
import type { FoundTarget, OcrLine, StepApp, StepTarget } from '../shared/types'

// Show me (D-94): finding a control on screen through `tools/otty-hands`, the Swift helper that reads the app's
// Accessibility tree and menu bar. Finding only reads, and moves only which app is in front;
// pressing is one control, once, from the user's click. No electron: `core.ts`
// plugs in the helper's path (D-90).

let helper = (): string => ''

export function setHandsHelper(path: () => string): void {
  helper = path
}

/** The app's front window, handed back when nothing in it goes by the label, so its words can be read instead. */
export type HandsWindow = Pick<FoundTarget, 'x' | 'y' | 'width' | 'height' | 'pid'> & { id: number; secure?: boolean; app?: string; bundleId?: string }

export type LocateResult = { found: FoundTarget } | { found: null; why: 'no-access' | 'no-app' | 'not-found' | 'twice' | 'timeout' | 'failed'; window?: HandsWindow }

const WHY = new Set(['no-access', 'no-app', 'not-found', 'timeout'])
const point = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 100_000
const isBox = (b: Record<string, unknown> | null | undefined): b is Record<string, unknown> & Pick<FoundTarget, 'x' | 'y' | 'width' | 'height'> =>
  !!b && point(b.x) && point(b.y) && point(b.width) && point(b.height) && (b.width as number) > 0 && (b.height as number) > 0

/** The helper's answer, checked: a box with real numbers, or why there's none. */
export function readFound(stdout: string): LocateResult {
  let data: { found?: Record<string, unknown> | null; why?: unknown; window?: Record<string, unknown> }
  try {
    data = JSON.parse(stdout) as typeof data
  } catch {
    return { found: null, why: 'failed' }
  }
  const f = data.found
  if (isBox(f)) {
    return {
      found: {
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        how: f.how === 'menu' ? 'menu' : 'ax',
        ...(typeof f.name === 'string' && f.name ? { name: f.name.slice(0, 80) } : {}),
        ...(typeof f.role === 'string' ? { role: f.role } : {}),
        ...(Number.isInteger(f.pid) ? { pid: f.pid as number } : {}),
        ...(f.press === true ? { press: true } : {}),
        ...(typeof f.shortcut === 'string' && f.shortcut.length <= 12 ? { shortcut: f.shortcut } : {}),
        ...(Number.isInteger(f.level) ? { level: f.level as number } : {})
      }
    }
  }
  const w = data.window
  return {
    found: null,
    why: WHY.has(data.why as string) ? (data.why as 'not-found') : 'failed',
    ...(isBox(w) && Number.isInteger(w.id) ? { window: { id: w.id as number, x: w.x, y: w.y, width: w.width, height: w.height, ...(Number.isInteger(w.pid) ? { pid: w.pid as number } : {}), ...(w.secure === true ? { secure: true } : {}), ...(typeof w.app === 'string' && w.app ? { app: w.app.slice(0, 60) } : {}), ...(typeof w.bundle === 'string' && w.bundle ? { bundleId: w.bundle } : {}) } } : {})
  }
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? ''
const count = (s: string) => words(s).split(' ').length
const centre = (b: OcrLine['box']) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

/**
 * The target in the words read off a window, for apps that don't name their controls. A whole line that says just the
 * label wins; otherwise one that holds it with at most two more words. A sentence that mentions the label isn't a control. Of several, the
 * one closest to the target's `near` words; with nothing to tell them apart, none, because a guess would mislead.
 */
export function findWords(lines: OcrLine[], target: StepTarget, window: HandsWindow): LocateResult {
  const label = words(target.label)
  if (!label) return { found: null, why: 'not-found' }
  const whole = lines.filter((l) => words(l.text) === label)
  const hits = whole.length ? whole : lines.filter((l) => ` ${words(l.text)} `.includes(` ${label} `) && count(l.text) <= count(label) + 2)
  const near = target.near ? lines.filter((l) => words(l.text).includes(words(target.near!))) : []
  const gap = (l: OcrLine) => Math.min(...near.map((n) => Math.hypot((centre(n.box).x - centre(l.box).x) * window.width, (centre(n.box).y - centre(l.box).y) * window.height)))
  if (!hits.length) return { found: null, why: 'not-found' }
  if (hits.length > 1 && !near.length) return { found: null, why: 'twice' }
  const hit = hits.reduce((best, l) => (gap(l) < gap(best) ? l : best))
  const { x, y, w, h } = hit.box
  return { found: { x: window.x + x * window.width, y: window.y + y * window.height, width: w * window.width, height: h * window.height, how: 'words', name: hit.text.slice(0, 80), ...(window.pid ? { pid: window.pid } : {}) } }
}

/**
 * Where the target is. `app` is the card's app; `skipPid` is Otty's own, so a step asked about from Otty's window
 * finds the app behind it. `wait` waits for a menu path to move on from that level.
 */
export function locate(target: StepTarget, app: StepApp | null, skipPid: number, wait?: number): Promise<LocateResult> {
  if (process.platform !== 'darwin' || !helper()) return Promise.resolve({ found: null, why: 'failed' })
  const request = {
    label: target.label,
    ...(target.role ? { role: target.role } : {}),
    ...(target.menu ? { menu: target.menu } : {}),
    ...(target.near ? { near: target.near } : {}),
    ...(target.app ? { app: target.app } : {}),
    ...(app?.pid ? { pid: app.pid } : {}),
    skipPid,
    ...(wait !== undefined ? { wait, timeoutMs: 15_000 } : {})
  }
  return ask('locate', request, wait !== undefined ? 17_000 : 6_000).then(readFound)
}

/** The boxes `locate-many` printed, by place in the request. A line that isn't a box is skipped. */
export function readMany(stdout: string, count: number): (FoundTarget | null)[] {
  const out: (FoundTarget | null)[] = Array.from({ length: count }, () => null)
  for (const line of stdout.split('\n')) {
    let data: { i?: unknown }
    try {
      data = JSON.parse(line) as { i?: unknown }
    } catch {
      continue
    }
    if (Number.isInteger(data.i) && (data.i as number) >= 0 && (data.i as number) < count) out[data.i as number] = readFound(line).found
  }
  return out
}

/** Several controls already on screen, for Guide me's numbers. A miss is just no number. */
export function locateMany(targets: StepTarget[], app: StepApp | null, skipPid: number): Promise<(FoundTarget | null)[]> {
  const none = targets.map(() => null)
  if (process.platform !== 'darwin' || !helper() || !targets.length) return Promise.resolve(none)
  const named = targets[0].app
  const request = {
    // A menu item isn't on screen until its menu is open.
    targets: targets.map((t) => (t.menu?.length ? { label: '' } : { label: t.label, ...(t.role ? { role: t.role } : {}), ...(t.near ? { near: t.near } : {}) })),
    ...(named ? { app: named } : {}),
    ...(app?.pid ? { pid: app.pid } : {}),
    skipPid
  }
  // The helper stops itself at 300 ms; this is for one that hangs, and what it had printed still counts.
  return ask('locate-many', request, 1_500).then((out) => readMany(out, targets.length))
}

/** The window in front, or one app's (D-115). `text` only when it was read. */
export interface WindowRead {
  pid: number
  app: string
  bundleId?: string
  title: string
  windowId?: number
  text?: string
  url?: string
  /** It holds a password field, so it's never pictured. */
  secure?: boolean
}

export function readWindowOutput(stdout: string): WindowRead | null {
  let d: Record<string, unknown>
  try {
    d = JSON.parse(stdout) as Record<string, unknown>
  } catch {
    return null
  }
  if (!Number.isInteger(d.pid) || typeof d.app !== 'string' || !d.app) return null
  return {
    pid: d.pid as number,
    app: d.app.slice(0, 60),
    title: typeof d.title === 'string' ? d.title.slice(0, 300) : '',
    ...(typeof d.bundle === 'string' && d.bundle ? { bundleId: d.bundle } : {}),
    ...(Number.isInteger(d.windowId) ? { windowId: d.windowId as number } : {}),
    ...(typeof d.text === 'string' ? { text: d.text.slice(0, 60_000) } : {}),
    ...(typeof d.url === 'string' ? { url: d.url } : {}),
    ...(d.secure === true ? { secure: true } : {})
  }
}

/** `pid` is the app the user asked from; left out, or gone, it's the one in front. `peek` reads no words. */
export function readWindow(skipPid: number, pid?: number, peek = false): Promise<WindowRead | null> {
  if (process.platform !== 'darwin' || !helper()) return Promise.resolve(null)
  return ask('read', { skipPid, ...(pid ? { pid } : {}), ...(peek ? { peek } : {}) }, 6_000).then(readWindowOutput)
}

/** What the helper prints, or nothing when it failed or was called off. */
function ask(command: 'locate' | 'locate-many' | 'press' | 'watch' | 'read', request: object, timeout: number, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve) => {
    // Callback style rather than `promisify`, so the smoke harness's fake `execFile` works the same.
    exec(helper(), [command, JSON.stringify(request)], { timeout, maxBuffer: 600_000, signal }, (err, out) => resolve(err && command !== 'locate-many' ? '' : String(out ?? '')))
  })
}

/** How a guided step ended: used, moved from under the paw, gone, or the user went to another app. */
export type WatchState = 'done' | 'moved' | 'gone' | 'away' | 'timeout' | 'failed'
const STATES = new Set<unknown>(['done', 'moved', 'gone', 'away', 'timeout'])

export function readWatched(stdout: string): WatchState {
  try {
    const { state } = JSON.parse(stdout) as { state?: unknown }
    return STATES.has(state) ? (state as WatchState) : 'failed'
  } catch {
    return 'failed'
  }
}

/** Guide me (D-94): waits until the user has used the control `locate` found. Only that it happened comes back. */
export async function watch(target: StepTarget, was: FoundTarget, skipPid: number, timeoutMs: number, signal: AbortSignal): Promise<WatchState> {
  if (process.platform !== 'darwin' || !helper() || !was.pid) return 'failed'
  const { name, role, x, y, width, height } = was
  const request = {
    label: target.label,
    ...(target.role ? { role: target.role } : {}),
    ...(was.how === 'menu' ? { menu: target.menu } : {}),
    ...(target.near ? { near: target.near } : {}),
    pid: was.pid,
    skipPid,
    was: { name, role, x, y, width, height },
    timeoutMs
  }
  return readWatched(await ask('watch', request, timeoutMs + 5_000, signal))
}

/** What the step says after Press it for me. Anything but a clear yes leaves the step to the user. */
export function readPressed(stdout: string, name: string): ActResult {
  let data: { pressed?: unknown; why?: unknown } = {}
  try {
    data = JSON.parse(stdout) as typeof data
  } catch {
    // Said below.
  }
  if (data.pressed === true) return { ok: true, message: t('Otty pressed “{name}”.', { name }) }
  if (data.why === 'changed') return { ok: false, message: t('That button changed since Otty pointed at it, so Otty didn’t press it. Have a look, then try Show me again.') }
  return { ok: false, message: t('Otty couldn’t press “{name}”. This one’s yours to press.', { name }) }
}

/** Presses the control `locate` found, and only that one: the helper finds it again and compares its app, words and kind. */
export async function press(target: StepTarget, was: FoundTarget, skipPid: number): Promise<ActResult> {
  if (process.platform !== 'darwin' || !helper() || !was.press || !was.pid || !was.name) return readPressed('', target.label)
  const request = { label: target.label, ...(target.role ? { role: target.role } : {}), ...(target.near ? { near: target.near } : {}), pid: was.pid, skipPid, was: { name: was.name, role: was.role } }
  return readPressed(await ask('press', request, 10_000), was.name)
}

/** One line of `record`, checked. Only these fields are ever taken, whatever else a line holds. */
export function readRecorded(line: string): { click: Click } | { end: string } | null {
  let data: { click?: Record<string, unknown>; end?: unknown }
  try {
    data = JSON.parse(line) as typeof data
  } catch {
    return null
  }
  if (typeof data?.end === 'string') return { end: data.end }
  const c = data?.click
  if (!c || typeof c.app !== 'string' || typeof c.role !== 'string') return null
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 6) : [])
  return {
    click: {
      app: c.app,
      bundle: typeof c.bundle === 'string' ? c.bundle : '',
      role: c.role,
      at: typeof c.at === 'number' ? c.at : 0,
      ...(typeof c.name === 'string' && c.secure !== true ? { name: c.name } : {}),
      ...(c.field === true ? { field: true } : {}),
      ...(c.secure === true ? { secure: true } : {}),
      ...(list(c.menu).length ? { menu: list(c.menu) } : {}),
      ...(list(c.in).length ? { in: list(c.in) } : {})
    }
  }
}

/** A little over the helper's own ten minutes, for one that hangs. */
const RECORD_MS = 10.5 * 60_000

/**
 * Teach (D-123): says which control each click landed on until the returned function is called, which closes the
 * helper's stdin. `onEnd` hears when it stops by itself.
 */
export function record(skipPid: number, skipApps: string, onClick: (click: Click) => void, onEnd: (why: string) => void): () => void {
  if (process.platform !== 'darwin' || !helper()) {
    queueMicrotask(() => onEnd('failed'))
    return () => {}
  }
  let over = false
  let rest = ''
  const end = (why: string) => {
    if (over) return
    over = true
    onEnd(why)
  }
  // `spawn`, because its words come one click at a time.
  const child = spawn(helper(), ['record', JSON.stringify({ skipPid, skipApps })], { timeout: RECORD_MS, stdio: ['pipe', 'pipe', 'ignore'] })
  child.on('error', () => end('failed'))
  child.on('close', () => end('closed'))
  child.stdout?.on('data', (chunk) => {
    const lines = (rest + String(chunk)).split('\n')
    rest = lines.pop()!
    for (const line of lines) {
      const read = readRecorded(line)
      if (over || !read) continue
      if ('click' in read) onClick(read.click)
      else end(read.end)
    }
  })
  return () => {
    over = true
    child.stdin?.end()
  }
}
