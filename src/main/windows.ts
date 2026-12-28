import { app, BrowserWindow, globalShortcut, nativeImage, screen, shell, systemPreferences } from 'electron'
import type { FoundTarget, OcrLine, PanelOpenPayload, PickupPicture, PointPage, QuickState, SayItem, SayPage } from '../shared/types'
import { setView, type View } from './ipc/check'
import { join } from 'path'
import { getViewer } from './draw'
import { readText } from './ocr'
import { getPublic, getStored, saveBubblePosition } from '../core/settings'
import { closeRoomy, expand, floatingSize, FLOATING, remember, sendState, shrink, whenWindowState, windowState, SPACES, prepareStandIn, LIGHTS } from './roomy'
import { DEFAULT_PET_STATE, type PetStateSnapshot } from '../shared/ottyPet'
import { currentOttyMood } from './mood'
import type { PetSensor } from './pet/sensor'

/** The pool (Spec 13): a 112 × 68 water in a 128 × 96 window, with room above for Otty’s head, the window's size for every place the bubble is measured. */
const POOL = { width: 128, height: 96 }
const QUICK_W = 420
const QUICK_MAX_H = 560
const GAP = 14

let bubble: BrowserWindow | null = null
let panel: BrowserWindow | null = null
let quick: BrowserWindow | null = null

export interface BubblePetHooks {
  onVisibility(visible: boolean): void
  onDragState(dragging: boolean): void
  onHomeMoved(pos: { x: number; y: number }): void
  onRoamMoved(pos: { x: number; y: number }): void
  getPetState(): PetStateSnapshot
}

let petHooks: BubblePetHooks | null = null
export function setBubblePetHooks(hooks: BubblePetHooks | null): void {
  petHooks = hooks
}

/** Resolves the docked pool's top-left position on screen. */
export function defaultPoolPosition(): { x: number; y: number } {
  const wa = screen.getPrimaryDisplay().workArea
  const saved = getStored().bubblePosition
  return saved && onSomeDisplay(saved) ? saved : { x: wa.x + wa.width - POOL.width - 24, y: wa.y + wa.height - POOL.height - 24 }
}

export function load(win: BrowserWindow, view: View): void {
  // So main can tell which view sent a message, and refuse one a view has no business sending (D-44).
  setView(win.webContents, view)
  sizeText(win, view)
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  // The app's language comes with the address, so the first frame is already in it (ROADMAP 5.5).
  const query = { view, ...(getPublic().uiShown === 'zh-Hant' ? { ui: 'zh' } : {}) }
  if (devUrl) win.loadURL(`${devUrl}?${new URLSearchParams(query)}`)
  else win.loadFile(join(__dirname, '../renderer/index.html'), { query })
}

/** How large Otty's words are. The otter and the paw keep their size, because theirs is measured on the screen. */
const textSize = (): number => getStored().textSize
const READ: View[] = ['panel', 'quick', 'viewer', 'say']

/** A window whose words follow the text size. Chromium keeps a zoom per address, and each view has its own. */
function sizeText(win: BrowserWindow, view: View): void {
  if (READ.includes(view)) win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(textSize()))
}

/** The text size changed: the open windows follow, and the two with a fixed width are placed again when next shown. */
export function applyTextSize(): void {
  for (const win of [panel, quick, say, getViewer()]) if (win && !win.isDestroyed()) win.webContents.setZoomFactor(textSize())
}

let screenOff = false
const sleepers = new Set<() => void>()

/** The screen locked or the Mac slept: every window stops animating, shown or not (NFR-3). */
export function setScreenOff(off: boolean): void {
  screenOff = off
  for (const tell of sleepers) tell()
}

/** Tells a window when nobody can see it, so it can stop animating for nobody. */
function sleepWhenHidden(win: BrowserWindow): void {
  const tell = () => win.webContents.send('window:visible', win.isVisible() && !screenOff)
  sleepers.add(tell)
  win.on('closed', () => sleepers.delete(tell))
  win.on('show', tell)
  win.on('hide', tell)
  win.webContents.on('did-finish-load', tell)
}

function secure(win: BrowserWindow): void {
  // No page needs the camera, the microphone, your place or the clipboard: main does those. Electron says yes unless told not to.
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, done) => done(false))
  win.webContents.session.setPermissionCheckHandler(() => false)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
}

