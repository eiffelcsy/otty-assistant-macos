import { describe, expect, it } from 'vitest'
import { createMoodArbiter, createTickleDetector } from '../ottyMood'

const clock = (start = 1_000_000) => {
  let t = start
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms
    }
  }
}

describe('createMoodArbiter', () => {
  it('starts idle with no flags and works with default options', () => {
    const arbiter = createMoodArbiter()
    expect(arbiter.snapshot()).toEqual({
      mood: 'idle',
      paused: false,
      asleep: false,
      startled: false,
      feeding: false,
      munching: false,
      carried: false,
      safetyLocked: false,
      emote: null
    })
    expect(arbiter.signal({ kind: 'capture' }).emote).toEqual({ id: 1, name: 'curious' })
  })

  it('resolves mood priority strictly from paused down to idle', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    // Turn on every mood layer from lowest to highest, checking each step wins.
    expect(a.signal({ kind: 'turn-error' }).mood).toBe('oops')
    expect(a.signal({ kind: 'turn-done' }).mood).toBe('happy')
    expect(a.signal({ kind: 'afk', asleep: true }).mood).toBe('sleepy')
    // Startled overrides asleep; pat while asleep wakes into startled.
    expect(a.signal({ kind: 'interact', action: 'pat' }).mood).toBe('oops')
    expect(a.signal({ kind: 'activity', waiting: false, working: true }).mood).toBe('working')
    expect(a.signal({ kind: 'turn-start' }).mood).toBe('thinking')
    expect(a.signal({ kind: 'interact', action: 'carry-start' }).mood).toBe('caught')
    expect(a.signal({ kind: 'interact', action: 'feed-over' }).mood).toBe('hungry')
    expect(a.signal({ kind: 'interact', action: 'feed-drop' }).mood).toBe('munch')
    expect(a.signal({ kind: 'activity', waiting: true, working: true }).mood).toBe('waiting')
    expect(a.signal({ kind: 'paused', on: true }).mood).toBe('sleepy')

    // Unwind layers from highest to lowest.
    expect(a.signal({ kind: 'paused', on: false }).mood).toBe('waiting')
    expect(a.signal({ kind: 'activity', waiting: false, working: true }).mood).toBe('munch')
    expect(a.signal({ kind: 'munch-end' }).mood).toBe('caught')
    expect(a.signal({ kind: 'drag-global', active: true }).mood).toBe('hungry')
    expect(a.signal({ kind: 'drag-global', active: false }).mood).toBe('caught')
    expect(a.signal({ kind: 'interact', action: 'carry-end' }).mood).toBe('thinking')
    expect(a.signal({ kind: 'turn-reset' }).mood).toBe('working')
    // Working beside the user (D-96) looks the same as working on something.
    expect(a.signal({ kind: 'beside', on: true }).mood).toBe('working')
    expect(a.signal({ kind: 'activity', waiting: false, working: false }).mood).toBe('working')
    expect(a.signal({ kind: 'beside', on: false }).mood).toBe('oops')
    expect(a.signal({ kind: 'startle-end' }).mood).toBe('idle')

    // Asleep vs happy/oops celebrateFace priority
    a.signal({ kind: 'turn-done' })
    expect(a.snapshot().mood).toBe('happy')
    expect(a.signal({ kind: 'afk', asleep: true }).mood).toBe('sleepy')
    expect(a.signal({ kind: 'afk', asleep: false }).mood).toBe('happy')
    expect(a.signal({ kind: 'turn-error' }).mood).toBe('oops')
  })

  it('sets feeding from local feed-over/leave and global drag, and clears celebrateFace', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    expect(a.signal({ kind: 'interact', action: 'feed-over' }).feeding).toBe(true)
    expect(a.signal({ kind: 'interact', action: 'feed-leave' }).feeding).toBe(false)

    a.signal({ kind: 'turn-done' })
    expect(a.snapshot().mood).toBe('happy')
    expect(a.signal({ kind: 'celebrate-end' }).mood).toBe('idle')

    expect(a.signal({ kind: 'turn-load', streaming: true }).mood).toBe('thinking')
    expect(a.signal({ kind: 'turn-load', streaming: false }).mood).toBe('idle')
  })

  it('sets safetyLocked on paused, waiting, and carried and suppresses all emotes', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    a.signal({ kind: 'paused', on: true })
    expect(a.snapshot().safetyLocked).toBe(true)
    expect(a.signal({ kind: 'capture' }).emote).toBeNull()
    expect(a.signal({ kind: 'interact', action: 'pat' }).emote).toBeNull()
    a.signal({ kind: 'paused', on: false })

    a.signal({ kind: 'activity', waiting: true, working: false, completed: true })
    expect(a.snapshot().safetyLocked).toBe(true)
    expect(a.signal({ kind: 'pebble-kept' }).emote).toBeNull()
    a.signal({ kind: 'activity', waiting: false, working: false })

    a.signal({ kind: 'interact', action: 'carry-start' })
    expect(a.snapshot().safetyLocked).toBe(true)
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote).toBeNull()
    a.signal({ kind: 'interact', action: 'carry-end' })
    expect(a.snapshot().safetyLocked).toBe(false)
  })

  it('only returns newly emitted emote on signal() and keeps snapshot() emote null', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    const first = a.signal({ kind: 'capture' })
    expect(first.emote).toEqual({ id: 1, name: 'curious' })
    expect(a.snapshot().emote).toBeNull()

    const next = a.signal({ kind: 'turn-start' })
    expect(next.emote).toBeNull()

    c.advance(30_000)
    const second = a.signal({ kind: 'pebble-kept' })
    expect(second.emote).toEqual({ id: 2, name: 'heart' })
    expect(a.snapshot().emote).toBeNull()
  })

  it('handles turn-done streaks, music cooldown fallback, slow turns, and turn-error', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    // Turn 1 -> heart
    expect(a.signal({ kind: 'turn-done' }).emote?.name).toBe('heart')
    c.advance(16_000)
    // Turn 2 (slow) -> aha
    expect(a.signal({ kind: 'turn-done', slow: true }).emote?.name).toBe('aha')
    c.advance(21_000)
    // Turn 3 -> music, resets streak
    expect(a.signal({ kind: 'turn-done' }).emote?.name).toBe('music')

    // Complete 3 fast turns before music's 60s cooldown expires -> falls back to heart/aha
    c.advance(16_000)
    expect(a.signal({ kind: 'turn-done' }).emote?.name).toBe('heart')
    c.advance(16_000)
    expect(a.signal({ kind: 'turn-done' }).emote?.name).toBe('heart')
    c.advance(21_000) // total 53s since music -> still on 60s cooldown
    expect(a.signal({ kind: 'turn-done', slow: true }).emote?.name).toBe('aha')

    // Once music cooldown clears, streak >= 3 triggers music
    c.advance(10_000)
    expect(a.signal({ kind: 'turn-done' }).emote?.name).toBe('music')

    // turn-error resets streak, sets oops face, and emits sweat
    c.advance(31_000)
    const err = a.signal({ kind: 'turn-error' })
    expect(err.mood).toBe('oops')
    expect(err.emote?.name).toBe('sweat')

    // Streak was reset, so next two turns emit heart rather than music
    c.advance(70_000)
    expect(a.signal({ kind: 'turn-done' }).emote?.name).toBe('heart')
    c.advance(16_000)
    expect(a.signal({ kind: 'turn-done' }).emote?.name).toBe('heart')
  })

  it('handles activity completed/failed and tool-failed streaks', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    expect(a.signal({ kind: 'activity', waiting: false, working: false, completed: true }).emote?.name).toBe('celebrate')
    expect(a.signal({ kind: 'activity', waiting: true, working: false, completed: true }).emote).toBeNull()
    a.signal({ kind: 'activity', waiting: false, working: false })

    expect(a.signal({ kind: 'activity', waiting: false, working: false, failed: true }).emote?.name).toBe('sweat')

    // tool-failed: 1st -> sweat (on cooldown right now), advance and test streak
    c.advance(31_000)
    expect(a.signal({ kind: 'tool-failed' }).emote?.name).toBe('sweat')
    expect(a.signal({ kind: 'tool-failed' }).emote?.name).toBe('frustrated')
    // turn-reset clears toolFailStreak
    a.signal({ kind: 'turn-reset' })
    c.advance(31_000)
    expect(a.signal({ kind: 'tool-failed' }).emote?.name).toBe('sweat')
  })

  it('gates emotes while asleep and wakes cleanly on afk(false), pat, and poke', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    // Not asleep -> afk(false) does not emit wake emote
    expect(a.signal({ kind: 'afk', asleep: false }).emote).toBeNull()

    // Asleep blocks emotes
    a.signal({ kind: 'afk', asleep: true })
    expect(a.signal({ kind: 'capture' }).emote).toBeNull()
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote).toBeNull()

    // Waking in morning emits drink
    const wakeMorning = a.signal({ kind: 'afk', asleep: false, morning: true })
    expect(wakeMorning.asleep).toBe(false)
    expect(wakeMorning.emote?.name).toBe('drink')

    // Waking non-morning emits curious
    a.signal({ kind: 'afk', asleep: true })
    const wakeDay = a.signal({ kind: 'afk', asleep: false })
    expect(wakeDay.emote?.name).toBe('curious')

    // Poke while asleep wakes with startled = true and no emote
    a.signal({ kind: 'afk', asleep: true })
    const pokeWake = a.signal({ kind: 'interact', action: 'poke' })
    expect(pokeWake.asleep).toBe(false)
    expect(pokeWake.startled).toBe(true)
    expect(pokeWake.mood).toBe('oops')
    expect(pokeWake.emote).toBeNull()

    // Poke while awake emits curious (once off cooldown)
    a.signal({ kind: 'startle-end' })
    c.advance(26_000)
    expect(a.signal({ kind: 'interact', action: 'poke' }).emote?.name).toBe('curious')
  })

  it('alternates pat emotes and escalates tickle to laugh within 10s', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now })

    expect(a.signal({ kind: 'interact', action: 'pat' }).emote?.name).toBe('heart')
    expect(a.signal({ kind: 'interact', action: 'pat' }).emote?.name).toBe('shy')
    // Both heart (15s) and shy (20s) on cooldown -> null, keeps heart next
    expect(a.signal({ kind: 'interact', action: 'pat' }).emote).toBeNull()
    c.advance(15_000)
    expect(a.signal({ kind: 'interact', action: 'pat' }).emote?.name).toBe('heart')

    // Tickle emits tickle, then within 10s emits laugh even during tickle cooldown
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote?.name).toBe('tickle')
    c.advance(2_000)
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote?.name).toBe('laugh')

    // Within 10s while laugh is on 20s cooldown and tickle is off 6s cooldown -> falls back to tickle
    c.advance(7_000)
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote?.name).toBe('tickle')

    // Both laugh and tickle on cooldown -> null
    c.advance(1_000)
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote).toBeNull()

    // After >10s, tickle emits tickle again
    c.advance(15_000)
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote?.name).toBe('tickle')
  })

  it('enforces rolling hourly budget on ambient emotes without starving direct user play', () => {
    const c = clock()
    const a = createMoodArbiter({ now: c.now, hourlyBudget: 2 })

    expect(a.signal({ kind: 'capture' }).emote?.name).toBe('curious')
    expect(a.signal({ kind: 'pebble-kept' }).emote?.name).toBe('heart')

    // Budget exhausted for ambient emotes even after cooldowns pass
    c.advance(60_000)
    expect(a.signal({ kind: 'capture' }).emote).toBeNull()
    expect(a.signal({ kind: 'turn-done' }).emote).toBeNull()

    // Direct user play still works and respects only its own cooldown
    expect(a.signal({ kind: 'interact', action: 'pat' }).emote?.name).toBe('heart')
    expect(a.signal({ kind: 'interact', action: 'tickle' }).emote?.name).toBe('tickle')
    expect(a.signal({ kind: 'interact', action: 'feed-drop' }).emote?.name).toBe('eat')
    expect(a.signal({ kind: 'interact', action: 'feed-drop' }).emote).toBeNull()

    // Rolling 1-hour window frees slots once oldest ambient emotes age out
    c.advance(3_600_000)
    expect(a.signal({ kind: 'capture' }).emote?.name).toBe('curious')
  })
})

