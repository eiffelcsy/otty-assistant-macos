// Goals (D-110): kept the same by both stores; a slipping one is brought up once, and Move it moves the date.
import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../store/db'
import type { Offering } from '../../attention'
import type { NewJob } from '../../jobs/runner'
import type { Job } from '../../jobs/types'
import { createScheduler } from '../../runs/scheduler'
import { cleanGoal, dayAt, dayOf } from '../clean'
import { createGoals, health, type GoalDeps } from '../review'
import { MemoryGoals, SqliteGoals, type GoalStore } from '../store'

const DAY = 86_400_000
const start = new Date(2026, 0, 5, 10, 0).getTime()

function engine(store: GoalStore = new MemoryGoals()) {
  let now = start
  const jobs: NewJob[] = []
  const offers: Offering[] = []
  let answer: (i: number | null) => void = () => {}
  const deps: GoalDeps = {
    store: () => store,
    jobs: { start: async (j) => (jobs.push(j), null), all: async () => jobs.map((j) => ({ ...j, status: 'done' }) as unknown as Job) },
    morning: () => '09:00',
    paused: () => false,
    language: () => 'en',
    offer: async (o) => void offers.push(o),
    ask: (_q, a) => void (answer = a),
    open: () => {},
    deliver: async () => 'chat1',
    onGoalDone: () => {},
    onChange: () => {},
    now: () => now,
    scheduler: createScheduler({ now: () => now })
  }
  return { g: createGoals(deps), store, jobs, offers, answer: (i: number | null) => answer(i), at: (t: number) => void (now = t) }
}
const visa = () => cleanGoal({ title: 'Visa', steps: [{ title: 'Photo', who: 'user', due: '2026-01-07' }, { title: 'Find the documents', who: 'otty', due: '2026-01-06' }] })!

describe.each([
  ['memory', () => new MemoryGoals()],
  ['sqlite', () => new SqliteGoals(openDatabase(':memory:'))]
])('goal store: %s', (_n, make: () => GoalStore) => {
  it('keeps a goal and its steps in order, and removes both', () => {
    const e = engine(make())
    const made = e.g.add(visa(), 'chat9')
    expect(e.store.get(made.id)).toEqual(made)
    e.g.tickStep(made.steps[0].id, true)
    e.g.removeStep(made.steps[1].id)
    expect(e.store.get(made.id)!.steps.map((s) => [s.title, Boolean(s.doneAt)])).toEqual([['Photo', true]])
    e.g.remove(made.id)
    expect(e.store.list()).toEqual([])
  })
})

it('keeps only what a goal may hold', () => {
  expect(cleanGoal({ title: '' })).toBeNull()
  expect(cleanGoal({ title: 'x', due: '2026-02-31', steps: [{ title: 'a', who: 'system' }, { title: ' ' }] })).toEqual({ title: 'x', why: '', steps: [{ title: 'a', who: 'user' }] })
  expect(cleanGoal({ title: 'x', steps: Array(20).fill({ title: 's' }) })!.steps).toHaveLength(12)
})

it('starts Otty’s step when due, reading the public web only, and ticks it with its report', async () => {
  const e = engine()
  const made = e.g.add(visa())
  e.at(dayAt('2026-01-06')! + 60_000)
  await e.g.tick()
  await e.g.tick()
  expect(e.jobs).toHaveLength(1)
  expect(e.jobs[0].scope).toMatchObject({ tools: ['search_web', 'read_page', 'calculate'], sources: [] })
  await e.g.finished({ ...e.jobs[0] } as unknown as Job, 'A passport.')
  expect(e.store.get(made.id)!.steps[1].doneAt).toBeDefined()
  expect(e.store.get(made.id)!.chatId).toBe('chat1')
})

it('brings a slipping goal up once, and Move it moves the date a week', async () => {
  const e = engine()
  const made = e.g.add(visa())
  e.g.tickStep(made.steps[1].id, true)
  e.at(start + 4 * DAY)
  expect(health(e.g.get(made.id)!, start + 4 * DAY)).toBe('slipping')
  await e.g.tick()
  await e.g.tick()
  expect(e.offers).toHaveLength(1)
  expect(e.offers[0].show(() => 0)).toBe(true)
  e.answer(1)
  expect(dayOf(e.g.get(made.id)!.steps[0].dueAt!)).toBe(dayOf(start + 11 * DAY))
  // Moved since: the old offer is no longer wanted.
  expect(e.offers[0].show(() => 0)).toBe(false)
})

it('calls a goal stalled when nothing has moved for a week or a third of the time left', () => {
  const e = engine()
  const g = e.g.add(cleanGoal({ title: 'Thesis', steps: [{ title: 'Outline' }] })!)
  expect(health(g, start + 6 * DAY)).toBe('fine')
  expect(health(g, start + 8 * DAY)).toBe('stalled')
  expect(health({ ...g, dueAt: start + 90 * DAY }, start + 8 * DAY)).toBe('fine')
  expect(health({ ...g, state: 'paused' }, start + 80 * DAY)).toBe('fine')
})