export const webPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}

export function createBubble(sensor?: PetSensor): BrowserWindow {
  const pos = defaultPoolPosition()

  bubble = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: POOL.width,
    height: POOL.height,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    focusable: process.platform !== 'darwin', // non-activating on macOS keeps the user's selection
    show: false,
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
    webPreferences
  })
  bubble.setAlwaysOnTop(true, 'floating')
  bubble.setVisibleOnAllWorkspaces(true, SPACES)
  secure(bubble)
  sleepWhenHidden(bubble)
  load(bubble, 'bubble')
  bubble.webContents.on('did-finish-load', () => {
    bubble?.webContents.send('otty:mood', currentOttyMood())
    bubble?.webContents.send('pet:state', petHooks?.getPetState() ?? DEFAULT_PET_STATE)
  })
  bubble.on('show', () => petHooks?.onVisibility(true))
  bubble.on('hide', () => petHooks?.onVisibility(false))
  bubble.on('move', sayFollows)
  bubble.once('ready-to-show', () => syncBubble())
  followPointer(bubble, sensor)
  bubble.on('closed', () => {
    petHooks?.onVisibility(false)
    bubble = null
  })
  return bubble
}

/** The user has the pool on: it's showing, or only stepped aside for the roomy window, and will be back. */
export const poolOn = (): boolean => Boolean(bubble) && getStored().showBubble

/** Shows or hides the pool. It steps aside while the roomy window is in front, where Otty is already on show. */
export function syncBubble(focused = Boolean(panel?.isFocused())): void {
  if (!bubble || bubble.isDestroyed()) return
  // Eyes are on the Otty in the panel, so the pool's may rest at fewer frames (NFR-3).
  bubble.webContents.send('window:beside', focused && Boolean(panel?.isVisible()))
  const show = poolOn() && !(focused && windowState() === 'roomy' && panel?.isVisible())
  if (show === bubble.isVisible()) return
  if (show) bubble.showInactive()
  else bubble.hide()
  // The speech box goes and comes back with the pool, with whatever it was asking.
  panelSeen.forEach((fn) => fn())
}
whenWindowState(() => syncBubble())

/**
 * Otty looks at the pointer anywhere on the screen (D-95), but a page only hears it inside its own window, so while
 * the pool shows main subscribes to the native pointer sensor (or falls back to cursor polling) and sends page coords.
 */
function followPointer(win: BrowserWindow, sensor?: PetSensor): void {
  let unsub: (() => void) | null = null
  let timer: NodeJS.Timeout | null = null
  let last = ''
  const sendLook = (p: { x: number; y: number }): void => {
    const nowMood = currentOttyMood()
    if (screenOff || nowMood.paused || nowMood.asleep || win.isDestroyed()) return
    const b = win.getContentBounds()
    const at = { x: Math.round(p.x - b.x), y: Math.round(p.y - b.y) }
    const key = `${at.x},${at.y}`
    if (key === last) return
    last = key
    win.webContents.send('bubble:look', at)
  }
  const stop = (): void => {
    if (unsub) {
      unsub()
      unsub = null
    }
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }
  // 20 a second is plenty: the rig eases toward each point, so the gaze moves smoothly between them.
  // Nobody to look at while the pool is hidden or the screen is off.
  const follow = (): void => {
    if (win.isDestroyed() || !win.isVisible() || screenOff) return stop()
    if (sensor) unsub ??= sensor.onPointer((ev) => sendLook(ev))
    else timer ??= setInterval(() => sendLook(screen.getCursorScreenPoint()), 50)
  }
  sleepers.add(follow)
  win.on('show', follow)
  win.on('hide', stop)
  win.on('closed', () => {
    sleepers.delete(follow)
    stop()
  })
}

