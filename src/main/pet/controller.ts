import type { BrowserWindow } from 'electron'
import type { OttyMoodSnapshot } from '../../shared/ottyMood'
import { DEFAULT_PET_STATE, type PetStateSnapshot } from '../../shared/ottyPet'
import type { PublicSettings } from '../../shared/types'
import type { AfkTracker } from './afk'
import { createPetBrain, type Point, type Rect } from './brain'
import type { PetSensor } from './sensor'

export interface PetController {
  recall(): void
  applySettings(s: Pick<PublicSettings, 'petMode' | 'petCaretPeek' | 'showBubble' | 'workPaused'>): void
  setManualDrag(active: boolean): void
  updateHomePool(pos: Point): void
  placeRoaming(pos: Point): void
  setWorkAreas(workAreas: Rect[]): void
  setVisible(visible: boolean): void
  currentState(): PetStateSnapshot
  stop(): void
}

export interface PetControllerOptions {
  sensor: PetSensor
  afk: AfkTracker
  getBubble: () => BrowserWindow | null
  getSettings: () => Pick<PublicSettings, 'petMode' | 'petCaretPeek' | 'showBubble' | 'workPaused'>
  getDisplays: () => Rect[]
  getHomePool: () => Point
  onMoodChange: (fn: (snap: OttyMoodSnapshot) => void) => () => void
  initialMood: () => OttyMoodSnapshot
  motionIntervalMs?: number
  thinkIntervalMs?: number
  launchGraceMs?: number
  now?: () => number
}

const DEFAULT_MOTION_MS = 16
const DEFAULT_THINK_MS = 5_000
const DEFAULT_GRACE_MS = 15_000
const TYPING_PEEK_DELAY_MS = 1_350

function quantize(n: number): number {
  return Math.round(n / 2) * 2
}

function isPoolLocked(snap: OttyMoodSnapshot): boolean {
  return snap.paused || snap.mood === 'waiting' || (snap.safetyLocked && !snap.carried)
}

function quantizeState(s: PetStateSnapshot): PetStateSnapshot {
  return {
    posture: s.posture,
    facing: s.facing,
    swimSpeed: quantize(s.swimSpeed),
    turn: quantize(s.turn),
    roaming: s.roaming
  }
}

function statesEqual(a: PetStateSnapshot, b: PetStateSnapshot): boolean {
  return (
    a.posture === b.posture &&
    a.facing === b.facing &&
    a.swimSpeed === b.swimSpeed &&
    a.turn === b.turn &&
    a.roaming === b.roaming
  )
}

