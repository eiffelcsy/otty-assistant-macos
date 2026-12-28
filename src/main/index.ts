import { app, BrowserWindow, globalShortcut, powerMonitor, screen, systemPreferences } from 'electron'
import { getPublic, getStored } from '../core/settings'
import { startLog } from '../core/log'
import { quitCleanly, watchCrashes } from './crash'
import { offerMove } from './install'
import { startMetrics } from './metrics'
import { watchScreen } from './screenOff'
import { openChat } from './captureRoute'
import { createTray, openRoomy, refreshOtty, registerHotkeys, setPetActions } from './controls'
import { brain, startBrain, stopBrain } from './brain'
import { scheduler } from './scheduler'
import { watchPower } from './awake'
import { setMomentSensor } from './moment'
import { registerIpc } from './ipc'
import type { PublicSettings } from '../shared/types'
import { currentOttyMood, onOttyMoodChange, signalOtty } from './mood'
import { setBadge } from './notify'
import { createAfkTracker, type AfkTracker } from './pet/afk'
import { createPetController, type PetController } from './pet/controller'
import { createPetSensor, type PetSensor } from './pet/sensor'
import { createBubble, createPanel, createQuick, defaultPoolPosition, getBubble, getPanel, setBubblePetHooks, setScreenOff } from './windows'

let petSensor: PetSensor | null = null
let afkTracker: AfkTracker | null = null
let petController: PetController | null = null

// The app's lifecycle. What it starts lives elsewhere (D-45): the chat and jobs in `core.ts`, the windows' messages
// in `ipc/`, where captures go in `captureRoute.ts`, the menu bar and hotkeys in `controls.ts`, and what the user is
// told in `notify.ts`.

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.whenReady().then(() => {
    startLog(app.getPath('logs'), app.getVersion())
    watchCrashes({ reload: (win) => refreshOtty([win]) })
    // The brain first (D-90): it opens the database while the windows are made, and nothing here waits for it.
    startBrain()
    // Otty lives in the bubble and the menu bar, never the Dock, in both window states (2026-11-21): only a
    // background-only app can float over full-screen apps, and switching in and out of it moved the focus.
    app.dock?.hide()
    startMetrics()
    registerIpc()
    createPanel().on('show', () => setBadge(false))
    createQuick().on('show', () => setBadge(false))
    petSensor = createPetSensor()
    afkTracker = createAfkTracker()
    // D-105: something waiting for a good moment looks again when one of these changes.
    setMomentSensor(petSensor)
    petSensor.onMoment(() => brain.recheck())
    afkTracker.onChange(() => brain.recheck())
    watchPower()
    // Otty keeps to the pool until onboarding has introduced the swimming (D-95), and under Reduce motion.
    const still = () => process.platform === 'darwin' && systemPreferences.getAnimationSettings().prefersReducedMotion
    const petSettings = (s: PublicSettings): PublicSettings => ((s.onboarded && !still()) || s.petMode === 'quiet' ? s : { ...s, petMode: 'pool' })
    const displays = () => screen.getAllDisplays().map((d) => d.workArea)
    petController = createPetController({
      sensor: petSensor,
      afk: afkTracker,
      getBubble,
      getSettings: () => petSettings(getPublic()),
      getDisplays: displays,
      getHomePool: defaultPoolPosition,
      onMoodChange: onOttyMoodChange,
      initialMood: currentOttyMood
    })
    setBubblePetHooks({
      onVisibility: (v) => petController?.setVisible(v),
      onDragState: (d) => petController?.setManualDrag(d),
      onHomeMoved: (pos) => petController?.updateHomePool(pos),
      onRoamMoved: (pos) => petController?.placeRoaming(pos),
      getPetState: () => petController!.currentState()
    })
    setPetActions({
      recall: () => petController?.recall(),
      applySettings: (s) => petController?.applySettings(petSettings(s))
    })
    if (process.platform === 'darwin')
      systemPreferences.subscribeWorkspaceNotification('NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification', () => petController?.applySettings(petSettings(getPublic())))
    createBubble(petSensor)
    const syncDisplays = (): void => {
      petController?.setWorkAreas(displays())
      petController?.updateHomePool(defaultPoolPosition()) // the pool may have been on a display that's gone
    }
    screen.on('display-added', syncDisplays)
    screen.on('display-removed', () => {
      syncDisplays()
      petController?.recall() // and so may Otty
    })
    screen.on('display-metrics-changed', syncDisplays)

    let dragHungry = false
    petSensor.onDrag((ev) => {
      if (ev.active && (ev.hasFiles || ev.hasText)) {
        if (!dragHungry) {
          dragHungry = true
          signalOtty({ kind: 'drag-global', active: true })
        }
      } else if (!ev.active && dragHungry) {
        dragHungry = false
        signalOtty({ kind: 'drag-global', active: false })
      }
    })
    petSensor.onClick((ev) => {
      const win = getBubble()
      if (!win || !win.isVisible() || !currentOttyMood().asleep) return
      const b = win.getContentBounds()
      const cx = b.x + b.width / 2
      const cy = b.y + b.height / 2
      if (Math.hypot(ev.x - cx, ev.y - cy) <= 120) {
        signalOtty({ kind: 'interact', action: 'poke' })
      }
    })
    let lastAsleep = afkTracker.snapshot().asleep
    if (lastAsleep) signalOtty({ kind: 'afk', asleep: true })
    afkTracker.onChange((snap) => {
      if (snap.asleep === lastAsleep) return
      lastAsleep = snap.asleep
      signalOtty({ kind: 'afk', asleep: snap.asleep, morning: snap.morning })
    })
    watchScreen(powerMonitor, setScreenOff)
    registerHotkeys()
    setImmediate(brain.start)
    powerMonitor.on('suspend', () => brain.suspend())
    powerMonitor.on('resume', () => {
      scheduler.check()
      brain.woke()
    })

    createTray()

    if (!getStored().onboarded) getPanel()?.once('ready-to-show', openChat)
    void offerMove()
  })

  // Opening Otty from Applications, Spotlight or Launchpad while it runs, or clicking its Dock icon: the roomy window
  // (D-65, Spec 06). The bubble and Open chat keep the floating one.
  app.on('second-instance', openRoomy)
  app.on('activate', openRoomy)
  app.on('will-quit', (event) => {
    // The database is closed before Otty goes, without holding a quit for long. Then it exits: another quit would ask
    // every window first, and one the brain opened meanwhile could refuse it.
    event.preventDefault()
    quitCleanly()
    void Promise.race([stopBrain(), new Promise((r) => setTimeout(r, 2_000))]).finally(() => setImmediate(() => app.exit(0)))
    scheduler.stop()
    setBubblePetHooks(null)
    setPetActions(null)
    petController?.stop()
    petController = null
    petSensor?.stop()
    petSensor = null
    afkTracker?.stop()
    afkTracker = null
    globalShortcut.unregisterAll()
  })
  // Keep running with no windows focused; Otty quits only from its menu.
  app.on('window-all-closed', () => {
    if (BrowserWindow.getAllWindows().length === 0) app.quit()
  })
}