export function createPanel(): BrowserWindow {
  const size = floatingSize()
  panel = new BrowserWindow({
    width: size.width,
    height: size.height,
    minWidth: FLOATING.minWidth,
    minHeight: FLOATING.minHeight,
    // D-65: a hidden title bar, not a frameless window, so the same window can show traffic lights when it's roomy.
    // While it floats they're hidden, and the page draws its own corners on a transparent window, as before.
    titleBarStyle: 'hidden',
    trafficLightPosition: LIGHTS,
    transparent: true,
    resizable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    maximizable: false,
    show: false,
    webPreferences
  })
  panel.setAlwaysOnTop(true, 'floating')
  panel.setVisibleOnAllWorkspaces(true, SPACES)
  panel.setWindowButtonVisibility(false)
  secure(panel)
  load(panel, 'panel')
  sleepWhenHidden(panel)
  const win = panel
  // macOS lays the lights out again on its own when the window leaves full screen, at its default spot (Spec 09).
  win.on('leave-full-screen', () => win.setWindowButtonPosition(LIGHTS))
  let quitting = false
  app.once('before-quit', () => (quitting = true))
  // The roomy window's close button and ⌘W put it away, back to floating for next time; quitting still quits.
  win.on('close', (e) => {
    if (quitting || windowState() !== 'roomy') return
    e.preventDefault()
    closeRoomy(win)
  })
  win.on('moved', () => remember(win))
  win.on('resized', () => remember(win))
  win.webContents.on('did-finish-load', () => {
    sendState(win)
    win.webContents.send('otty:mood', currentOttyMood())
  })
  win.on('closed', () => (panel = null))
  win.on('focus', () => syncBubble(true))
  win.on('blur', () => syncBubble(false))
  win.on('show', () => {
    syncBubble()
    win.webContents.send('otty:mood', currentOttyMood())
    panelSeen.forEach((fn) => fn())
  })
  win.on('hide', () => {
    syncBubble(false)
    panelSeen.forEach((fn) => fn())
  })
  // The move's stand-in picture (Spec 06) is made once the panel has been seen, so the first Expand has it ready.
  win.once('show', () => void prepareStandIn().catch(() => {}))
  return win
}

const panelSeen = new Set<() => void>()
/** Called whenever the panel shows or hides, so the speech box can step aside for a chat now on screen (D-87). */
export const whenPanelShownOrHidden = (fn: () => void): void => void panelSeen.add(fn)

/** Floating → roomy (Expand, ⇧⌘E, or opening Otty from Applications). */
export function expandPanel(): void {
  if (panel) void expand(panel)
}

/** Roomy → floating, beside the bubble (or the cursor) as the floating window always opens. */
export function shrinkPanel(): void {
  if (panel) void shrink(panel, floatingSpot)
}

/** Where the floating window goes for a size: beside the bubble if it's showing, otherwise by the cursor. */
function floatingSpot({ width: w, height: h }: { width: number; height: number }): { x: number; y: number } {
  if (bubble?.isVisible()) {
    const bb = bubble.getContentBounds()
    const wa = screen.getDisplayNearestPoint({ x: bb.x, y: bb.y }).workArea
    let x = bb.x - w - GAP
    if (x < wa.x) x = bb.x + bb.width + GAP
    const y = Math.max(wa.y + GAP, Math.min(bb.y + bb.height - h, wa.y + wa.height - h - GAP))
    return { x: Math.round(Math.max(wa.x + GAP, Math.min(x, wa.x + wa.width - w - GAP))), y: Math.round(y) }
  }
  const c = screen.getCursorScreenPoint()
  const wa = screen.getDisplayNearestPoint(c).workArea
  return { x: Math.round(Math.max(wa.x + GAP, Math.min(c.x + GAP, wa.x + wa.width - w - GAP))), y: Math.round(Math.max(wa.y + GAP, Math.min(c.y + GAP, wa.y + wa.height - h - GAP))) }
}

/** Never two windows for one thing: while the roomy window is open, whatever would open the floating one brings it forward. */
function roomyForward(): boolean {
  if (!panel || windowState() !== 'roomy') return false
  panel.show()
  panel.focus()
  return true
}

