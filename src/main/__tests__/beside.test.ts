import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Beside } from '../beside'
import type { StoredEvent } from '../calendar/store'

const MIN = 60_000
const START = new Date(2026, 11, 22, 15, 0).getTime()

function make() {
  const changed = vi.fn()
  const ask = vi.fn()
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
    vi.advanceTimersByTime(MIN)
    expect(ask).toHaveBeenLastCalledWith(25)
    expect(changed.mock.calls).toEqual([[true], [false]])
    vi.advanceTimersByTime(5 * MIN)
    expect(beside.answer(0)).toBe(true)
    expect(ask).toHaveBeenLastCalledWith(null)
    expect(saved).toEqual([expect.objectContaining({ title: 'Worked beside Otty: went well', start: START, end: START + 25 * MIN, madeBy: 'otty' })])
    expect(beside.answer(0)).toBe(false)
    expect(saved).toHaveLength(1)
  })

  it('keeps nothing when it’s stopped, dismissed, or answered with something that isn’t an answer', () => {
    const { beside, ask, saved } = make()
    beside.start(25)
    beside.stop()
    vi.advanceTimersByTime(60 * MIN)
    expect(ask).not.toHaveBeenCalled()
    expect(beside.answer(0)).toBe(false)
    beside.start(25)
    vi.advanceTimersByTime(25 * MIN)
    expect(beside.answer(9)).toBe(false)
    beside.dismiss()
    expect(beside.answer(0)).toBe(false)
    expect(saved).toEqual([])
  })

  it('asks on wake when the Mac slept past the end, but not once it has gone stale', () => {
    const { beside, ask } = make()
    beside.start(25)
    vi.setSystemTime(START + 30 * MIN)
    beside.check()
    expect(ask).toHaveBeenLastCalledWith(25)
    beside.dismiss()
    ask.mockClear()
    beside.start(25)
    vi.setSystemTime(Date.now() + 3 * 60 * MIN)
    beside.check()
    expect(beside.until).toBeNull()
    expect(ask).not.toHaveBeenCalled()
  })

  it('a new session replaces the running one, with one timer', () => {
    const { beside, ask } = make()
    beside.start(25)
    vi.advanceTimersByTime(10 * MIN)
    beside.start(50)
    vi.advanceTimersByTime(15 * MIN)
    expect(ask).not.toHaveBeenCalled()
    vi.advanceTimersByTime(35 * MIN)
    expect(ask).toHaveBeenCalledExactlyOnceWith(50)
  })
})
