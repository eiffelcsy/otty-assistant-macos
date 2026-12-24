import { t } from '../shared/i18n'
import { app, globalShortcut, Menu, Tray } from 'electron'
import type { FrameCommand, PublicSettings, SettingsUpdate } from '../shared/types'
import { pauseEnd, type PauseChoice } from '../shared/pauseUntil'
import { describeWhen } from '../shared/when'
import { HOTKEYS, type HotkeySetting } from '../shared/hotkeys'
import { nextTextSize } from '../shared/textSize'
import * as settings from '../core/settings'
import { askAboutSelection, openChat, snapWholeScreen, snipScreen, talk } from './captureRoute'
import { brain } from './brain'
import { onWatching, watchingCount } from './shell'
import { scheduler } from './scheduler'
import { alarm } from '../core/runs/scheduler'
import { setWorkingBeside } from './moment'
import { updateAwake } from './awake'
import { answerPool, askedNow, askFromPool, dropQuestion, onAsking, setQuiet, tellSettings } from './notify'
import { Beside, BESIDE_ANSWERS, BESIDE_MINUTES } from '../core/beside'
import { signalOtty } from './mood'
import { trayIcon } from './trayIcon'
import { startUpdates, updateItems } from './update'
import { setAppMenu } from './roomy'
import { applyTextSize, expandPanel, getBubble, getPanel, getQuick, openSettings, openPanel, sayLineNow, shrinkPanel } from './windows'

// D-45: what the user controls Otty with outside its windows: the menu bar, the hotkeys, and applying settings.

let tray: Tray | null = null
/** The one timer for a pause that ends by itself (D-39). A sleeping Mac stalls it, so wake checks too. */
const pauseEnds = alarm(scheduler, 'pause', () => checkPause())

let petActions: { recall: () => void; applySettings: (s: PublicSettings) => void } | null = null

export function setPetActions(actions: { recall: () => void; applySettings: (s: PublicSettings) => void } | null): void {
  petActions = actions
}

export function recallPet(): void {
  petActions?.recall()
}

/** "Otty (paused until today at 10:30 AM)". */
function pausedWords(): string {
  const { workPaused, workPausedUntil } = settings.getStored()
  if (!workPaused) return 'Otty'
  return workPausedUntil ? t('Otty (paused until {when})', { when: describeWhen(workPausedUntil) }) : t('Otty (paused)')
}

/** The same, as a sentence for a menu. */
function pausedStatus(): string {
  const until = settings.getStored().workPausedUntil
  return until ? t('Otty is paused until {when}', { when: describeWhen(until) }) : t('Otty is paused')
}

export function pause(choice: PauseChoice): void {
  applySettings({ workPaused: true, workPausedUntil: pauseEnd(choice) })
}

/** A pause whose time has come ends the same way as Let Otty carry on. Otherwise, the alarm is set for its end. */
export function checkPause(): void {
  pauseEnds(null)
  const { workPaused, workPausedUntil } = settings.getStored()
  if (!workPaused || !workPausedUntil) return
  if (workPausedUntil <= Date.now()) applySettings({ workPaused: false })
  else pauseEnds(workPausedUntil)
}

/** D-96: work beside me, started from the menus. Otty keeps quiet meanwhile. */
export const beside = new Beside({
  scheduler,
  changed: (on) => {
    setQuiet(on)
    signalOtty({ kind: 'beside', on })
    if (!on) brain.recheck()
    refreshTray()
  },
  ask: (minutes, answer) =>
    askFromPool({ title: t('How did it go?'), detail: t('That’s {n} minutes of work.', { n: minutes }), answers: BESIDE_ANSWERS.map((a) => t(a)) }, t('That’s {n} minutes. Time for a break?', { n: minutes }), answer),
  save: (event) => {
    brain.addEvent(event)
    sayLineNow(t('It’s in Today'))
  }
})
setWorkingBeside(() => beside.until !== null)

/** D-123: while Otty watches, the menu bar says so, and Esc ends it. */
onWatching((count) => {
  tray?.setTitle(count === null ? '' : `● ${t('Watching')}`)
  if (count === null) globalShortcut.unregister('Escape')
  else if (count === 0) globalShortcut.register('Escape', () => brain.teachDone())
  if (!count) refreshTray()
})

