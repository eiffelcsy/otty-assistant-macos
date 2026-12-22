import { powerMonitor as electronPowerMonitor } from 'electron'

export type AfkState = 'active' | 'drowse' | 'sleep' | 'deepSleep'

export type AfkSnapshot = {
  state: AfkState
  idleSeconds: number
  asleep: boolean
  morning: boolean
}

export interface AfkTracker {
  snapshot(): AfkSnapshot
  onChange(fn: (snap: AfkSnapshot) => void): () => void
  tick(): AfkSnapshot
  stop(): void
}

export interface AfkPowerMonitor {
  on(event: 'suspend' | 'resume' | 'lock-screen' | 'unlock-screen', listener: () => void): unknown
  off(event: 'suspend' | 'resume' | 'lock-screen' | 'unlock-screen', listener: () => void): unknown
}

export interface AfkTrackerOptions {
  getSystemIdleTime?: () => number
  powerMonitor?: AfkPowerMonitor
  now?: () => Date
  activePollMs?: number
  sleepPollMs?: number
}

const DROWSE_THRESHOLD_S = 120
const SLEEP_THRESHOLD_S = 300
const DEEP_SLEEP_THRESHOLD_S = 900
const MORNING_MIN_SLEEP_MS = 4 * 60 * 60 * 1_000
const MORNING_START_HOUR = 5
const MORNING_END_HOUR = 10
const DEFAULT_ACTIVE_POLL_MS = 5_000
const DEFAULT_SLEEP_POLL_MS = 30_000

function stateForIdle(idleSeconds: number): AfkState {
  if (idleSeconds >= DEEP_SLEEP_THRESHOLD_S) return 'deepSleep'
  if (idleSeconds >= SLEEP_THRESHOLD_S) return 'sleep'
  if (idleSeconds >= DROWSE_THRESHOLD_S) return 'drowse'
  return 'active'
}

/**
 * Tracks user idle state (`active` / `drowse` / `sleep` / `deepSleep`) and system sleep/lock transitions,
 * using adaptive polling intervals and detecting morning wake transitions after >= 4h away.
 */
export function createAfkTracker(opts?: AfkTrackerOptions): AfkTracker {
  const getSystemIdleTime = opts?.getSystemIdleTime ?? (() => electronPowerMonitor.getSystemIdleTime())
  const pm = opts?.powerMonitor ?? electronPowerMonitor
  const now = opts?.now ?? (() => new Date())
  const activePollMs = opts?.activePollMs ?? DEFAULT_ACTIVE_POLL_MS
  const sleepPollMs = opts?.sleepPollMs ?? DEFAULT_SLEEP_POLL_MS

  const listeners = new Set<(snap: AfkSnapshot) => void>()

  let suspended = false
  let locked = false
  let stopped = false
  let sleepStartedAt: number | null = null
  let pollTimer: ReturnType<typeof setTimeout> | null = null

  const isSuspendedOrLocked = (): boolean => suspended || locked

  const computeSnapshot = (prev: AfkSnapshot | null): AfkSnapshot => {
    const idleSeconds = Math.max(0, getSystemIdleTime())
    const suspendedOrLocked = isSuspendedOrLocked()
    const state: AfkState = suspendedOrLocked ? 'sleep' : stateForIdle(idleSeconds)
    const asleep = state === 'sleep' || state === 'deepSleep' || suspendedOrLocked

    const currentDate = now()
    const currentMs = currentDate.getTime()
    let morning = false

    if (asleep) {
      if (sleepStartedAt === null) {
        sleepStartedAt = prev === null && !suspendedOrLocked
          ? currentMs - Math.max(0, idleSeconds - SLEEP_THRESHOLD_S) * 1_000
          : currentMs
      }
    } else {
      if (prev?.asleep && sleepStartedAt !== null) {
        const asleepMs = currentMs - sleepStartedAt
        const hour = currentDate.getHours()
        morning = asleepMs >= MORNING_MIN_SLEEP_MS && hour >= MORNING_START_HOUR && hour <= MORNING_END_HOUR
      }
      sleepStartedAt = null
    }

    return { state, idleSeconds, asleep, morning }
  }

  let current: AfkSnapshot = computeSnapshot(null)

  const scheduleNext = (): void => {
    if (pollTimer !== null) clearTimeout(pollTimer)
    const delay = current.state === 'deepSleep' || isSuspendedOrLocked() ? sleepPollMs : activePollMs
    pollTimer = setTimeout(() => {
      pollTimer = null
      tick()
    }, delay)
    pollTimer.unref?.()
  }

  const notifyIfChanged = (prev: AfkSnapshot, next: AfkSnapshot): void => {
    if (prev.state === next.state && prev.asleep === next.asleep && prev.morning === next.morning) return
    const copy = { ...next }
    for (const fn of Array.from(listeners)) fn(copy)
  }

  const tick = (): AfkSnapshot => {
    if (stopped) return { ...current }
    const prev = current
    const next = computeSnapshot(prev)
    current = next
    scheduleNext()
    notifyIfChanged(prev, next)
    return { ...next }
  }

  const onSuspend = (): void => {
    suspended = true
    tick()
  }

  const onResume = (): void => {
    suspended = false
    tick()
  }

  const onLockScreen = (): void => {
    locked = true
    tick()
  }

  const onUnlockScreen = (): void => {
    locked = false
    tick()
  }

  pm.on('suspend', onSuspend)
  pm.on('resume', onResume)
  pm.on('lock-screen', onLockScreen)
  pm.on('unlock-screen', onUnlockScreen)

  scheduleNext()

  return {
    snapshot() {
      return { ...current }
    },
    onChange(fn) {
      if (stopped) return () => {}
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    tick,
    stop() {
      if (stopped) return
      stopped = true
      if (pollTimer !== null) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
      pm.off('suspend', onSuspend)
      pm.off('resume', onResume)
      pm.off('lock-screen', onLockScreen)
      pm.off('unlock-screen', onUnlockScreen)
      listeners.clear()
    }
  }
}