export function createQuick(): BrowserWindow {
  quick = new BrowserWindow({
    width: QUICK_W,
    height: 140,
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false, // the card draws its own soft shadow
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    show: false,
    webPreferences
  })
  quick.setAlwaysOnTop(true, 'floating')
  quick.setVisibleOnAllWorkspaces(true, SPACES)
  secure(quick)
  load(quick, 'quick')
  // A popover: clicking anywhere else puts it away (the chat keeps going in the panel),
  // unless it's pinned to collect more captures, or the blur was a switch to another desktop.
  quick.on('blur', () => {
    if (quickState.pinned || quickState.working) return
    quickBlurAt = Date.now()
    if (blurTimer) clearTimeout(blurTimer)
    blurTimer = setTimeout(() => {
      blurTimer = null
      if (quick && !quick.isFocused()) quick.hide()
    }, BLUR_HIDE_DELAY)
  })
  quick.on('focus', () => {
    if (blurTimer) clearTimeout(blurTimer)
    blurTimer = null
  })
  if (process.platform === 'darwin') {
    systemPreferences.subscribeWorkspaceNotification('NSWorkspaceActiveSpaceDidChangeNotification', followToSpace)
  }
  sleepWhenHidden(quick)
  quick.on('closed', () => (quick = null))
  return quick
}

// --- Pick up text: a picture with its words selectable. It floats until closed, so the user can paste elsewhere and come back.

// D-87, Spec 14 Part 4: the pool's speech box. A small window over the pool, shown without taking the focus from the
// app in front, so a question can wait there while the user works. Main chooses what it asks (`say.ts`, `notify.ts`).
const SAY_W = 300
const SAY_MAX_H = 280
/** Between the box and the pool. */
const SAY_GAP = 6
/** From the screen's edge. */
const SAY_EDGE = 8

let say: BrowserWindow | null = null
let sayItems: SayItem[] = []
/** A question with a few answers to pick from (D-96). It waits behind a look-up's question, and goes before a line. */
let sayChoice: SayPage['ask'] | null = null
/** A short line Otty is saying (D-91), until `LINE_MS` has passed. A question, when there is one, goes first. */
let sayLine: string | null = null
let lineTimer: ReturnType<typeof setTimeout> | null = null
/** How long a line stays: long enough to read a few words, as `.say__box--line`'s fade in styles.css. */
const LINE_MS = 3200
let sayHeight = 160
/** Where the tail was last drawn, so moving the box alone doesn't redraw it. */
let sayTail = ''
const tailOf = (p: SayPage): string => `${p.tailX} ${p.below}`

/** Above the pool with the tail's tip over Otty's head (the pool's x + 52%), or below it when there's no room. */
function placeSay(): SayPage | null {
  if (!say || !bubble) return null
  const b = bubble.getBounds()
  const wa = screen.getDisplayMatching(b).workArea
  const tip = b.x + Math.round(b.width * 0.52)
  const w = Math.round(SAY_W * textSize())
  const x = Math.max(wa.x + SAY_EDGE, Math.min(tip - w / 2, wa.x + wa.width - w - SAY_EDGE))
  const below = b.y - SAY_GAP - sayHeight < wa.y + SAY_EDGE
  const y = below ? Math.min(b.y + b.height + SAY_GAP, wa.y + wa.height - sayHeight - SAY_EDGE) : b.y - SAY_GAP - sayHeight
  say.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: sayHeight })
  return { items: sayItems, ...(sayItems.length ? {} : sayChoice ? { ask: sayChoice } : sayLine ? { line: sayLine } : {}), tailX: (tip - Math.round(x)) / textSize(), below }
}

/** Shows the box with these questions, oldest first, or hides it when there are none. Never takes the focus. */
export function showSay(items: SayItem[]): void {
  sayItems = items
  if ((!items.length && !sayChoice && !sayLine) || !bubble?.isVisible()) return hideSay()
  if (!say) {
    say = new BrowserWindow({
      width: SAY_W,
      height: sayHeight,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      hasShadow: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      fullscreenable: false,
      show: false,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      webPreferences
    })
    const win = say
    win.setAlwaysOnTop(true, 'floating')
    win.setVisibleOnAllWorkspaces(true, SPACES)
    secure(win)
    sleepWhenHidden(win)
    load(win, 'say')
    win.webContents.on('did-finish-load', () => sendSay())
    win.once('ready-to-show', () => (sayItems.length || sayChoice || sayLine) && win.showInactive())
    win.on('closed', () => say === win && (say = null))
    return
  }
  sendSay()
  if (!say.isVisible()) say.showInactive()
}

function sendSay(): void {
  const page = placeSay()
  if (!page) return
  sayTail = tailOf(page)
  say?.webContents.send('say:show', page)
}