describe('createTickleDetector', () => {
  it('ignores tiny jitter and detects 4 reversals within windowMs', () => {
    const c = clock(0)
    const d = createTickleDetector({ now: c.now })

    expect(d.move(100)).toBe(false)
    // Jitter (< 3px) is ignored
    expect(d.move(102)).toBe(false)
    expect(d.move(101)).toBe(false)

    // Initial move right establishes direction without a reversal
    expect(d.move(110)).toBe(false)
    // 3 reversals are not enough
    c.advance(100)
    expect(d.move(100)).toBe(false) // rev 1
    c.advance(100)
    expect(d.move(110)).toBe(false) // rev 2
    c.advance(100)
    expect(d.move(100)).toBe(false) // rev 3
    // 4th reversal within 700ms triggers
    c.advance(100)
    expect(d.move(110)).toBe(true)

    // Debounced for 1000ms after firing
    c.advance(500)
    expect(d.move(100)).toBe(false)
    expect(d.move(110)).toBe(false)
    expect(d.move(100)).toBe(false)
    expect(d.move(110)).toBe(false)

    // After 1000ms debounce clears, needs fresh reversals
    c.advance(600)
    expect(d.move(100)).toBe(false)
    expect(d.move(110)).toBe(false)
    expect(d.move(100)).toBe(false)
    expect(d.move(110)).toBe(false)
    expect(d.move(100)).toBe(false)
    expect(d.move(110)).toBe(true)
  })

  it('drops expired reversals outside windowMs and supports reset() and defaults', () => {
    const c = clock(0)
    const d = createTickleDetector({ now: c.now, windowMs: 200, reversals: 2 })

    expect(d.move(0)).toBe(false)
    expect(d.move(10)).toBe(false)
    expect(d.move(0)).toBe(false) // rev 1 at t=0
    c.advance(250) // rev 1 expires (> 200ms)
    expect(d.move(10)).toBe(false) // rev 2 at t=250 -> only 1 in window
    c.advance(50)
    expect(d.move(0)).toBe(true) // rev 3 at t=300 -> 2 in window!

    // reset() clears debounce too
    d.reset()
    expect(d.move(0)).toBe(false)
    expect(d.move(10)).toBe(false)
    expect(d.move(0)).toBe(false)
    expect(d.move(10)).toBe(true)

    // Default options work without arguments
    const def = createTickleDetector()
    expect(def.move(50)).toBe(false)
  })
})

describe('presence before words (D-103)', () => {
  it('greets once a day, and never while paused', () => {
    let t = new Date(2027, 0, 1, 9).getTime()
    const arbiter = createMoodArbiter({ now: () => t })
    const greet = () => arbiter.signal({ kind: 'interact', action: 'greet' }).emote?.name
    expect(greet()).toBe('heart')
    t += 3_600_000
    expect(greet()).toBeUndefined()
    t += 24 * 3_600_000
    arbiter.signal({ kind: 'paused', on: true })
    expect(greet()).toBeUndefined()
    arbiter.signal({ kind: 'paused', on: false })
    expect(greet()).toBe('heart')
  })
})