function teachItems(): Item[] {
  if (watchingCount() !== null) return [{ label: t('Done watching'), click: () => brain.teachDone() }, { label: t('Cancel watching'), click: () => brain.teachCancel() }]
  return [{ label: t('Teach Otty a routine'), enabled: !settings.getStored().workPaused, click: () => openPanel({ context: null, notice: 'open-teach' }, 'bubble') }]
}

/** What the pool is asking, so it can be answered from the menu bar with the keyboard or VoiceOver too. */
function questionItems(): Item[] {
  const q = askedNow()
  if (!q) return []
  return [
    { label: `${q.title} ${q.detail}`, enabled: false },
    ...q.answers.map((label, i) => ({ label, click: () => answerPool(i) })),
    { label: t('Not now'), click: () => answerPool(null) },
    { type: 'separator' as const }
  ]
}
onAsking(refreshTray)

function besideItems(): Item[] {
  if (beside.until) return [{ label: t('Working beside you until {when}', { when: describeWhen(beside.until) }), enabled: false }, { label: t('Stop working beside me'), click: () => beside.stop() }]
  return [{ label: t('Work beside me'), enabled: !settings.getStored().workPaused, submenu: BESIDE_MINUTES.map((m) => ({ label: t('For {n} minutes', { n: m }), click: () => beside.start(m) })) }]
}

export function registerHotkeys(): void {
  globalShortcut.unregisterAll()
  const s = settings.getStored()
  const taken: string[] = []
  const bind = (accel: string, fn: () => void) => {
    try {
      if (!globalShortcut.register(accel, fn)) taken.push(accel)
    } catch (err) {
      console.warn(`Invalid hotkey ${accel}`, err)
    }
  }
  bind(s.askHotkey, () => void askAboutSelection('cursor'))
  bind(s.snapHotkey, () => void snipScreen())
  bind(s.screenHotkey, () => void snapWholeScreen())
  bind(s.talkHotkey, () => void talk())
  settings.setTakenHotkeys(taken)
}

/** D-80: a shortcut that works, offered when one is taken. Each candidate is tried by registering it, then unregistered. */
const SUGGESTIONS: Record<HotkeySetting, string[]> = {
  askHotkey: ['Alt+Space', 'Control+Alt+Space', 'Alt+Shift+A', 'Control+Shift+Space', 'Command+Shift+1'],
  snapHotkey: ['Alt+Shift+Space', 'Control+Alt+S', 'Alt+Shift+S', 'Command+Shift+2'],
  screenHotkey: ['Command+Alt+Shift+Space', 'Control+Alt+W', 'Alt+Shift+W', 'Command+Shift+3'],
  talkHotkey: ['Control+Alt+T', 'Alt+Shift+T', 'Control+Alt+V', 'Command+Shift+4']
}

export function suggestHotkey(key: HotkeySetting): string | null {
  const s = settings.getStored()
  const others = HOTKEYS.filter((k) => k !== key).map((k) => s[k])
  for (const accel of SUGGESTIONS[key]) {
    if (others.includes(accel)) continue
    let free = false
    try {
      free = globalShortcut.register(accel, () => {})
    } catch {
      free = false
    } finally {
      // Only a registration this test made is undone: Otty's own shortcuts stay as they are.
      if (free) globalShortcut.unregister(accel)
    }
    if (free) return accel
  }
  return null
}

type Item = Electron.MenuItemConstructorOptions

/** The one stop control: whatever Otty is doing on its own stops, and nothing new starts, until this is undone. The menu bar icon, the app menu and the Dock menu all build it here, so they never disagree. */
export function pauseItems(label = t('Pause everything Otty is doing')): Item[] {
  if (settings.getStored().workPaused)
    return [{ label: pausedStatus(), enabled: false }, { label: t('Let Otty carry on'), click: () => applySettings({ workPaused: false }) }]
  return [
    {
      label,
      submenu: [
        { label: t('For an hour'), click: () => pause('hour') },
        { label: t('Until tomorrow morning'), click: () => pause('morning') },
        { label: t('Until I say'), click: () => pause('manual') }
      ]
    }
  ]
}

/** Something the Otty window does on its own screen: the renderer owns navigation (D-64), so the menu asks it. */
function frame(command: FrameCommand): void {
  const panel = getPanel()
  if (!panel) return
  panel.show()
  panel.webContents.send('frame:command', command)
}

/** Opening Otty itself (Applications, the Dock, the menu bar): the roomy window, on Home (Spec 06). Expand keeps its screen. */
export function openRoomy(): void {
  expandPanel()
  frame('home')
}

