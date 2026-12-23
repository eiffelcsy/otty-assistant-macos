import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { broughtUp, mayBringUp, reacted } from '../../shared/attention'
import { createDoor } from '../attention'
import { MemoryOffers } from '../attention/offers'
import type { MomentSignals } from '../../shared/moment'
import { createNudge, timeFor, type Deadline, type NudgeState } from '../nudge'

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const essay: Deadline = { id: 'a9', title: 'Essay on kelp forests', course: 'Marine Biology', due: at(23, 17) }

function make(over: Partial<Parameters<typeof createNudge>[0]> = {}) {
  let state: NudgeState = { told: [] }
  const ask = vi.fn<Parameters<typeof createNudge>[0]['ask']>()
  const plan = vi.fn((_title: string, _start: number, _end: number) => 'ev1')
  const offers = new MemoryOffers()
  const signals: MomentSignals = { idleMs: 0, awayOrLocked: false, micInUse: false, cameraInUse: false, screenShared: null, fullScreenApp: false, focus: null, msSinceTyping: 60_000, quiet: false, paused: false, beside: false, hour: 11 }
  const door = createDoor({
    signals: async () => ({ ...signals, hour: new Date().getHours() }),
    busy: () => false,
    offers: () => offers,
    attention: () => state.attention,
    saveAttention: (attention) => (state = { ...state, attention }),
    quieted: () => ({}),
    setQuieted: () => {}
  })
  const deadlines = vi.fn(async (): Promise<Deadline[] | null> => [essay])
  const nudge = createNudge({
    days: () => 1,
    silent: () => false,
    busy: () => false,
    state: () => state,
    save: (s) => (state = s),
    deadlines,
    events: async () => [],
    ask,
    plan,
    offer: (offering) => door.offer(offering),
    ...over
  })
  return { nudge, ask, plan, deadlines, door, offers, signals, state: () => state }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at(22, 9))
})
afterEach(() => vi.useRealTimers())

describe('the attention budget', () => {
  it('is one thing a day, each Not now doubles the wait up to 8 days, and a yes sets it back', () => {
    let a = broughtUp(undefined, at(22, 10))
    expect(mayBringUp(undefined, at(22, 10))).toBe(true)
    expect(mayBringUp(a, at(22, 19))).toBe(false)
    expect(mayBringUp(a, at(23, 10))).toBe(true)
    a = reacted(a, false)
    expect(mayBringUp(a, at(23, 10))).toBe(false)
    expect(mayBringUp(a, at(24, 10))).toBe(true)
    for (let i = 0; i < 9; i++) a = reacted(a, false)
    expect(a.gap).toBe(8)
    expect(reacted(a, true).gap).toBe(1)
  })
})

describe('the deadline nudge (D-97)', () => {
  it('waits for the morning, then brings up the soonest thing once, with free time before it', async () => {
    const { nudge, ask, plan, deadlines } = make({ events: async () => [{ title: 'Lecture', start: at(22, 10), end: at(22, 14), allDay: false }] })
    nudge.check()
    expect(deadlines).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(ask).toHaveBeenCalledTimes(1)
    const [question, answer] = ask.mock.calls[0]
    expect(question.title).toMatch(/^Due tomorrow at 5:00\sPM$/)
    expect(question.detail).toMatch(/^“Essay on kelp forests”, Marine Biology\. You’re free today at 2:00\sPM\.$/)
    expect(question.answers).toEqual([expect.stringMatching(/^Save 2:00\sPM for it$/), 'I’m on it'])
    answer(0)
    expect(plan).toHaveBeenCalledExactlyOnceWith('Work on “Essay on kelp forests”', at(22, 14), at(22, 15))
    // The same thing is never brought up again, and nothing more today.
    await vi.advanceTimersByTimeAsync(30 * 3_600_000)
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('answered late, puts aside time from now, and Not now puts nothing aside', async () => {
    const late = make()
    vi.setSystemTime(at(22, 10))
    late.nudge.check()
    await vi.advanceTimersByTimeAsync(0)
    vi.setSystemTime(at(22, 13))
    late.ask.mock.calls[0][1](0)
    expect(late.plan).toHaveBeenCalledWith(expect.any(String), at(22, 13), at(22, 14))
    const no = make()
    vi.setSystemTime(at(22, 10))
    no.nudge.check()
    await vi.advanceTimersByTimeAsync(0)
    no.ask.mock.calls[0][1](null)
    expect(no.plan).not.toHaveBeenCalled()
    expect(no.state().attention).toEqual({ day: '2026-12-22', gap: 2 })
  })

  it('says nothing while off, paused or on Quiet, and doesn’t read Canvas', async () => {
    for (const over of [{ days: () => null }, { silent: () => true }]) {
      const { nudge, ask, deadlines } = make(over)
      vi.setSystemTime(at(22, 11))
      nudge.check()
      await vi.advanceTimersByTimeAsync(24 * 3_600_000)
      expect(deadlines).not.toHaveBeenCalled()
      expect(ask).not.toHaveBeenCalled()
    }
  })

  it('waits while Otty is busy or Canvas can’t be read, and tries again', async () => {
    let busy = true
    const { nudge, ask, deadlines } = make({ busy: () => busy })
    vi.setSystemTime(at(22, 11))
    nudge.check()
    await vi.advanceTimersByTimeAsync(0)
    expect(deadlines).not.toHaveBeenCalled()
    busy = false
    deadlines.mockResolvedValueOnce(null)
    await vi.advanceTimersByTimeAsync(30 * 60_000)
    expect(ask).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30 * 60_000)
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('with no free time before it’s due, only says so', async () => {
    const { nudge, ask, plan } = make({ events: async () => [{ title: 'Camp', start: at(22, 0), end: at(24, 0), allDay: false }] })
    vi.setSystemTime(at(22, 11))
    nudge.check()
    await vi.advanceTimersByTimeAsync(0)
    expect(ask.mock.calls[0][0]).toMatchObject({ detail: '“Essay on kelp forests”, Marine Biology.', answers: ['I’m on it'] })
    ask.mock.calls[0][1](0)
    expect(plan).not.toHaveBeenCalled()
  })

  it('waits while the microphone is in use, gives its reasons, and remembers what was made (D-105)', async () => {
    const { nudge, ask, door, offers, signals } = make()
    signals.micInUse = true
    vi.setSystemTime(at(22, 11))
    nudge.check()
    await vi.advanceTimersByTimeAsync(0)
    expect(ask).not.toHaveBeenCalled()
    signals.micInUse = false
    await door.recheck()
    const [, answer, offered] = ask.mock.calls[0]
    expect(offered.why).toEqual([expect.stringContaining('“Essay on kelp forests” is due'), expect.stringContaining('You have time from'), 'You asked for 1 day’s notice'])
    answer(0)
    expect(offers.byRef('event:ev1')).toMatchObject({ outcome: 'taken', kind: 'deadline', key: 'a9' })
  })

  it('finds a whole hour before a half, never in the past or after it’s due', () => {
    expect(timeFor([], at(22, 14, 10), at(22, 15))).toEqual({ start: at(22, 14, 30), end: at(22, 15) })
    expect(timeFor([{ title: 'x', start: at(22, 15), end: at(22, 18), allDay: false }], at(22, 14, 10), at(23, 12))).toEqual({ start: at(22, 18), end: at(22, 19) })
    expect(timeFor([], at(22, 14, 50), at(22, 15))).toBeNull()
  })
})