function boundsEqual(a: Rect | null, b: Rect): boolean {
  return Boolean(a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
}

/**
 * Coordinates Otty's desktop-pet lifecycle: feeds sensor/AFK/mood events into the pure brain, drives 60 Hz
 * BrowserWindow bounds updates ONLY while moving (0 Hz when docked or perched), and emits quantized `pet:state`.
 */
export function createPetController(opts: PetControllerOptions): PetController {
  const motionMs = opts.motionIntervalMs ?? DEFAULT_MOTION_MS
  const thinkMs = opts.thinkIntervalMs ?? DEFAULT_THINK_MS
  const graceMs = opts.launchGraceMs ?? DEFAULT_GRACE_MS
  const now = opts.now ?? (() => Date.now())

  const s0 = opts.getSettings()
  const mood0 = opts.initialMood()
  const afk0 = opts.afk.snapshot()

  const brain = createPetBrain({
    mode: s0.petMode ?? 'roam',
    caretPeek: Boolean(s0.petCaretPeek),
    safetyLocked: isPoolLocked(mood0),
    asleep: afk0.asleep,
    homePool: opts.getHomePool(),
    workAreas: opts.getDisplays()
  })

  let stopped = false
  let manualDrag = false
  let visible = Boolean(opts.getBubble()?.isVisible())
  let graceDone = graceMs <= 0
  let currentSettings = s0
  let lastMovingAt = now()
  let lastBounds: Rect | null = null
  let lastEmitted: PetStateSnapshot = { ...DEFAULT_PET_STATE }
  let motionTimer: ReturnType<typeof setInterval> | null = null
  let thinkTimer: ReturnType<typeof setInterval> | null = null
  let graceTimer: ReturnType<typeof setTimeout> | null = null
  let typingPauseTimer: ReturnType<typeof setTimeout> | null = null
  let thinking = false

  const emitFrame = (bounds: Rect, state: PetStateSnapshot): void => {
    const win = opts.getBubble()
    if (!win || win.isDestroyed() || !win.isVisible()) return
    if (!manualDrag && !boundsEqual(lastBounds, bounds)) {
      lastBounds = bounds
      win.setBounds(bounds, false)
    }
    const q = quantizeState(state)
    if (!statesEqual(lastEmitted, q)) {
      lastEmitted = q
      if (!win.webContents.isDestroyed()) win.webContents.send('pet:state', q)
    }
  }

  const stopMotion = (): void => {
    if (motionTimer === null) return
    clearInterval(motionTimer)
    motionTimer = null
  }

  const stopThink = (): void => {
    if (thinkTimer === null) return
    clearInterval(thinkTimer)
    thinkTimer = null
  }

  const clearTypingPause = (): void => {
    if (typingPauseTimer === null) return
    clearTimeout(typingPauseTimer)
    typingPauseTimer = null
  }

  const runTypingPeek = async (): Promise<void> => {
    typingPauseTimer = null
    if (stopped || manualDrag || !visible || !currentSettings.petCaretPeek || (currentSettings.petMode ?? 'roam') !== 'roam') return
    if (opts.afk.snapshot().asleep || isPoolLocked(opts.initialMood())) return
    const caret = await opts.sensor.queryCaret()
    if (stopped || manualDrag || !visible || !caret) return
    brain.setInput({ caret })
    syncFrame()
  }

  const syncFrame = (): void => {
    if (stopped || manualDrag) return
    const t = now()
    const dt = t - lastMovingAt
    lastMovingAt = t
    const frame = brain.step(dt, t)
    emitFrame(frame.bounds, frame.state)
    if (frame.moving && visible) startMotion()
    else stopMotion()
  }

  const startMotion = (): void => {
    if (stopped || manualDrag || !visible || motionTimer !== null) return
    lastMovingAt = now()
    motionTimer = setInterval(syncFrame, motionMs)
    motionTimer.unref?.()
  }

  const runThink = async (): Promise<void> => {
    if (stopped || thinking || manualDrag || !visible) return
    if ((currentSettings.petMode ?? 'roam') !== 'roam') return
    if (opts.afk.snapshot().asleep || isPoolLocked(opts.initialMood())) return
    thinking = true
    try {
      const peek = Boolean(currentSettings.petCaretPeek)
      const [windows, caret] = await Promise.all([
        opts.sensor.queryWindows(),
        peek ? opts.sensor.queryCaret() : Promise.resolve(null)
      ])
      if (stopped) return
      brain.setInput({ windows, caret })
      brain.think(now())
      syncFrame()
    } finally {
      thinking = false
    }
  }

  const refreshTimers = (): void => {
    if (stopped) return
    const canRoam =
      graceDone &&
      visible &&
      !manualDrag &&
      !currentSettings.workPaused &&
      (currentSettings.petMode ?? 'roam') === 'roam' &&
      !opts.afk.snapshot().asleep &&
      !isPoolLocked(opts.initialMood())

    if (canRoam) {
      if (thinkTimer === null) {
        thinkTimer = setInterval(() => void runThink(), thinkMs)
        thinkTimer.unref?.()
      }
    } else {
      stopThink()
    }
  }

  const syncTyping = (s: Pick<PublicSettings, 'petMode' | 'petCaretPeek'>): void => {
    const enabled = Boolean(s.petCaretPeek) && (s.petMode ?? 'roam') === 'roam'
    opts.sensor.setTypingEnabled(enabled)
    if (!enabled) clearTypingPause()
  }
  syncTyping(s0)

  if (!graceDone) {
    graceTimer = setTimeout(() => {
      graceTimer = null
      graceDone = true
      refreshTimers()
    }, graceMs)
    graceTimer.unref?.()
  }

  const unsubDrag = opts.sensor.onDrag((ev) => {
    brain.setInput({ drag: { active: ev.active, hasFiles: ev.hasFiles, hasText: ev.hasText, x: ev.x, y: ev.y } })
    syncFrame()
  })

  const unsubClick = opts.sensor.onClick((ev) => {
    if (!lastEmitted.roaming || manualDrag) return
    const b = lastBounds ?? brain.snapshot().bounds
    if (ev.x >= b.x && ev.x <= b.x + b.width && ev.y >= b.y && ev.y <= b.y + b.height) return
    brain.setInput({ recentClick: { x: ev.x, y: ev.y, at: ev.ts } })
    syncFrame()
  })

  const unsubTyping = opts.sensor.onTyping((ev) => {
    brain.setInput({ recentTypingAt: ev.ts })
    if (stopped || manualDrag || !visible || !currentSettings.petCaretPeek || (currentSettings.petMode ?? 'roam') !== 'roam') {
      return
    }
    clearTypingPause()
    typingPauseTimer = setTimeout(() => void runTypingPeek(), TYPING_PEEK_DELAY_MS)
    typingPauseTimer.unref?.()
  })

  const unsubAfk = opts.afk.onChange((snap) => {
    brain.setInput({ asleep: snap.asleep })
    syncFrame()
    refreshTimers()
  })

  const unsubMood = opts.onMoodChange((snap) => {
    brain.setInput({ safetyLocked: isPoolLocked(snap) })
    syncFrame()
    refreshTimers()
  })

  refreshTimers()

  return {
    recall() {
      if (stopped) return
      const frame = brain.recall(now())
      emitFrame(frame.bounds, frame.state)
      if (frame.moving && visible && !manualDrag) startMotion()
      else stopMotion()
    },
    applySettings(s) {
      if (stopped) return
      currentSettings = s
      brain.setInput({
        mode: s.petMode ?? 'roam',
        caretPeek: Boolean(s.petCaretPeek)
      })
      syncTyping(s)
      syncFrame()
      refreshTimers()
    },
    setManualDrag(active) {
      manualDrag = active
      brain.setInput({ manualDrag: active })
      if (active) {
        stopMotion()
        stopThink()
        clearTypingPause()
        const snap = brain.snapshot()
        emitFrame(snap.bounds, snap.state)
      } else {
        syncFrame()
        refreshTimers()
      }
    },
    updateHomePool(pos) {
      brain.setInput({ homePool: pos })
      lastBounds = null
      syncFrame()
    },
    placeRoaming(pos) {
      if (stopped) return
      const frame = brain.placeAt(pos)
      lastBounds = null
      emitFrame(frame.bounds, frame.state)
    },
    setWorkAreas(workAreas) {
      brain.setInput({ workAreas })
      syncFrame()
    },
    setVisible(next) {
      visible = next
      if (!visible) {
        stopMotion()
        stopThink()
        clearTypingPause()
      } else {
        lastBounds = null
        syncFrame()
        refreshTimers()
      }
    },
    currentState() {
      return lastEmitted
    },
    stop() {
      if (stopped) return
      stopped = true
      if (graceTimer !== null) {
        clearTimeout(graceTimer)
        graceTimer = null
      }
      stopMotion()
      stopThink()
      clearTypingPause()
      unsubDrag()
      unsubClick()
      unsubTyping()
      unsubAfk()
      unsubMood()
      opts.sensor.setTypingEnabled(false)
    }
  }
}
