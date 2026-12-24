import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OttyMoodSnapshot } from '../../../shared/ottyMood'
import type { AfkSnapshot, AfkTracker } from '../afk'
import { createPetController } from '../controller'
import type { ClickEvent, DragEvent, PetSensor, PointerEvent, TypingEvent, WindowRect } from '../sensor'

function baseMood(over?: Partial<OttyMoodSnapshot>): OttyMoodSnapshot {
  return {
    mood: 'idle',
    paused: false,
    asleep: false,
    startled: false,
    feeding: false,
    munching: false,
    carried: false,
    safetyLocked: false,
    emote: null,
    ...over
  }
}

function makeHarness() {
  const ptrFns = new Set<(ev: PointerEvent) => void>()
  const clickFns = new Set<(ev: ClickEvent) => void>()
  const dragFns = new Set<(ev: DragEvent) => void>()
  const typingFns = new Set<(ev: TypingEvent) => void>()
  const afkFns = new Set<(snap: AfkSnapshot) => void>()
  const moodFns = new Set<(snap: OttyMoodSnapshot) => void>()

  let windows: WindowRect[] = [{ x: 100, y: 180, w: 900, h: 600, owner: 'Code', layer: 0 }]
  let caret: { x: number; y: number; h: number } | null = { x: 400, y: 400, h: 18 }
  let afkSnap: AfkSnapshot = { state: 'active', idleSeconds: 0, asleep: false, morning: false }
  let moodSnap = baseMood()
  let bubbleVisible = true
  let settings = { petMode: 'roam' as const, petCaretPeek: false, showBubble: true, workPaused: false }

  const setBounds = vi.fn()
  const send = vi.fn()
  const setTypingEnabled = vi.fn()
  const queryWindows = vi.fn(async () => windows)
  const queryCaret = vi.fn(async () => caret)

  const sensor: PetSensor = {
    onPointer: (fn) => (ptrFns.add(fn), () => ptrFns.delete(fn)),
    onClick: (fn) => (clickFns.add(fn), () => clickFns.delete(fn)),
    onDrag: (fn) => (dragFns.add(fn), () => dragFns.delete(fn)),
    onTyping: (fn) => (typingFns.add(fn), () => typingFns.delete(fn)),
    queryWindows,
    queryCaret,
    queryMoment: async () => null,
    onMoment: () => () => {},
    setTypingEnabled,
    usingHelper: () => true,
    stop: vi.fn()
  }

  const afk: AfkTracker = {
    snapshot: () => afkSnap,
    onChange: (fn) => (afkFns.add(fn), () => afkFns.delete(fn)),
    tick: () => afkSnap,
    stop: vi.fn()
  }

  const bubble = {
    isDestroyed: () => false,
    isVisible: () => bubbleVisible,
    setBounds,
    webContents: { isDestroyed: () => false, send }
  }

  return {
    sensor,
    afk,
    bubble,
    setBounds,
    send,
    setTypingEnabled,
    queryWindows,
    queryCaret,
    setWindows: (w: WindowRect[]) => (windows = w),
    setCaret: (c: { x: number; y: number; h: number } | null) => (caret = c),
    setVisible: (v: boolean) => (bubbleVisible = v),
    emitDrag: (ev: DragEvent) => dragFns.forEach((fn) => fn(ev)),
    emitClick: (ev: ClickEvent) => clickFns.forEach((fn) => fn(ev)),
    emitTyping: (ev: TypingEvent) => typingFns.forEach((fn) => fn(ev)),
    emitAfk: (snap: AfkSnapshot) => {
      afkSnap = snap
      afkFns.forEach((fn) => fn(snap))
    },
    emitMood: (snap: OttyMoodSnapshot) => {
      moodSnap = snap
      moodFns.forEach((fn) => fn(snap))
    },
    getController: (overrides?: Partial<Parameters<typeof createPetController>[0]>) =>
      createPetController({
        sensor,
        afk,
        getBubble: () => bubble as never,
        getSettings: () => settings,
        getDisplays: () => [{ x: 0, y: 0, width: 1440, height: 900 }],
        getHomePool: () => ({ x: 1280, y: 780 }),
        onMoodChange: (fn) => (moodFns.add(fn), () => moodFns.delete(fn)),
        initialMood: () => moodSnap,
        motionIntervalMs: 30,
        thinkIntervalMs: 1_000,
        launchGraceMs: 500,
        ...overrides
      })
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createPetController', () => {
  it('stays at 0 Hz motion while docked in pool and swims at 30 Hz on drag, then stops when docked', () => {
    const h = makeHarness()
    const ctrl = h.getController({ launchGraceMs: 10_000 })

    // Docked in pool: no motion interval ticks calling setBounds
    vi.advanceTimersByTime(500)
    expect(h.setBounds).not.toHaveBeenCalled()

    // Global file drag wakes swimming motion and emits roaming state
    h.emitDrag({ active: true, hasFiles: true, hasText: false, x: 400, y: 400, ts: Date.now() })
    expect(h.setBounds).toHaveBeenCalled()
    expect(h.send).toHaveBeenCalledWith('pet:state', expect.objectContaining({ roaming: true, posture: 'swimming' }))

    // End drag -> swims back and settles back in-pool, stopping motion timer
    h.emitDrag({ active: false, hasFiles: false, hasText: false, x: 400, y: 400, ts: Date.now() })
    vi.advanceTimersByTime(4_000)
    expect(ctrl.currentState()).toEqual({ posture: 'in-pool', facing: 'right', swimSpeed: 0, turn: 0, roaming: false })

    const callsAfterDock = h.setBounds.mock.calls.length
    vi.advanceTimersByTime(1_000)
    expect(h.setBounds).toHaveBeenCalledTimes(callsAfterDock)

    ctrl.stop()
  })

  it('runs think cadence after grace period, queries caret only when opted in, and supports click/recall/settings/hide', async () => {
    const h = makeHarness()
    const ctrl = h.getController({ launchGraceMs: 500, thinkIntervalMs: 1_000 })

    // Before grace finishes: no window/caret queries
    vi.advanceTimersByTime(400)
    expect(h.queryWindows).not.toHaveBeenCalled()

    // Grace passes + first think interval -> queries windows, NOT caret
    await vi.advanceTimersByTimeAsync(1_200)
    expect(h.queryWindows).toHaveBeenCalled()
    expect(h.queryCaret).not.toHaveBeenCalled()

    // Let Otty swim toward window perch; click near Otty while roaming triggers avoidance
    vi.advanceTimersByTime(60)
    expect(ctrl.currentState().roaming).toBe(true)
    h.emitTyping({ active: true, ts: Date.now() })
    h.emitClick({ x: 800, y: 120, ts: Date.now() })

    // Enable caret peek -> enables typing helper & queries caret on next think
    ctrl.applySettings({ petMode: 'roam', petCaretPeek: true, showBubble: true, workPaused: false })
    expect(h.setTypingEnabled).toHaveBeenLastCalledWith(true)
    await vi.advanceTimersByTimeAsync(1_100)
    expect(h.queryCaret).toHaveBeenCalled()

    // Manual drag pauses movement & updates home pool
    ctrl.setManualDrag(true)
    ctrl.updateHomePool({ x: 1100, y: 720 })
    ctrl.setManualDrag(false)

    // Recall swims home; mode='pool' returns to pool and disables typing monitor
    ctrl.recall()
    ctrl.applySettings({ petMode: 'pool', petCaretPeek: true, showBubble: true, workPaused: false })
    expect(h.setTypingEnabled).toHaveBeenLastCalledWith(false)

    // Mood safetyLock & AFK transitions do not throw and pause think timer
    h.emitMood(baseMood({ safetyLocked: true }))
    h.emitAfk({ state: 'sleep', idleSeconds: 400, asleep: true, morning: false })

    // Hide pauses all timers cleanly
    h.setVisible(false)
    ctrl.setVisible(false)
    ctrl.setWorkAreas([{ x: 0, y: 0, width: 1280, height: 800 }])
    h.setVisible(true)
    ctrl.setVisible(true)

    ctrl.stop()
    // Repeated stop & post-stop calls are safe no-ops
    ctrl.stop()
    ctrl.recall()
    ctrl.applySettings({ petMode: 'roam', petCaretPeek: true, showBubble: true, workPaused: false })
    expect(h.setTypingEnabled).toHaveBeenLastCalledWith(false)
  })

  it('keeps roaming Otty perched when carried or clicked on its own bounds, and triggers caret peek after a typing pause', async () => {
    const h = makeHarness()
    const ctrl = h.getController({ launchGraceMs: 100, thinkIntervalMs: 5_000 })

    // Enable caret peek and let think() perch Otty on the window
    ctrl.applySettings({ petMode: 'roam', petCaretPeek: true, showBubble: true, workPaused: false })
    await vi.advanceTimersByTimeAsync(5_100)
    vi.advanceTimersByTime(2_500)
    expect(ctrl.currentState().roaming).toBe(true)

    // Typing emits a typing event, then after ~1.35s pause queries caret and swims to peek without waiting for 5s think
    h.queryCaret.mockClear()
    h.setCaret({ x: 350, y: 350, h: 18 })
    h.emitTyping({ active: true, ts: Date.now() })
    await vi.advanceTimersByTimeAsync(1_400)
    expect(h.queryCaret).toHaveBeenCalled()
    expect(ctrl.currentState().posture).toBe('swimming')
    vi.advanceTimersByTime(2_000)
    expect(ctrl.currentState().posture).toBe('peeking')

    // Carried mood (safetyLocked: true, carried: true) keeps Otty roaming instead of docking in pool
    h.emitMood(baseMood({ carried: true, safetyLocked: true, mood: 'caught' }))
    expect(ctrl.currentState().roaming).toBe(true)
    h.emitMood(baseMood())

    // Dragging & dropping roaming Otty via placeRoaming() keeps Otty perched at the dropped position
    ctrl.setManualDrag(true)
    ctrl.placeRoaming({ x: 500, y: 420 })
    ctrl.setManualDrag(false)
    expect(ctrl.currentState().posture).toBe('perched')
    expect(ctrl.currentState().roaming).toBe(true)
    expect(h.setBounds).toHaveBeenLastCalledWith({ x: 500, y: 420, width: 144, height: 112 }, false)

    // Clicking inside Otty's own bounds (500..644, 420..532) does NOT trigger click-avoidance dodge
    h.emitClick({ x: 560, y: 470, ts: Date.now() })
    expect(ctrl.currentState().posture).toBe('perched')

    // Clicking just outside Otty's bounds (within 110px of center 572,476) DOES dodge
    h.emitClick({ x: 660, y: 476, ts: Date.now() })
    expect(ctrl.currentState().posture).toBe('swimming')

    ctrl.stop()
  })

  it('brings the pool and Otty back when their display is unplugged', () => {
    const h = makeHarness()
    const ctrl = h.getController({ getHomePool: () => ({ x: 3000, y: 700 }) })
    // What `index.ts` does on `display-removed`.
    ctrl.setWorkAreas([{ x: 0, y: 0, width: 1440, height: 900 }])
    ctrl.updateHomePool({ x: 1280, y: 700 })
    ctrl.recall()
    vi.advanceTimersByTime(20_000)
    expect(h.setBounds.mock.lastCall![0]).toMatchObject({ x: 1280, y: 700 })
    ctrl.stop()
  })
})