/** Otty swims about (D-95), and his words go with him. The page only hears when its tail has to move. */
function sayFollows(): void {
  if (!say?.isVisible()) return
  const page = placeSay()
  if (page && tailOf(page) !== sayTail) sendSay()
}

export function hideSay(): void {
  sayItems = []
  say?.hide()
}

/** Asks with a few answers to pick from (D-96), or takes the question away. */
export function sayAsk(ask: SayPage['ask'] | null): void {
  sayChoice = ask
  showSay(sayItems)
}

/** Otty says a short line from the pool, without the focus, and it goes by itself. Never over a question. */
export function sayLineNow(text: string): void {
  if (sayItems.length || sayChoice) return
  sayLine = text
  if (lineTimer) clearTimeout(lineTimer)
  lineTimer = setTimeout(() => {
    sayLine = null
    lineTimer = null
    if (!sayItems.length && !sayChoice) say?.hide()
  }, LINE_MS)
  showSay(sayItems)
}

/** The box says how tall its words are, so the window fits them. */
export function resizeSay(height: number): void {
  sayHeight = Math.ceil(Math.max(80, Math.min(SAY_MAX_H, height)) * textSize())
  placeSay()
}

// Show me (D-94): one clear window over the display the target is on, that clicks pass through and that never takes
// the focus, so the user presses the real control under the paw. Made the first time, then hidden and asleep.

let pointer: BrowserWindow | null = null
let pointTimer: ReturnType<typeof setTimeout> | null = null
/** Which display the paw is on, so a hop on the same one swims from the last spot and a new one starts from the pool. */
let pointDisplay: number | null = null
/** How long the paw stays before it lets go by itself. */
const POINT_MS = 20_000
/** The paw's ebb (`.point--leaving`, two-thirds of --t-settle), then the window hides. */
const LEAVE_MS = 360
const ESC = 'Escape'
/** Who hears Esc while Guide me keeps the paw up. */
let pointEsc: (() => void) | null = null

/** Esc puts the paw away. Held only while it shows, because it takes Esc from the app in front; an open menu keeps its own Esc. */
function holdEsc(hold: boolean): void {
  if (hold && !globalShortcut.isRegistered(ESC)) {
    try {
      globalShortcut.register(ESC, () => (pointEsc ? pointEsc() : hidePoint()))
    } catch {
      // Taken by another app: the paw still lets go by itself.
    }
  } else if (!hold && globalShortcut.isRegistered(ESC)) globalShortcut.unregister(ESC)
}

/** Otty's floating windows sit above every app, so one over the control moves to the other side of the screen. */
function stepAside(found: FoundTarget, wa: Electron.Rectangle): void {
  for (const win of [windowState() === 'floating' ? panel : null, quick]) {
    if (!win?.isVisible()) continue
    const b = win.getBounds()
    if (found.x >= b.x + b.width || found.x + found.width <= b.x || found.y >= b.y + b.height || found.y + found.height <= b.y) continue
    const left = found.x + found.width / 2 > wa.x + wa.width / 2
    win.setPosition(left ? wa.x + GAP : wa.x + wa.width - b.width - GAP, b.y)
  }
}

let pointed: { page: PointPage; display: Electron.Rectangle } | null = null

/** D-113: numbers on the controls of the steps to come, beside the paw that's already there. */
export function markPoint(marks: { n: number; on: FoundTarget }[]): void {
  if (!pointed || !pointer || pointed.page.hint) return
  const d = pointed.display
  pointed.page = { ...pointed.page, from: undefined, marks: marks.map(({ n, on }) => ({ n, x: on.x - d.x, y: on.y - d.y, w: on.width, h: on.height })) }
  pointer.webContents.send('point:show', pointed.page)
}

/** D-114: what the box being drawn does, at the foot of the screen. Gone the moment the box is. */
export function showHint(text: string): void {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  openPointer(display.bounds, { x: 0, y: 0, width: 0, height: 0, words: '', hint: text })
}

export function hideHint(): void {
  if (pointed?.page.hint) pointer?.hide()
}