/**
 * Refresh Otty: reloads Otty's windows when one stops answering or looks wrong. Everything that matters lives in main
 * (chats, a running answer, drafts, settings, jobs), so nothing is lost; the chat on show is sent back once the window
 * says it's listening (a loaded page may not be yet), and the panel keeps its screen in its sessionStorage.
 */
const reloading = new Set<number>()
export function refreshOtty(): void {
  for (const w of [getPanel(), getQuick(), getBubble()]) {
    if (!w || w.isDestroyed()) continue
    if (w !== getBubble()) reloading.add(w.webContents.id)
    w.webContents.reload()
  }
}

/** A window that shows the chat is listening. Only one that was just reloaded is sent it again. */
export function chatReady(webContentsId: number): void {
  if (reloading.delete(webContentsId)) brain.replay()
}

export function menuTemplate(): Item[] {
  const s = settings.getStored()
  return [
    ...questionItems(),
    { label: t('Ask about highlighted text'), accelerator: s.askHotkey, click: () => void askAboutSelection('bubble') },
    { label: t('Snip part of my screen'), accelerator: s.snapHotkey, click: () => void snipScreen() },
    { label: t('Snip the whole screen'), accelerator: s.screenHotkey, click: () => void snapWholeScreen() },
    { label: t('Open chat'), click: openChat },
    { label: t('Open the Otty window'), click: openRoomy },
    { type: 'separator' },
    ...teachItems(),
    ...besideItems(),
    ...pauseItems(),
    {
      label: s.showBubble ? t('Hide floating Otty') : t('Show floating Otty'),
      click: () => applySettings({ showBubble: !s.showBubble })
    },
    {
      label: t('Desktop pet'),
      submenu: [
        { label: t('Roam screen'), type: 'radio', checked: (s.petMode ?? 'roam') === 'roam', click: () => applySettings({ petMode: 'roam' }) },
        { label: t('Stay in pool'), type: 'radio', checked: s.petMode === 'pool', click: () => applySettings({ petMode: 'pool' }) },
        { label: t('Quiet'), type: 'radio', checked: s.petMode === 'quiet', click: () => applySettings({ petMode: 'quiet' }) },
        ...((s.petMode ?? 'roam') === 'roam' ? [{ type: 'separator' as const }, { label: t('Send Otty back to the pool'), click: recallPet }] : [])
      ]
    },
    { label: t('Settings…'), click: () => openSettings() },
    { type: 'separator' },
    ...updateItems(),
    { label: t('Refresh Otty'), toolTip: t('Reloads Otty if something looks stuck. Your chats and settings stay.'), click: refreshOtty },
    { label: t('Quit Otty'), role: 'quit' }
  ]
}

/**
 * The app menu (D-65, Spec 06). macOS shows it only while the Dock icon is, so it's set once and kept current. Keys the
 * window handles itself (⌘N, ⌘1–⌘4, ⌘[…) are shown but not registered here, so they still reach the window.
 */
