import { app, BrowserWindow, globalShortcut, powerMonitor } from 'electron'
import { getStored } from './settings'
import { startLog } from './log'
import { offerMove } from './install'
import { closeStore } from './store'
import { startMetrics } from './metrics'
import { openChat } from './captureRoute'
import { checkPause, createTray, openRoomy, registerHotkeys } from './controls'
import { jobs, morning, startServices } from './core'
import { registerIpc } from './ipc'
import { setBadge } from './notify'
import { createBubble, createPanel, createQuick, getPanel } from './windows'

// The app's lifecycle. What it starts lives elsewhere (D-45): the chat and jobs in `core.ts`, the windows' messages
// in `ipc/`, where captures go in `captureRoute.ts`, the menu bar and hotkeys in `controls.ts`, and what the user is
// told in `notify.ts`.

/** The network needs a moment after waking. */
const WAKE_DELAY = 5_000

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.whenReady().then(() => {
    startLog(app.getPath('logs'), app.getVersion())
    // Otty lives in the bubble and the menu bar, never the Dock, in both window states (2026-11-21): only a
    // background-only app can float over full-screen apps, and switching in and out of it moved the focus.
    app.dock?.hide()
    startMetrics()
    registerIpc()
    createPanel().on('show', () => setBadge(false))
    createQuick().on('show', () => setBadge(false))
    createBubble()
    registerHotkeys()
    setImmediate(startServices)
    powerMonitor.on('suspend', () => jobs.suspend())
    powerMonitor.on('resume', () => {
      checkPause()
      morning.check()
      setTimeout(() => void jobs.wake(), WAKE_DELAY)
    })

    createTray()

    if (!getStored().onboarded) getPanel()?.once('ready-to-show', openChat)
    void offerMove()
  })

  // Opening Otty from Applications, Spotlight or Launchpad while it runs, or clicking its Dock icon: the roomy window
  // (D-65, Spec 06). The bubble and Open chat keep the floating one.
  app.on('second-instance', openRoomy)
  app.on('activate', openRoomy)
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    closeStore()
  })
  // Keep running with no windows focused; Otty quits only from its menu.
  app.on('window-all-closed', () => {
    if (BrowserWindow.getAllWindows().length === 0) app.quit()
  })
}