export function showPoint(found: FoundTarget, words: string, risky: boolean, onEsc?: () => void): void {
  const display = screen.getDisplayMatching({ x: Math.round(found.x), y: Math.round(found.y), width: Math.round(found.width), height: Math.round(found.height) })
  stepAside(found, display.workArea)
  const d = display.bounds
  const b = bubble?.isVisible() ? bubble.getBounds() : null
  // A fresh paw swims from the pool; one already pointing on this display hops from its last spot (the window knows it).
  const fresh = !pointer?.isVisible() || pointDisplay !== display.id
  const fromPool = fresh && b && screen.getDisplayMatching(b).id === display.id ? { from: { x: b.x + b.width / 2 - d.x, y: b.y + b.height / 2 - d.y } } : {}
  pointDisplay = display.id
  const page: PointPage = {
    x: found.x - d.x,
    y: found.y - d.y,
    width: found.width,
    height: found.height,
    words,
    ...(found.shortcut ? { shortcut: found.shortcut } : {}),
    ...(risky ? { risky } : {}),
    ...fromPool
  }
  openPointer(d, page)
  if (pointTimer) clearTimeout(pointTimer)
  pointEsc = onEsc ?? null
  // Guide me keeps it until the step is done.
  pointTimer = onEsc ? null : setTimeout(hidePoint, POINT_MS)
  holdEsc(true)
}

function openPointer(d: Electron.Rectangle, page: PointPage): void {
  pointed = { page, display: d }
  if (!pointer) {
    pointer = new BrowserWindow({
      ...d,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      focusable: false,
      hasShadow: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      fullscreenable: false,
      enableLargerThanScreen: true,
      show: false,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      webPreferences
    })
    const win = pointer
    // Over open menus too, so the paw can point into one.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, SPACES)
    win.setIgnoreMouseEvents(true)
    secure(win)
    sleepWhenHidden(win)
    load(win, 'point')
    win.on('closed', () => pointer === win && (pointer = null))
  }
  const win = pointer
  win.setBounds(d)
  const send = () => {
    // The newest page: numbers may have come while the window was loading.
    win.webContents.send('point:show', pointed?.page ?? page)
    if (!win.isVisible()) win.showInactive()
  }
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
  else send()
}

/** The paw lets go: it ebbs away in the window, which then hides (and sleeps). */
export function hidePoint(): void {
  if (pointTimer) clearTimeout(pointTimer)
  holdEsc(false)
  const win = pointer
  if (!win?.isVisible()) return
  win.webContents.send('point:show', null)
  pointTimer = setTimeout(() => {
    pointTimer = null
    win.hide()
  }, LEAVE_MS)
}

const PICKUP_MIN_W = 360
const PICKUP_BAR_H = 48

let pickup: BrowserWindow | null = null
/** Only held while the window is open. */
let pickupImage: { picture: PickupPicture; bytes: Buffer; words?: Promise<OcrLine[] | null> } | null = null

export function showPickup(dataUrl: string): void {
  const image = /^data:image\//.test(dataUrl) ? nativeImage.createFromDataURL(dataUrl) : null
  if (!image || image.isEmpty()) return
  pickup?.close()

  // A snip's pixels are the screen's, so divide by its scale to show the words at their real size.
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const wa = display.workArea
  const { width, height } = image.getSize()
  const natural = { width: width / display.scaleFactor, height: height / display.scaleFactor }
  const fit = Math.min(1, (wa.width - GAP * 2) / natural.width, (wa.height - GAP * 2 - PICKUP_BAR_H) / natural.height)
  const picture = { dataUrl, width: Math.round(natural.width * fit), height: Math.round(natural.height * fit) }
  pickupImage = { picture, bytes: image.toPNG() }

  const w = Math.max(picture.width, PICKUP_MIN_W)
  const h = picture.height + PICKUP_BAR_H
  const win = new BrowserWindow({
    x: Math.round(Math.max(wa.x + GAP, Math.min(cursor.x - w / 2, wa.x + wa.width - w - GAP))),
    y: Math.round(Math.max(wa.y + GAP, Math.min(cursor.y - h / 2, wa.y + wa.height - h - GAP))),
    width: w,
    height: h,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    show: false,
    webPreferences
  })
  pickup = win
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, SPACES)
  secure(win)
  load(win, 'pickup')
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    if (pickup !== win) return
    pickup = null
    pickupImage = null
  })
}

