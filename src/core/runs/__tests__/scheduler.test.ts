import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alarm, createScheduler } from '../scheduler'

beforeEach(() => vi.useFakeTimers({ now: 0 }))
afterEach(() => vi.useRealTimers())

const make = () => createScheduler({ now: () => Date.now() })

describe('the scheduler', () => {
  it('runs the soonest first, on one timer however many tasks', async () => {
    const s = make()
    const ran: string[] = []
    alarm(s, 'b', () => ran.push('b'))(200)
    alarm(s, 'a', () => ran.push('a'))(100)
    alarm(s, 'never', () => ran.push('never'))(null)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(ran).toEqual(['a'])
    await vi.advanceTimersByTimeAsync(100)
    expect(ran).toEqual(['a', 'b'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('says when a run is late, and check() runs what a stalled timer missed', () => {
    const s = make()
    const run = vi.fn()
    let due: number | null = 1_000
    s.register('x', { next: () => due, run })
    void s.poke()
    vi.setSystemTime(10 * 60_000) // the Mac slept: the clock moved and the timer didn't
    due = 1_000
    s.check()
    expect(run).toHaveBeenCalledWith(true)
  })

  it('doesn’t loop on a time that’s already been run', async () => {
    const s = make()
    const run = vi.fn()
    s.register('x', { next: () => 5, run })
    await s.poke()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(run).toHaveBeenCalledOnce()
  })

  it('runs one at a time per name, and an error in one never stops another', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = make()
    let release = () => {}
    let due = 10
    const slow = vi.fn(() => new Promise<void>((r) => (release = r)))
    s.register('slow', { next: () => due, run: slow })
    const other = vi.fn()
    alarm(s, 'bad', () => {
      throw new Error('boom')
    })(10)
    alarm(s, 'worse', () => Promise.reject(new Error('boom')) as unknown as void)(10)
    alarm(s, 'good', other)(20)
    await s.poke()
    await vi.advanceTimersByTimeAsync(20)
    due = 15
    await s.poke('slow')
    expect([slow.mock.calls.length, other.mock.calls.length]).toEqual([1, 1])
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(slow).toHaveBeenCalledTimes(2)
  })

  it('does nothing once stopped', async () => {
    const s = make()
    const run = vi.fn()
    alarm(s, 'x', run)(10)
    s.stop()
    await vi.advanceTimersByTimeAsync(100)
    expect(run).not.toHaveBeenCalled()
  })
})