export function appMenuTemplate(): Item[] {
  const s = settings.getStored()
  const shown = (accelerator: string) => ({ accelerator, registerAccelerator: false })
  return [
    {
      label: 'Otty',
      submenu: [
        { role: 'about', label: t('About Otty') },
        ...updateItems(),
        { type: 'separator' },
        { label: t('Settings…'), ...shown('Cmd+,'), click: () => frame('settings') },
        { type: 'separator' },
        ...pauseItems(t('Pause everything')),
        { label: s.showBubble ? t('Hide floating Otty') : t('Show floating Otty'), click: () => applySettings({ showBubble: !s.showBubble }) },
        { type: 'separator' },
        { role: 'hide', label: t('Hide Otty') },
        { role: 'hideOthers', label: t('Hide Others') },
        { role: 'unhide', label: t('Show All') },
        { type: 'separator' },
        { role: 'quit', label: t('Quit Otty') }
      ]
    },
    {
      label: t('File'),
      submenu: [
        { label: t('New chat'), ...shown('Cmd+N'), click: () => frame('new') },
        { label: t('Ask about highlighted text'), ...shown(s.askHotkey), click: () => void askAboutSelection('bubble') },
        { label: t('Snip part of my screen'), ...shown(s.snapHotkey), click: () => void snipScreen() },
        { label: t('Snip the whole screen'), ...shown(s.screenHotkey), click: () => void snapWholeScreen() },
        { label: t('Attach files…'), click: () => frame('attach') },
        { type: 'separator' },
        { label: t('Close window'), role: 'close' }
      ]
    },
    {
      label: t('Edit'),
      submenu: [
        { role: 'undo', label: t('Undo') },
        { role: 'redo', label: t('Redo') },
        { type: 'separator' },
        { role: 'cut', label: t('Cut') },
        { role: 'copy', label: t('Copy') },
        { role: 'paste', label: t('Paste') },
        { role: 'pasteAndMatchStyle', label: t('Paste and Match Style') },
        { role: 'delete', label: t('Delete') },
        { role: 'selectAll', label: t('Select All') },
        { type: 'separator' },
        { label: t('Find'), ...shown('Cmd+F'), click: () => frame('find') }
      ]
    },
    {
      label: t('View'),
      submenu: [
        { label: t('Home'), ...shown('Cmd+1'), click: () => frame('home') },
        { label: t('Chats'), ...shown('Cmd+2'), click: () => frame('chat') },
        { label: t('Logbook'), ...shown('Cmd+3'), click: () => frame('logbook') },
        { label: t('Notebook'), ...shown('Cmd+4'), click: () => frame('notebook') },
        { label: t('Calendar'), ...shown('Cmd+5'), click: () => frame('calendar') },
        { label: t('Pouch'), ...shown('Cmd+6'), click: () => frame('pouch') },
        { type: 'separator' },
        { label: t('Hide sidebar'), ...shown('Ctrl+Cmd+S'), click: () => frame('sidebar') },
        { type: 'separator' },
        { label: t('Larger text'), accelerator: 'Cmd+Plus', click: () => applySettings({ textSize: nextTextSize(s.textSize, 1) }) },
        // ⌘+ without Shift, as every Mac app takes it.
        { label: t('Larger text'), accelerator: 'Cmd+=', visible: false, click: () => applySettings({ textSize: nextTextSize(s.textSize, 1) }) },
        { label: t('Smaller text'), accelerator: 'Cmd+-', click: () => applySettings({ textSize: nextTextSize(s.textSize, -1) }) },
        { label: t('Usual text size'), accelerator: 'Cmd+0', click: () => applySettings({ textSize: 1 }) },
        { type: 'separator' },
        { label: t('Shrink to floating'), ...shown('Shift+Cmd+E'), click: shrinkPanel },
        { role: 'togglefullscreen', label: t('Enter full screen') }
      ]
    },
    { role: 'windowMenu', label: t('Window'), submenu: [{ role: 'minimize', label: t('Minimize') }, { role: 'zoom', label: t('Zoom') }, { type: 'separator' }, { role: 'front', label: t('Bring All to Front') }] },
    {
      label: t('Help'),
      submenu: [
        { label: t('How to use Otty'), click: () => frame('help') },
        { label: t('Copy diagnostics…'), click: () => frame('help') }
      ]
    }
  ]
}

/** The Dock icon's own menu, while the roomy window shows it (Spec 06). */
export function dockMenuTemplate(): Item[] {
  return [{ label: t('New chat'), click: () => frame('new') }, ...pauseItems(t('Pause everything'))]
}

function refreshTray(): void {
  tray?.setContextMenu(Menu.buildFromTemplate(menuTemplate()))
  setAppMenu(appMenuTemplate())
  app.dock?.setMenu(Menu.buildFromTemplate(dockMenuTemplate()))
}

export function createTray(): void {
  tray = new Tray(trayIcon())
  tray.setToolTip(pausedWords())
  refreshTray()
  checkPause()
  startUpdates(refreshTray)
}

export function applySettings(u: SettingsUpdate) {
  settings.update(u)
  if (u.workPaused !== undefined) {
    if (u.workPaused) {
      beside.stop()
      dropQuestion()
    }
    tray?.setToolTip(pausedWords())
    checkPause()
  }
  if (u.keepAwake !== undefined || u.workPaused !== undefined) updateAwake()
  brain.settingsApplied(u)
  if (u.textSize !== undefined) applyTextSize()
  if (u.uiLanguage !== undefined) tray?.setToolTip(pausedWords())
  if (HOTKEYS.some((k) => u[k] !== undefined)) registerHotkeys()
  if (u.showBubble !== undefined) {
    const b = getBubble()
    if (u.showBubble) b?.showInactive()
    else b?.hide()
  }
  refreshTray()
  // Every window shows the same settings, whichever one (or the menu bar) changed them.
  const now = settings.getPublic()
  petActions?.applySettings(now)
  tellSettings(now)
  return now
}