export const getPickup = () => pickup

/** Every Otty window on screen right now. */
export function shownWindows(): BrowserWindow[] {
  return [bubble, panel, quick, pickup, getViewer(), say].filter((w): w is BrowserWindow => !!w?.isVisible())
}
export const pickupPicture = (): PickupPicture | null => pickupImage?.picture ?? null

export function readPickup(): Promise<OcrLine[] | null> {
  if (!pickupImage) return Promise.resolve(null)
  return (pickupImage.words ??= readText(pickupImage.bytes))
}

// --- Quick view across desktops and while collecting captures.

/** How long a blur waits before hiding, so a desktop switch can cancel it. */
const BLUR_HIDE_DELAY = 350
/** A desktop switch this soon after a blur means the blur was the switch. */
const SPACE_GRACE = 1200

let quickState: QuickState = { collecting: false, pinned: false }
let quickBlurAt = 0
let blurTimer: NodeJS.Timeout | null = null

export function setQuickState(s: QuickState): void {
  quickState = { collecting: !!s.collecting, pinned: !!s.collecting && !!s.pinned, working: !!s.working }
}

/** True when a hotkey should add to the quick view: it's open, collecting, and another app has focus. */
export function quickIsCollecting(): boolean {
  return !!quick?.isVisible() && !quick.isFocused() && quickState.collecting
}

/**
 * The user switched desktops. The quick view is on every desktop, so it only needs to not be hidden by the
 * blur that came with the switch. It doesn't take focus back: the next capture must copy from the other app.
 */
function followToSpace(): void {
  if (!quick || Date.now() - quickBlurAt > SPACE_GRACE) return
  if (blurTimer) {
    clearTimeout(blurTimer)
    blurTimer = null
  } else if (!quick.isVisible()) {
    quick.showInactive()
  }
}

export const getBubble = () => bubble
export const getPanel = () => panel
export const getQuick = () => quick

function onSomeDisplay(p: { x: number; y: number }): boolean {
  return screen.getAllDisplays().some(({ workArea: a }) => p.x >= a.x && p.y >= a.y && p.x < a.x + a.width && p.y < a.y + a.height)
}

/** Show the panel next to a point (the cursor or the bubble), clamped on-screen. */
export function showPanelAt(anchor: { x: number; y: number }, anchorSize = 0): void {
  if (!panel || roomyForward()) return
  const wa = screen.getDisplayNearestPoint(anchor).workArea
  const [w, h] = panel.getSize()

  let x = anchor.x + anchorSize + GAP
  if (x + w > wa.x + wa.width) x = anchor.x - w - GAP
  let y = anchor.y + GAP
  if (y + h > wa.y + wa.height) y = wa.y + wa.height - h - GAP

  x = Math.max(wa.x + GAP, Math.min(x, wa.x + wa.width - w - GAP))
  y = Math.max(wa.y + GAP, y)

  panel.setPosition(Math.round(x), Math.round(y))
  panel.show()
  panel.focus()
}

export function showPanelAtCursor(): void {
  showPanelAt(screen.getCursorScreenPoint())
}

export function showPanelByBubble(): void {
  if (roomyForward()) return
  if (!bubble || !bubble.isVisible()) return showPanelAtCursor()
  const bb = bubble.getContentBounds()
  // Prefer opening above-left of the bubble since it usually sits bottom-right; top-align when perched high on screen.
  if (!panel) return
  const wa = screen.getDisplayNearestPoint({ x: bb.x, y: bb.y }).workArea
  const [w, h] = panel.getSize()
  let x = bb.x - w - GAP
  if (x < wa.x) x = bb.x + bb.width + GAP
  const upperHalf = bb.y + bb.height / 2 < wa.y + wa.height / 2
  let y = upperHalf ? bb.y : bb.y + bb.height - h
  y = Math.max(wa.y + GAP, Math.min(y, wa.y + wa.height - h - GAP))
  x = Math.max(wa.x + GAP, Math.min(x, wa.x + wa.width - w - GAP))
  panel.setPosition(Math.round(x), Math.round(y))
  panel.show()
  panel.focus()
}

// --- Bubble dragging: main polls the cursor while the mouse is held, so fast drags never "drop" the otter.

