import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FoundTarget } from '../../shared/types'
import { guide, QUIET_MS, type GuideSteps } from '../guide'
import { readWatched, type WatchState } from '../hands'

const on: FoundTarget = { x: 1, y: 2, width: 30, height: 12, how: 'ax' }
type Point = Awaited<ReturnType<GuideSteps['point']>>

/** A card of `count` steps. Each `point` and `watch` takes the next scripted answer; a watch with none waits for good. */
function card(count: number, points: Point[], watches: WatchState[]) {
  const done = new Set<number>()
  const log: string[] = []
  let waiting: (() => void)[] = []
  const stop = new AbortController()
  const tick = (i: number) => {
    done.add(i)
    log.push(`tick ${i}`)
    waiting.splice(0).forEach((go) => go())
  }
  const steps: GuideSteps = {
    next: () => [...Array(count).keys()].find((i) => !done.has(i)) ?? null,
    point: async (i) => {
      log.push(`point ${i}`)
      return points.length > 1 ? points.shift()! : points[0]
    },
    leave: (i, note) => void log.push(`leave ${i} ${note}`),
    watch: (_i, _on, _ms, signal) => {
      signal.addEventListener('abort', () => log.push('let go'))
      return watches.length ? Promise.resolve(watches.shift()!) : new Promise(() => {})
    },
    tick,
    changed: () => new Promise((resolve) => (waiting = [...waiting, resolve]))
  }
  let ended = false
  const run = guide(steps, stop.signal).then(() => (ended = true))
  return { log, tick, stop, run, ended: () => ended }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
const later = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

describe('Guide me (D-94)', () => {
  it('ticks each step as it’s done, and ends with the card', async () => {
    const c = card(2, [{ on }], ['done', 'done'])
    await later()
    expect(c.log.filter((l) => l !== 'let go')).toEqual(['point 0', 'tick 0', 'point 1', 'tick 1'])
    expect(c.ended()).toBe(true)
  })

  it('goes after a control that moved or went away, without ticking it', async () => {
    const c = card(1, [{ on }], ['moved', 'gone', 'done'])
    await later()
    expect(c.log.filter((l) => l.startsWith('point'))).toHaveLength(3)
    expect(c.log.filter((l) => l.startsWith('tick'))).toEqual(['tick 0'])
  })

  it('stops when the user goes to another app', async () => {
    const c = card(2, [{ on }], ['away'])
    await later()
    expect(c.ended()).toBe(true)
    expect(c.log).not.toContain('tick 0')
  })

  it('looks again for a screen that’s still opening, before the step says it’s missing', async () => {
    const c = card(1, [{ note: 'Can’t spot it.' }, { note: 'Can’t spot it.' }, { on }], ['done'])
    await later(5_000)
    expect(c.log).toEqual(['point 0', 'point 0', 'point 0', 'let go', 'tick 0'])
  })

  it('leaves a step it can’t find to the user, and goes on once they tick it', async () => {
    const c = card(2, [{ note: 'Can’t spot it.' }], [])
    await later(5_000)
    expect(c.log.at(-1)).toBe('leave 0 Can’t spot it.')
    c.tick(0)
    await later(5_000)
    expect(c.log.at(-1)).toBe('leave 1 Can’t spot it.')
  })

  it('a step the user ticks themselves lets go of the one it was watching', async () => {
    const c = card(1, [{ on }], [])
    await later()
    c.tick(0)
    await later()
    expect(c.log).toContain('let go')
    expect(c.ended()).toBe(true)
  })

  it('lets go after ten quiet minutes, and at once on Stop', async () => {
    const quiet = card(1, [{ note: '' }], [])
    await later(QUIET_MS - 1)
    expect(quiet.ended()).toBe(false)
    await later(1)
    expect(quiet.ended()).toBe(true)

    const stopped = card(1, [{ note: '' }], [])
    await later()
    stopped.stop.abort()
    await later()
    expect(stopped.ended()).toBe(true)
  })
})

it('the watcher’s answer is one of the known ones, or a failure', () => {
  expect(readWatched('{"state":"done"}')).toBe('done')
  expect(readWatched('{"state":"rm -rf"}')).toBe('failed')
  expect(readWatched('')).toBe('failed')
})
