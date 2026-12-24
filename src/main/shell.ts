import { app, BrowserWindow, powerMonitor, screen, shell } from 'electron'
import { join } from 'path'
import type { BrainApi } from '../core/brain/api'
import type { Shell, ShellInfo } from '../core/brain/shell'
import { updateAwake } from './awake'
import { captureWholeScreen, withWindowsHidden } from './capture'
import { picture, pickFiles, readInWorker } from './files'
import { pickFolder } from './folders'
import { pdfOf } from './draw'
import { macHands } from './macHands'
import { macMeaning } from './meaning'
import { macSignals } from './moment'
import { record } from '../core/hands'
import { runProgram } from './programs'
import { signalOtty } from './mood'
import { askedNow, askFromPool, busyAsking, celebrate, dropQuestion, featureNotify, forward, setShownChat, speak, tellActivity, tellLogbook } from './notify'
import { readText } from './ocr'
import { macSandbox } from './sandboxOnMac'
import { getBubble, getPanel, getPickup, getQuick, openPanel, sayLineNow, shownWindows } from './windows'

// D-90: the Mac, as the brain sees it (`core/brain/shell.ts`). Joined to it by `brain.ts`.

/** D-123: how many steps Otty has watched, or null when it isn't watching. The menu bar shows it. */
let watching: number | null = null
let watchingShown: (count: number | null) => void = () => {}
export const watchingCount = (): number | null => watching
export function onWatching(fn: (count: number | null) => void): void {
  watchingShown = fn
}

const helper = (name: string): string => (app.isPackaged ? join(process.resourcesPath, name) : join(app.getAppPath(), 'build/bin', name))

export function macInfo(): ShellInfo {
  return {
    folder: app.getPath('userData'),
    helpers: { calendar: helper('otty-calendar'), hands: helper('otty-hands'), voice: helper('otty-voice'), meaning: helper('otty-meaning'), ocr: helper('otty-ocr') },
    pid: process.pid,
    version: app.getVersion(),
    packaged: app.isPackaged,
    platform: process.platform,
    languages: app.getPreferredSystemLanguages()
  }
}

/** The window a view is in. */
const windowOf = (view: string) => (view === 'panel' ? getPanel() : view === 'quick' ? getQuick() : view === 'bubble' ? getBubble() : view === 'pickup' ? getPickup() : null)

type FromMac = Omit<Shell, 'info' | 'settings' | 'facts' | 'log' | 'ready'>

/** `reset` clears away what a brain that stopped had going, and says what was on show. */
export function macShell(brain: BrainApi): { shell: FromMac; reset(): { chat: string | null; answering: boolean } } {
  const info = macInfo()
  // The pool's speech box steps aside for the chat on show, whose card asks the same question (D-87).
  let shownChat: string | null = null
  setShownChat(() => shownChat)
  let lastAsk: { id: string; question: unknown } | null = null
  let meaning: ReturnType<typeof macMeaning> | null = null
  const recording = new Map<number, () => void>()
  let answering = false
  const sandbox = macSandbox((id, m) => brain.sandboxMessage(id, m), (id) => brain.sandboxExit(id))
  const shellFor: FromMac = {
    send(to, channel, payload) {
      if (to !== 'all') windowOf(to)?.webContents.send(channel, payload)
      else for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload)
    },
    chatEvent(e, threadId) {
      if (threadId !== shownChat) answering = false
      shownChat = threadId
      if (e?.type === 'user' || e?.type === 'start') answering = true
      else if (e?.type === 'load') answering = Boolean(e.streaming)
      else if (e?.type === 'done' || e?.type === 'error' || e?.type === 'reset') answering = false
      if (e) forward(e)
    },
    open: openPanel,
    hideWindows() {
      getPanel()?.hide()
      getQuick()?.hide()
    },
    sayLine: sayLineNow,
    speak,
    tellActivity,
    tellLogbook,
    celebrate: () => celebrate(),
    signal: (s) => void signalOtty(s),
    featureNotify,
    watching(count) {
      watching = count
      getBubble()?.webContents.send('bubble:watching', count)
      watchingShown(count)
    },
    ask(id, question, otherwise, why, quietly) {
      if (!quietly || getBubble()?.isVisible()) {
        lastAsk = { id, question }
        askFromPool(question, otherwise, (index) => brain.answered(id, index), why && { why, less: () => brain.less(id) })
      }
      // The brain took it that the pool is now asking; say how it really is.
      brain.shellState({ busy: busyAsking() })
    },
    dropAsk(id) {
      if (id === undefined || (lastAsk?.id === id && askedNow() === lastAsk.question)) dropQuestion()
    },
    signals: macSignals,
    idleMs: async () => powerMonitor.getSystemIdleTime() * 1000,
    pace: async () => (powerMonitor.getSystemIdleTime() >= 60 && !powerMonitor.isOnBatteryPower() ? 'fast' : 'slow'),
    awake: updateAwake,
    exec: (program, args, options, signal) => runProgram(Object.values(info.helpers), program, args, { ...options, signal }),
    clicks: {
      start(id, skipApps) {
        const stop = record(info.pid, skipApps, (click) => brain.click(id, click), (why) => brain.clicksEnded(id, why))
        recording.set(id, stop)
      },
      stop(id) {
        recording.get(id)?.()
        recording.delete(id)
      }
    },
    mac: { ...macHands, point: (found, words, risky, esc) => macHands.point!(found, words, risky, esc ? () => brain.pointEsc() : undefined) },
    meaning: { embed: (texts, lang, download) => (meaning ??= macMeaning(info.helpers.meaning)).embed(texts, lang, download) },
    async captureScreen() {
      const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      return (await withWindowsHidden(shownWindows(), () => captureWholeScreen(display))).context
    },
    openExternal: (url) => shell.openExternal(url),
    files: {
      pickFiles: (view) => pickFiles(view === 'quick' ? getQuick() : getPanel()),
      pickFolder,
      read: readInWorker,
      picture,
      ocr: (bytes) => readText(Buffer.from(bytes)),
      pdf: pdfOf
    },
    sandbox
  }
  return {
    shell: shellFor,
    reset() {
      const was = { chat: shownChat, answering }
      answering = false
      lastAsk = null
      dropQuestion()
      shellFor.watching(null)
      macHands.unpoint?.()
      sandbox.killAll()
      for (const stop of recording.values()) stop()
      recording.clear()
      tellActivity([], false)
      updateAwake(false)
      return was
    }
  }
}