let dragTimer: NodeJS.Timeout | null = null
let dragOrigin: { cx: number; cy: number; wx: number; wy: number } | null = null
let dragMoved = false
let dragStartedRoaming = false

export function startBubbleDrag(): void {
  if (!bubble) return
  dragStartedRoaming = Boolean(petHooks?.getPetState().roaming)
  petHooks?.onDragState(true)
  const c = screen.getCursorScreenPoint()
  const [wx, wy] = bubble.getPosition()
  dragOrigin = { cx: c.x, cy: c.y, wx, wy }
  dragMoved = false
  dragTimer = setInterval(() => {
    if (!bubble || !dragOrigin) return
    const p = screen.getCursorScreenPoint()
    const dx = p.x - dragOrigin.cx
    const dy = p.y - dragOrigin.cy
    if (Math.abs(dx) + Math.abs(dy) > 3) dragMoved = true
    if (dragMoved) bubble.setPosition(dragOrigin.wx + dx, dragOrigin.wy + dy)
  }, 16)
}

/** Returns true if the bubble actually moved (so the mouseup should not count as a click). */
export function endBubbleDrag(): boolean {
  if (dragTimer) clearInterval(dragTimer)
  dragTimer = null
  dragOrigin = null
  if (dragMoved && bubble) {
    const [x, y] = bubble.getPosition()
    if (dragStartedRoaming) {
      petHooks?.onRoamMoved({ x, y })
    } else {
      saveBubblePosition({ x, y })
      petHooks?.onHomeMoved({ x, y })
    }
  }
  dragStartedRoaming = false
  petHooks?.onDragState(false)
  const moved = dragMoved
  dragMoved = false
  return moved
}

// --- Quick view: sized by its content, revealed once the renderer has laid out the new query.

let quickAnchor: { x: number; y: number } | null = null
let quickRevealTimer: NodeJS.Timeout | null = null

function revealQuick(): void {
  if (quickRevealTimer) clearTimeout(quickRevealTimer)
  quickRevealTimer = null
  quick?.show()
  quick?.focus()
}

/** Anchor the quick view just under the cursor. It appears on the renderer's first size report. */
export function prepareQuickAtCursor(): void {
  if (!quick) return
  const c = screen.getCursorScreenPoint()
  quickAnchor = { x: c.x - 28, y: c.y + 10 }
  if (quick.isVisible()) quick.hide()
  placeQuick(quick.getSize()[1]) // move now, so even the fallback reveal lands at the cursor
  quickRevealTimer = setTimeout(revealQuick, 400) // fallback if the renderer never reports
}

export function resizeQuick(height: number): void {
  placeQuick(height * textSize())
  if (quickRevealTimer) revealQuick()
}

function placeQuick(height: number): void {
  if (!quick || !quickAnchor) return
  const wa = screen.getDisplayNearestPoint(quickAnchor).workArea
  const h = Math.round(Math.max(60, Math.min(height, QUICK_MAX_H * textSize(), wa.height - GAP * 2)))
  const w = Math.round(QUICK_W * textSize())
  const x = Math.max(wa.x + GAP, Math.min(quickAnchor.x, wa.x + wa.width - w - GAP))
  // Grow downward from the cursor; slide up only when we'd run off the bottom of the screen.
  const y = Math.max(wa.y + GAP, Math.min(quickAnchor.y, wa.y + wa.height - h - GAP))
  quick.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: h })
}

/** Swap the quick view for the full panel at the same spot. */
export function expandQuickToPanel(): void {
  if (!quick || !panel) return
  const [x, y] = quick.getPosition()
  quick.hide()
  showPanelAt({ x: x - GAP, y: y - GAP })
}

/** Opens the full panel with something to show, by the otter or at the cursor. */
export function openPanel(payload: PanelOpenPayload, where: 'cursor' | 'bubble'): void {
  getQuick()?.hide()
  getPanel()?.webContents.send('panel:open', payload)
  if (where === 'bubble') showPanelByBubble()
  else showPanelAtCursor()
}

export function openSettings(): void {
  getPanel()?.webContents.send('panel:open', { context: null, notice: 'open-settings' } satisfies PanelOpenPayload)
  showPanelByBubble()
}
