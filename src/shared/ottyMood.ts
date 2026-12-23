// Otty's shared mood arbiter and tickle detector. Pure state machines with zero Electron imports so main, renderer,
// and unit tests agree on priority, emote cooldowns, and budgets.

export type RigMood =
  | 'idle'
  | 'thinking'
  | 'happy'
  | 'oops'
  | 'sleepy'
  | 'hungry'
  | 'munch'
  | 'caught'
  | 'working'
  | 'waiting'

export type RigEmote =
  | 'heart'
  | 'laugh'
  | 'aha'
  | 'curious'
  | 'frustrated'
  | 'celebrate'
  | 'eat'
  | 'drink'
  | 'tickle'
  | 'music'
  | 'shy'
  | 'sweat'

export type OttyEmoteEvent = { id: number; name: RigEmote }

export type OttyMoodSnapshot = {
  mood: RigMood
  paused: boolean
  asleep: boolean
  startled: boolean
  feeding: boolean
  munching: boolean
  carried: boolean
  safetyLocked: boolean
  emote: OttyEmoteEvent | null
}

export type PetInteraction =
  | 'pat'
  | 'tickle'
  | 'poke'
  | 'feed-over'
  | 'feed-leave'
  | 'feed-drop'
  | 'carry-start'
  | 'carry-end'
  | 'greet'
  | 'listen'

export type OttySignal =
  | { kind: 'turn-start' }
  | { kind: 'turn-done'; slow?: boolean }
  | { kind: 'turn-error' }
  | { kind: 'turn-reset' }
  | { kind: 'turn-load'; streaming: boolean }
  | { kind: 'activity'; waiting: boolean; working: boolean; completed?: boolean; failed?: boolean }
  | { kind: 'paused'; on: boolean }
  | { kind: 'beside'; on: boolean }
  | { kind: 'afk'; asleep: boolean; morning?: boolean }
  | { kind: 'drag-global'; active: boolean }
  | { kind: 'capture' }
  | { kind: 'pebble-kept' }
  | { kind: 'tool-failed' }
  | { kind: 'celebrate-end' }
  | { kind: 'munch-end' }
  | { kind: 'startle-end' }
  | { kind: 'interact'; action: PetInteraction }

export interface MoodArbiter {
  signal(s: OttySignal): OttyMoodSnapshot
  snapshot(): OttyMoodSnapshot
}

export interface TickleDetector {
  move(x: number): boolean
  reset(): void
}

const HOUR_MS = 3_600_000
const TICKLE_WINDOW_MS = 10_000
const DEFAULT_HOURLY_BUDGET = 24

const EMOTE_COOLDOWNS: Record<RigEmote, number> = {
  heart: 15_000,
  celebrate: 30_000,
  aha: 20_000,
  frustrated: 45_000,
  curious: 25_000,
  tickle: 6_000,
  eat: 5_000,
  shy: 20_000,
  sweat: 30_000,
  laugh: 20_000,
  drink: 60_000,
  music: 60_000
}

/**
 * Pure mood and emote arbiter for Otty. Resolves competing state signals by priority and gates emotes by safety
 * lock, sleep, per-emote cooldowns, and a rolling hourly budget for ambient triggers.
 */
