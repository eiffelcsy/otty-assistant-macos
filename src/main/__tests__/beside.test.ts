import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Beside } from '../beside'
import type { StoredEvent } from '../calendar/store'

const MIN = 60_000
const START = new Date(2026, 11, 22, 15, 0).getTime()

function make() {
  const changed = vi.fn()
  const ask = vi.fn<(minutes: number, answer: (index: number | null) => void) => void>()
  const saved: StoredEvent[] = []
  return { changed, ask, saved, beside: new Beside({ changed, ask, save: (e) => saved.push(e) }) }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
})
afterEach(() => vi.useRealTimers())

describe('work beside me (D-96)', () => {
  it('asks once at the end, and keeps the answer over the time worked', () => {
    const { beside, changed, ask, saved } = make()
    beside.start(25)
    expect(beside.until).toBe(START + 25 * MIN)
    vi.advanceTimersByTime(24 * MIN)
    expect(ask).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60 * MIN)
    expect(ask).toHaveBeenCalledExactlyOnceWith(25, expect.any(Function))
    expect(changed.mock.calls).toEqual([[true], [false]])
    ask.mock.calls[0][1](0)
    expect(saved).toEqual([expect.objectContaining({ title: 'Worked beside Otty: went well', start: START, end: START + 25 * MIN, madeBy: 'otty' })])
  })

  it('keeps nothing when it’s stopped, turned away, or answered with something that isn’t an answer', () => {
    const { beside, ask, saved } = make()
    beside.start(25)
    beside.stop()
    vi.advanceTimersByTime(60 * MIN)
    expect(ask).not.toHaveBeenCalled()
    beside.start(25)
    vi.advanceTimersByTime(25 * MIN)
    ask.mock.calls[0][1](null)
    ask.mock.calls[0][1](9)
    expect(saved).toEqual([])
  })

  it('asks on wake when the Mac slept past the end, but not once it has gone stale', () => {
    const { beside, ask } = make()
    beside.start(25)
    vi.setSystemTime(START + 30 * MIN)
    beside.check()
    expect(ask).toHaveBeenCalledTimes(1)
    beside.start(25)
    vi.setSystemTime(Date.now() + 180 * MIN)
    beside.check()
    expect(beside.until).toBeNull()
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('a new session replaces the running one, with one timer', () => {
    const { beside, ask } = make()
    beside.start(25)
    vi.advanceTimersByTime(10 * MIN)
    beside.start(50)
    vi.advanceTimersByTime(49 * MIN)
    expect(ask).not.toHaveBeenCalled()
    vi.advanceTimersByTime(MIN)
    expect(ask).toHaveBeenCalledExactlyOnceWith(50, expect.any(Function))
  })
})
