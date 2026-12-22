import { EventEmitter } from 'events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMock = vi.hoisted(async () => {
  const { EventEmitter: Emitter } = await import('events')
  const pm = new Emitter() as EventEmitter & { getSystemIdleTime: ReturnType<typeof vi.fn> }
  pm.getSystemIdleTime = vi.fn(() => 0)
  return { powerMonitor: pm }
})

vi.mock('electron', () => electronMock)

const { powerMonitor: mockElectronPm } = await electronMock

import { createAfkTracker, type AfkSnapshot } from '../afk'

class MockPowerMonitor extends EventEmitter {}

beforeEach(() => {
  vi.useFakeTimers()
  mockElectronPm.removeAllListeners()
  mockElectronPm.getSystemIdleTime.mockReset()
  mockElectronPm.getSystemIdleTime.mockReturnValue(0)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('createAfkTracker', () => {
  it('maps idle thresholds to active, drowse, sleep, and deepSleep and notifies only on state/asleep/morning changes', () => {
    let idleSeconds = 0
    const pm = new MockPowerMonitor()
    const tracker = createAfkTracker({
      getSystemIdleTime: () => idleSeconds,
      powerMonitor: pm
    })

    const changes: AfkSnapshot[] = []
    const unsub = tracker.onChange((s) => changes.push(s))

    expect(tracker.snapshot()).toEqual({ state: 'active', idleSeconds: 0, asleep: false, morning: false })

    // Idle increases within active -> no notification
    idleSeconds = 119
    expect(tracker.tick()).toEqual({ state: 'active', idleSeconds: 119, asleep: false, morning: false })
    expect(changes).toHaveLength(0)

    // Crosses into drowse (>= 120s)
    idleSeconds = 120
    expect(tracker.tick()).toEqual({ state: 'drowse', idleSeconds: 120, asleep: false, morning: false })
    expect(changes).toHaveLength(1)

    idleSeconds = 299
    expect(tracker.tick().state).toBe('drowse')
    expect(changes).toHaveLength(1)

    // Crosses into sleep (>= 300s)
    idleSeconds = 300
    expect(tracker.tick()).toEqual({ state: 'sleep', idleSeconds: 300, asleep: true, morning: false })
    expect(changes).toHaveLength(2)

    idleSeconds = 899
    expect(tracker.tick().state).toBe('sleep')

    // Crosses into deepSleep (>= 900s)
    idleSeconds = 900
    expect(tracker.tick()).toEqual({ state: 'deepSleep', idleSeconds: 900, asleep: true, morning: false })
    expect(changes).toHaveLength(3)

    // Unsubscribing stops notifications
    unsub()
    idleSeconds = 0
    tracker.tick()
    expect(changes).toHaveLength(3)

    tracker.stop()
  })

  it('uses adaptive polling (5s active/drowse/sleep, 30s deepSleep/suspended)', () => {
    let idleSeconds = 0
    const getIdle = vi.fn(() => idleSeconds)
    const pm = new MockPowerMonitor()

    const tracker = createAfkTracker({
      getSystemIdleTime: getIdle,
      powerMonitor: pm,
      activePollMs: 5_000,
      sleepPollMs: 30_000
    })

    expect(getIdle).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(5_000)
    expect(getIdle).toHaveBeenCalledTimes(2)

    // Enter deepSleep -> next timer uses 30s
    idleSeconds = 900
    vi.advanceTimersByTime(5_000)
    expect(getIdle).toHaveBeenCalledTimes(3)
    expect(tracker.snapshot().state).toBe('deepSleep')

    vi.advanceTimersByTime(29_999)
    expect(getIdle).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(1)
    expect(getIdle).toHaveBeenCalledTimes(4)

    // Wake back to active -> returns to 5s polling
    idleSeconds = 0
    tracker.tick()
    getIdle.mockClear()
    vi.advanceTimersByTime(5_000)
    expect(getIdle).toHaveBeenCalledTimes(1)

    // Suspend -> switches to 30s polling immediately
    pm.emit('suspend')
    expect(tracker.snapshot()).toEqual({ state: 'sleep', idleSeconds: 0, asleep: true, morning: false })
    getIdle.mockClear()
    vi.advanceTimersByTime(29_999)
    expect(getIdle).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(getIdle).toHaveBeenCalledTimes(1)

    tracker.stop()
  })

  it('handles suspend/resume and lock-screen/unlock-screen transitions', () => {
    const pm = new MockPowerMonitor()
    const tracker = createAfkTracker({
      getSystemIdleTime: () => 0,
      powerMonitor: pm
    })

    const changes: AfkSnapshot[] = []
    tracker.onChange((s) => changes.push(s))

    pm.emit('lock-screen')
    expect(tracker.snapshot().asleep).toBe(true)
    expect(tracker.snapshot().state).toBe('sleep')
    expect(changes).toHaveLength(1)

    // Suspend while already locked keeps asleep without duplicate change
    pm.emit('suspend')
    expect(changes).toHaveLength(1)

    // Resume while still locked stays asleep
    pm.emit('resume')
    expect(tracker.snapshot().asleep).toBe(true)
    expect(changes).toHaveLength(1)

    // Unlock wakes up
    pm.emit('unlock-screen')
    expect(tracker.snapshot().asleep).toBe(false)
    expect(tracker.snapshot().state).toBe('active')
    expect(changes).toHaveLength(2)

    tracker.stop()
  })

  it('sets morning=true once on wake after >= 4h asleep between 05:00 and 10:59 local time', () => {
    let nowMs = new Date(2026, 5, 1, 1, 0, 0).getTime() // 01:00 local
    let idleSeconds = 0
    const pm = new MockPowerMonitor()

    const tracker = createAfkTracker({
      getSystemIdleTime: () => idleSeconds,
      powerMonitor: pm,
      now: () => new Date(nowMs)
    })

    const changes: AfkSnapshot[] = []
    tracker.onChange((s) => changes.push(s))

    // Suspend at 01:00, resume 6 hours later at 07:00
    pm.emit('suspend')
    nowMs = new Date(2026, 5, 1, 7, 0, 0).getTime()
    pm.emit('resume')

    expect(tracker.snapshot()).toEqual({ state: 'active', idleSeconds: 0, asleep: false, morning: true })
    expect(changes.at(-1)?.morning).toBe(true)

    // Next tick clears morning back to false
    expect(tracker.tick()).toEqual({ state: 'active', idleSeconds: 0, asleep: false, morning: false })

    // Natural idle wake at 05:00 after exactly 4h asleep -> morning: true
    nowMs = new Date(2026, 5, 2, 1, 0, 0).getTime()
    idleSeconds = 300
    tracker.tick()
    nowMs += 4 * 60 * 60 * 1_000 // 05:00
    idleSeconds = 0
    expect(tracker.tick().morning).toBe(true)
    expect(tracker.tick().morning).toBe(false)

    // Boundary: hour 10 -> morning: true; hour 11 -> morning: false; hour 4 -> morning: false
    nowMs = new Date(2026, 5, 3, 5, 0, 0).getTime()
    pm.emit('suspend')
    nowMs = new Date(2026, 5, 3, 10, 59, 0).getTime()
    pm.emit('resume')
    expect(tracker.snapshot().morning).toBe(true)
    tracker.tick()

    nowMs = new Date(2026, 5, 4, 6, 0, 0).getTime()
    pm.emit('suspend')
    nowMs = new Date(2026, 5, 4, 11, 0, 0).getTime()
    pm.emit('resume')
    expect(tracker.snapshot().morning).toBe(false)

    nowMs = new Date(2026, 5, 5, 0, 0, 0).getTime()
    pm.emit('suspend')
    nowMs = new Date(2026, 5, 5, 4, 59, 0).getTime()
    pm.emit('resume')
    expect(tracker.snapshot().morning).toBe(false)

    // Under 4 hours -> morning: false
    nowMs = new Date(2026, 5, 6, 3, 0, 1).getTime()
    pm.emit('suspend')
    nowMs = new Date(2026, 5, 6, 7, 0, 0).getTime() // 3h59m59s
    pm.emit('resume')
    expect(tracker.snapshot().morning).toBe(false)

    tracker.stop()
  })

  it('computes morning accurately when tracker starts already asleep and cleans up on stop', () => {
    let nowMs = new Date(2026, 5, 1, 7, 30, 0).getTime()
    let idleSeconds = 5 * 60 * 60 // already idle 5h

    // Uses default Electron powerMonitor
    mockElectronPm.getSystemIdleTime.mockImplementation(() => idleSeconds)
    const tracker = createAfkTracker({ now: () => new Date(nowMs) })
    expect(tracker.snapshot().asleep).toBe(true)

    idleSeconds = 0
    expect(tracker.tick().morning).toBe(true)

    tracker.stop()
    tracker.stop() // idempotent
    expect(mockElectronPm.listenerCount('suspend')).toBe(0)
    expect(mockElectronPm.listenerCount('resume')).toBe(0)
    expect(mockElectronPm.listenerCount('lock-screen')).toBe(0)
    expect(mockElectronPm.listenerCount('unlock-screen')).toBe(0)

    // Subscribing and ticking after stop are safe no-ops
    const postUnsub = tracker.onChange(vi.fn())
    postUnsub()
    idleSeconds = 500
    expect(tracker.tick().asleep).toBe(false)
    mockElectronPm.emit('suspend')
    expect(tracker.snapshot().asleep).toBe(false)
  })

  it('handles stop() called from inside an onChange listener during timer tick', () => {
    let idleSeconds = 0
    const pm = new MockPowerMonitor()
    const tracker = createAfkTracker({
      getSystemIdleTime: () => idleSeconds,
      powerMonitor: pm
    })
    tracker.onChange(() => tracker.stop())
    idleSeconds = 120
    vi.advanceTimersByTime(5_000)
    expect(tracker.snapshot().state).toBe('drowse')
    // Calling tick after stop inside listener returns snapshot cleanly
    idleSeconds = 0
    expect(tracker.tick().state).toBe('drowse')
  })
})
