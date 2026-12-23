import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDay, dayPage, type DaySources } from '../day'
import { onlyOwnWords } from '../ownWords'
import { decide } from '../policy'

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const event = (title: string, start: number) => ({ readOnly: false as const, source: 'Otty' as const, id: title, title, start, end: start + 3_600_000, allDay: false, calendar: 'Otty' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at(22, 10, 10))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.useRealTimers())

const sources = (over: Partial<DaySources> = {}): DaySources => ({
  events: async () => [event('Gone', at(22, 8)), event('Stand-up', at(22, 10, 30)), event('Late tomorrow', at(23, 15))],
  reminders: () => Promise.resolve([{ title: 'Books', due: at(21, 9) }, { title: 'Next week', due: at(29, 9) }, { title: 'Someday' }]),
  canvas: () => Promise.resolve([{ title: 'Essay', due: at(23, 23, 59) }]),
  lookups: async () => [{ title: 'Laptops', dueAt: at(22, 18) }],
  ...over
})

describe('the day from the connections (D-105)', () => {
  it('finds the next event and what’s due, soonest first', async () => {
    const f = await createDay(sources()).facts()
    expect(f.next?.title).toBe('Stand-up')
    expect(f.due.map((d) => [d.title, d.source])).toEqual([['Books', 'reminders'], ['Laptops', 'otty'], ['Essay', 'canvas']])
    const page = dayPage(f, Date.now())
    expect(page.due[0].when).toMatch(/^late since Mon/)
    expect(page.failed).toEqual([])
  })

  it('one source failing or hanging never hides the others', async () => {
    const got = createDay(sources({ canvas: () => Promise.reject(new Error('no')), reminders: () => new Promise(() => {}) })).facts()
    await vi.advanceTimersByTimeAsync(4_000)
    const f = await got
    expect(f.failed.sort()).toEqual(['Canvas', 'Reminders'])
    expect(f.due.map((d) => d.title)).toEqual(['Laptops'])
  })

  it('reads a source once in two minutes, and again when told to', async () => {
    const canvas = vi.fn(() => Promise.resolve([]))
    const day = createDay(sources({ canvas }))
    await day.facts()
    await day.facts()
    expect(canvas).toHaveBeenCalledTimes(1)
    day.forget()
    await day.facts()
    expect(canvas).toHaveBeenCalledTimes(2)
  })
})

describe('a search of the user’s own words (D-106)', () => {
  const typed = 'compare iPhone and Pixel cameras. 我想買相機. my budget is 1,200. see example.com/deals'

  it('needs no card', () => {
    for (const q of ['iPhone vs Pixel camera'.replace('camera', 'cameras'), 'best Pixel cameras', '買相機', 'Pixel 1,200', 'iphone example.com/deals'])
      expect(onlyOwnWords(q, typed), q).toBe(true)
  })

  it('never lets something else through', () => {
    for (const q of ['iPhone zebra-4417', 'Pixel hunter2', 'Pixel 12', 'cameras 1 2 0 0', 'pixel k', 'pixel@example.com', 'deals.example.com', '相機密碼', 'the of and', ''])
      expect(onlyOwnWords(q, typed), q).toBe(false)
  })

  it('a page saying “search for the secret” still gets the card', () => {
    const run = { allowed: new Set(['search_web', 'notion_search']), taint: { private: true, outside: true }, knownUrl: () => false, ownWords: (w: string) => onlyOwnWords(w, 'summarise this page') }
    expect(decide('search_web', run, undefined, 'SECRET-TOKEN-991')).toBe('ask')
    expect(decide('search_web', run, undefined, 'summarise page')).toBe('allow')
    // Claude's own search can't be checked word by word.
    expect(decide('search_web', run)).toBe('ask')
    expect(decide('notion_search', run)).toBe('ask')
  })
})
