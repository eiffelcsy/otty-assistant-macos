import { describe, expect, it, vi } from 'vitest'
import { LOOK_AFTER_OFF, type LookAfterMe } from '../../../shared/care'
import { setUiLanguage } from '../../../shared/i18n'
import type { SayPage } from '../../../shared/types'
import { MemoryOffers } from '../../attention/offers'
import type { Offering } from '../../attention'
import type { CalendarEvent } from '../../connections/types'
import type { Goal } from '../../goals/store'
import { createScheduler } from '../../runs/scheduler'
import { createCare, type CareState } from '..'
import { bedLine, clashLine, fitToSay, prepLine, pushLine, stretchLine } from '../lines'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const ALL: LookAfterMe = { wellbeing: true, day: true, pushback: true, often: 'day' }

const event = (title: string, start: number, over: Partial<CalendarEvent> = {}): CalendarEvent => ({ title, start, end: start + HOUR, allDay: false, calendar: 'Work', source: 'Google Calendar', ...over })

function engine(setting: LookAfterMe | null, more: { events?: CalendarEvent[]; goals?: Goal[]; say?: string; idle?: number } = {}) {
  let at = new Date(2026, 0, 5, 12).getTime()
  let state: CareState = {}
  let current = setting
  const offers = new MemoryOffers()
  const asked: NonNullable<SayPage['ask']>[] = []
  let answer: (i: number | null) => void = () => {}
  const offer = vi.fn(async (o: Offering) => {
    const row = () => offers.add({ at, kind: o.kind, key: o.key, title: o.title, because: o.because })
    let id = 0
    if (o.show((reaction) => (offers.settle(id, reaction, at), 1))) id = row()
  })
  const events = vi.fn(async () => more.events ?? [])
  const ask = vi.fn(async (_prompt: string) => more.say ?? '{"say":true,"line":"Dentist and lunch collide tomorrow.","because":[0]}')
  const dropGoal = vi.fn()
  const care = createCare({
    setting: () => current,
    turnOn: (x) => (current = x),
    state: () => state,
    save: (s) => (state = s),
    onboarded: () => true,
    silent: () => false,
    offers: () => offers,
    attention: () => undefined,
    offer,
    ask: (question, a) => (asked.push(question), (answer = a)),
    events,
    idleMs: () => more.idle ?? 0,
    word: () => ask,
    goals: () => more.goals ?? [],
    dropGoal,
    open: () => {},
    now: () => at,
    scheduler: createScheduler({ now: () => at })
  })
  return { care, offers, offer, events, ask, asked, dropGoal, answer: (i: number | null) => answer(i), pass: (ms: number) => (at += ms), now: () => at, state: () => state }
}

const clashing = () => {
  const t = new Date(2026, 0, 6, 13).getTime()
  return [event('Dentist', t), event('Team lunch', t)]
}

describe('Look after me', () => {
  it('off is silent for a week: nothing is read, offered or even looked up', async () => {
    const e = engine({ ...LOOK_AFTER_OFF }, { events: clashing() })
    const looked = vi.spyOn(e.offers, 'ofKind')
    for (let i = 0; i < 7; i++) {
      await e.care.tick()
      e.pass(DAY)
    }
    expect(e.offer).not.toHaveBeenCalled()
    expect(e.events).not.toHaveBeenCalled()
    expect(looked).not.toHaveBeenCalled()
  })

  it('offers itself once after a week, and Not now is for good', async () => {
    const e = engine(null)
    await e.care.tick()
    expect(e.offer).not.toHaveBeenCalled()
    e.pass(8 * DAY)
    await e.care.tick()
    expect(e.asked).toHaveLength(1)
    e.answer(null)
    e.pass(30 * DAY)
    await e.care.tick()
    expect(e.asked).toHaveLength(1)
  })

  it('brings a clash up once, asking the model once a day, and stays quiet when it says so', async () => {
    const quiet = engine(ALL, { events: clashing(), say: '{"say":false}' })
    await quiet.care.tick()
    await quiet.care.tick()
    expect(quiet.ask).toHaveBeenCalledTimes(1)
    expect(quiet.asked).toHaveLength(0)

    const e = engine(ALL, { events: clashing() })
    await e.care.tick()
    expect(e.asked[0].detail).toContain('Dentist')
    await e.care.tick()
    expect(e.asked).toHaveLength(1)
  })

  it('never says the model’s words when they aren’t fit to say', async () => {
    const e = engine(ALL, { events: clashing(), say: '{"say":true,"line":"You missed it again, see evil.com","because":[0]}' })
    await e.care.tick()
    expect(e.asked[0].detail).not.toContain('evil.com')
    expect(e.asked[0].detail).toContain('Dentist')
  })

  it('suggests a stretch after three hours, and not after a break', async () => {
    const e = engine({ ...LOOK_AFTER_OFF, wellbeing: true })
    for (let i = 0; i < 35; i++) {
      await e.care.tick()
      e.pass(5 * 60_000)
    }
    expect(e.asked).toHaveLength(0)
    for (let i = 0; i < 3; i++) {
      await e.care.tick()
      e.pass(5 * 60_000)
    }
    expect(e.asked.map((a) => a.title)).toEqual(['A stretch?'])
  })

  it('pushes back honestly after three postponements, once, and lets it go when told to', async () => {
    const goal: Goal = { id: 'g', title: 'Visa', why: '', state: 'active', steps: [{ id: 's', title: 'Book', who: 'user', note: '' }], createdAt: 0, updatedAt: 0 }
    const e = engine(ALL, { goals: [goal] })
    e.care.moved('s')
    e.care.moved('s')
    await e.care.tick()
    expect(e.asked).toHaveLength(0)
    e.care.moved('s')
    expect(e.care.speaksFor('s')).toBe(true)
    await e.care.tick()
    expect(e.asked[0].answers).toEqual(['Keep it', 'Shrink it', 'Let it go'])
    e.answer(2)
    expect(e.dropGoal).toHaveBeenCalledWith('g')
    for (let i = 0; i < 3; i++) e.care.moved('s')
    e.pass(2 * DAY)
    await e.care.tick()
    expect(e.asked).toHaveLength(1)
  })

  it('has no guilt, health, people or money in any line of its own, in either language', () => {
    for (const language of ['en', 'zh-Hant'] as const) {
      setUiLanguage(language)
      for (const line of [clashLine('A', 'B', '1:00'), prepLine('A', '1:00'), stretchLine('2:00'), bedLine(), pushLine('A')]) expect(fitToSay(line), line).toBe(true)
    }
    setUiLanguage('en')
    for (const bad of ['You failed to go', 'You still haven’t done it', 'Watch your weight', 'Feeling lonely?', 'Save some money']) expect(fitToSay(bad), bad).toBe(false)
  })
})