export function createMoodArbiter(opts?: { now?: () => number; hourlyBudget?: number }): MoodArbiter {
  const now = opts?.now ?? (() => Date.now())
  const hourlyBudget = opts?.hourlyBudget ?? DEFAULT_HOURLY_BUDGET

  let paused = false
  let waiting = false
  let munching = false
  let localFeeding = false
  let dragGlobal = false
  let carried = false
  let turnThinking = false
  let jobWorking = false
  let besideOn = false
  let startled = false
  let asleep = false
  let celebrateFace: 'happy' | 'oops' | null = null

  let turnStreak = 0
  let toolFailStreak = 0
  let patIndex = 0
  let lastTickleAt = -Infinity
  let greetedOn = ''
  let nextEmoteId = 1
  const lastEmoteAt: Partial<Record<RigEmote, number>> = {}
  let hourlyTimes: number[] = []

  const isSafetyLocked = (): boolean => paused || waiting || carried

  const computeMood = (feeding: boolean): RigMood => {
    if (paused) return 'sleepy'
    if (waiting) return 'waiting'
    if (munching) return 'munch'
    if (feeding) return 'hungry'
    if (carried) return 'caught'
    if (turnThinking) return 'thinking'
    if (jobWorking || besideOn) return 'working'
    if (startled) return 'oops'
    if (asleep) return 'sleepy'
    if (celebrateFace) return celebrateFace
    return 'idle'
  }

  const tryEmit = (name: RigEmote, direct = false): OttyEmoteEvent | null => {
    if (isSafetyLocked() || asleep) return null
    const t = now()
    const prev = lastEmoteAt[name]
    if (prev !== undefined && t - prev < EMOTE_COOLDOWNS[name]) return null
    if (!direct) {
      hourlyTimes = hourlyTimes.filter((ts) => t - ts < HOUR_MS)
      if (hourlyTimes.length >= hourlyBudget) return null
      hourlyTimes.push(t)
    }
    lastEmoteAt[name] = t
    return { id: nextEmoteId++, name }
  }

  const handleInteract = (action: PetInteraction): OttyEmoteEvent | null => {
    switch (action) {
      case 'feed-over':
        localFeeding = true
        return null
      case 'feed-leave':
        localFeeding = false
        return null
      case 'feed-drop':
        localFeeding = false
        munching = true
        return tryEmit('eat', true)
      case 'carry-start':
        carried = true
        return null
      case 'carry-end':
        carried = false
        return null
      // Otty is seen on a screen (D-103): one wave a day. The rig has no wave, so it's the heart.
      case 'greet': {
        const day = new Date(now()).toDateString()
        if (day === greetedOn) return null
        const emote = tryEmit('heart', true)
        if (emote) greetedOn = day
        return emote
      }
      // The user started typing: the rig's head tilt.
      case 'listen':
        return tryEmit('curious', true)
      case 'pat': {
        if (asleep) {
          asleep = false
          startled = true
          return null
        }
        const name: RigEmote = patIndex % 2 === 0 ? 'heart' : 'shy'
        const emote = tryEmit(name, true)
        if (emote) patIndex += 1
        return emote
      }
      case 'tickle': {
        const t = now()
        const withinWindow = t - lastTickleAt <= TICKLE_WINDOW_MS
        const emote = withinWindow ? (tryEmit('laugh', true) ?? tryEmit('tickle', true)) : tryEmit('tickle', true)
        if (emote) lastTickleAt = t
        return emote
      }
      case 'poke': {
        if (asleep) {
          asleep = false
          startled = true
          return null
        }
        return tryEmit('curious', true)
      }
    }
  }

  const handleSignal = (s: OttySignal): OttyEmoteEvent | null => {
    switch (s.kind) {
      case 'turn-start':
        turnThinking = true
        celebrateFace = null
        return null
      case 'turn-done': {
        turnThinking = false
        toolFailStreak = 0
        celebrateFace = 'happy'
        turnStreak += 1
        if (turnStreak >= 3) {
          const music = tryEmit('music')
          if (music) {
            turnStreak = 0
            return music
          }
        }
        return tryEmit(s.slow ? 'aha' : 'heart')
      }
      case 'turn-error':
        turnThinking = false
        turnStreak = 0
        celebrateFace = 'oops'
        return tryEmit('sweat')
      case 'turn-reset':
        turnThinking = false
        celebrateFace = null
        toolFailStreak = 0
        return null
      case 'turn-load':
        turnThinking = s.streaming
        celebrateFace = null
        return null
      case 'activity':
        waiting = s.waiting
        jobWorking = s.working
        if (s.completed) return s.waiting ? null : tryEmit('celebrate')
        if (s.failed) return tryEmit('sweat')
        return null
      case 'paused':
        paused = s.on
        return null
      case 'beside':
        besideOn = s.on
        return null
      case 'afk': {
        if (s.asleep) {
          asleep = true
          startled = false
          return null
        }
        const wasAsleep = asleep
        asleep = false
        return wasAsleep ? tryEmit(s.morning ? 'drink' : 'curious') : null
      }
      case 'drag-global':
        dragGlobal = s.active
        return null
      case 'capture':
        return tryEmit('curious')
      case 'pebble-kept':
        return tryEmit('heart')
      case 'tool-failed':
        toolFailStreak += 1
        return tryEmit(toolFailStreak >= 2 ? 'frustrated' : 'sweat')
      case 'celebrate-end':
        celebrateFace = null
        return null
      case 'munch-end':
        munching = false
        return null
      case 'startle-end':
        startled = false
        return null
      case 'interact':
        return handleInteract(s.action)
    }
  }

  const buildSnapshot = (emote: OttyEmoteEvent | null = null): OttyMoodSnapshot => {
    const feeding = localFeeding || dragGlobal
    return {
      mood: computeMood(feeding),
      paused,
      asleep,
      startled,
      feeding,
      munching,
      carried,
      safetyLocked: isSafetyLocked(),
      emote
    }
  }

  return {
    signal(s) {
      return buildSnapshot(handleSignal(s))
    },
    snapshot() {
      return buildSnapshot(null)
    }
  }
}

const TICKLE_JITTER_PX = 3
const TICKLE_DEBOUNCE_MS = 1000

/**
 * Detects rapid back-and-forth horizontal pointer motion (tickling), ignoring sub-threshold jitter and debouncing
 * for 1000ms after each trigger.
 */
export function createTickleDetector(opts?: { now?: () => number; windowMs?: number; reversals?: number }): TickleDetector {
  const now = opts?.now ?? (() => Date.now())
  const windowMs = opts?.windowMs ?? 700
  const reversalsNeeded = opts?.reversals ?? 4

  let lastX: number | null = null
  let lastDir: -1 | 0 | 1 = 0
  let reversalTimes: number[] = []
  let cooldownUntil = -Infinity

  const clearTracking = (): void => {
    lastX = null
    lastDir = 0
    reversalTimes = []
  }

  return {
    move(x) {
      const t = now()
      if (t < cooldownUntil) return false
      if (lastX === null) {
        lastX = x
        return false
      }
      const dx = x - lastX
      if (Math.abs(dx) < TICKLE_JITTER_PX) return false
      lastX = x
      const dir: -1 | 1 = dx > 0 ? 1 : -1
      if (lastDir !== 0 && dir !== lastDir) {
        reversalTimes = reversalTimes.filter((ts) => t - ts <= windowMs)
        reversalTimes.push(t)
        if (reversalTimes.length >= reversalsNeeded) {
          clearTracking()
          cooldownUntil = t + TICKLE_DEBOUNCE_MS
          return true
        }
      }
      lastDir = dir
      return false
    },
    reset() {
      clearTracking()
      cooldownUntil = -Infinity
    }
  }
}
