import { describe, expect, it, vi } from 'vitest'
import { openDatabase } from '../../store/db'
import { happened, MemoryRunCosts, MemoryRunLog, setRunLog, spent, SqliteRunCosts, SqliteRunLog, type RunCosts, type RunLog } from '../log'

const event = { at: 1, kind: 'asked' as const, detail: '' }

describe.each<[string, () => [RunLog, RunCosts]]>([
  ['memory', () => [new MemoryRunLog(), new MemoryRunCosts()]],
  [
    'sqlite',
    () => {
      const db = openDatabase(':memory:')
      return [new SqliteRunLog(db), new SqliteRunCosts(db)]
    }
  ]
])('the event log: %s', (_name, make) => {
  it('walks an event back to what the user did', () => {
    const [log] = make()
    const asked = log.add({ ...event, runKind: 'chat', runId: 'a', chatId: 'c' })
    const job = log.add({ ...event, runKind: 'job', runId: 'j', cause: asked })
    const done = log.add({ ...event, kind: 'finished', runKind: 'job', runId: 'j', cause: job })
    expect(log.chain(done).map((e) => e.id)).toEqual([done, job, asked])
    expect(log.get(asked)).toEqual({ ...event, runKind: 'chat', runId: 'a', chatId: 'c', id: asked })
    expect(log.forRun('j').map((e) => e.kind)).toEqual(['asked', 'finished'])
    expect(log.list(1).map((e) => e.id)).toEqual([done])
  })

  it('stops on a loop and after twenty', () => {
    const [log] = make()
    const self = log.add({ ...event, cause: 1 })
    expect(log.chain(self)).toHaveLength(1)
    let last = log.add(event)
    for (let i = 0; i < 30; i++) last = log.add({ ...event, cause: last })
    expect(log.chain(last)).toHaveLength(20)
  })

  it('forgets a chat’s runs with the parts that only share a run id, and their costs', () => {
    const [log, costs] = make()
    log.add({ ...event, kind: 'delegated', runId: 'j:1:0', chatId: 'c' })
    log.add({ ...event, kind: 'finished', runId: 'j:1:0' })
    const kept = log.add({ ...event, runId: 'other', chatId: 'd' })
    costs.spent('j:1:0', 'm', { input: 10, output: 1 })
    costs.forget(log.forgetChat('c'))
    expect(log.list().map((e) => e.id)).toEqual([kept])
    expect(costs.of('j:1:0')).toEqual({ cached: 0, written: 0, uncached: 0, output: 0 })
  })

  it('adds up what a run used, and prunes and clears', () => {
    const [log, costs] = make()
    costs.spent('r', 'm', { input: 100, output: 5, cached: 60, written: 30 })
    costs.spent('r', 'm', { input: 50, output: 2 })
    expect(costs.of('r')).toEqual({ cached: 60, written: 30, uncached: 60, output: 7 })
    log.add(event)
    log.prune(2)
    costs.prune(Date.now() + 1000)
    expect([log.list(), costs.of('r').output]).toEqual([[], 0])
    log.add(event)
    log.clear()
    expect(log.list()).toEqual([])
  })
})

describe('happened', () => {
  it('cuts and masks the title, and never throws', () => {
    const log = new MemoryRunLog()
    setRunLog(() => log)
    const id = happened({ kind: 'asked', detail: `sk-abcdefghijklmnopqrstuvwx1234 ${'x'.repeat(300)}` })!
    expect(log.get(id)!.detail).not.toContain('abcdefghijklmnop')
    expect(log.get(id)!.detail.length).toBeLessThanOrEqual(130)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setRunLog(
      () => {
        throw new Error('no')
      },
      () => {
        throw new Error('no')
      }
    )
    expect(happened({ kind: 'asked', detail: '' })).toBeUndefined()
    expect(() => spent('r', 'm', { input: 1, output: 1 })).not.toThrow()
    setRunLog(() => null)
  })
})
