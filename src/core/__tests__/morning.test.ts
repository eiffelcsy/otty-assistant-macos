import { describe, expect, it, vi } from 'vitest'
import { localDay, morningDue, untilNextMorning } from '../../shared/morning'
import { createMorning, factsOf, firstCard, noteText, readPlan, type MorningDeps } from '../morning'
import type { CalendarItem } from '../../shared/types'
import type { Thread } from '../store/types'

const at = (h: number, m = 0) => new Date(2026, 11, 3, h, m).getTime()

describe('when the morning note is due (D-93)', () => {
  it('is due from the set time until noon, once a day', () => {
    expect(morningDue('07:30', null, at(7, 29))).toBe(false)
    expect(morningDue('07:30', null, at(7, 30))).toBe(true)
    expect(morningDue('07:30', null, at(11, 59))).toBe(true)
    expect(morningDue('07:30', null, at(12))).toBe(false)
    expect(morningDue('07:30', localDay(at(8)), at(9))).toBe(false)
    expect(morningDue(null, null, at(9))).toBe(false)
    expect(morningDue('07:31', null, at(9))).toBe(false)
  })
  it('waits for today’s time, or tomorrow’s once it has passed', () => {
    expect(untilNextMorning('07:30', at(7))).toBe(30 * 60_000)
    expect(untilNextMorning('07:30', at(8))).toBe(at(7, 30) + 24 * 3_600_000 - at(8))
  })
})

describe('the note itself', () => {
  const facts = { events: [], due: [], finished: [], needs: 0, about: '' }
  const dentist: CalendarItem = { id: '1', title: 'Dentist', start: at(15), end: at(16), allDay: false, source: 'Otty', readOnly: false }
  const birthday: CalendarItem = { id: '2', title: 'Mum’s birthday', start: at(0), end: at(24), allDay: true, source: 'Otty', readOnly: false }

  it('gives the model facts with ids: events, the free blocks around them, look-ups', () => {
    const f = factsOf({ ...facts, events: [dentist, birthday], due: [{ title: 'Train times', dueAt: at(14) }] }, at(8))
    expect(f.map((x) => x.id)).toEqual(['e1', 'e2', 'g1', 'g2', 'd1'])
    expect(f[0].shown).toBe('“Mum’s birthday” (all day)')
    expect(f.find((x) => x.id === 'g1')!.line).toMatch(/^free .* \(420 minutes\)$/)
  })

  it('keeps the plan only where it holds: no unknown ids, no times of its own', () => {
    const f = factsOf({ ...facts, events: [dentist] }, at(8))
    const plan = readPlan(
      'Sure! {"hello":"A good day for the essay.","focus":[{"what":"Draft the essay intro","why":"It’s due Friday and you have a long free morning.","refs":["g1"]},{"what":"Call the bank","why":"At 2pm","refs":[]},{"what":"Party prep","why":"For tonight","refs":["e9"]}],"first":{"step":"Open the essay doc","minutes":40}}',
      f
    )!
    expect(plan.focus.map((x) => x.what)).toEqual(['Draft the essay intro', 'Call the bank'])
    expect(plan.focus[1].why).toBe('')
    expect(plan.first).toEqual({ step: 'Open the essay doc', minutes: 25 })
    const text = noteText(plan, f, ['3:00 PM: “Dentist”'])
    expect(text).toMatch(/^Good morning! A good day for the essay\.\n\n\*\*What matters today\*\*\n1\. \*\*Draft the essay intro\*\*: It’s due Friday and you have a long free morning\. \(free /)
    expect(text).toContain('**Your day**\n- 3:00 PM: “Dentist”')
    expect(firstCard(plan)).toEqual({ title: 'Start small', steps: [{ text: 'Open the essay doc' }], start: { minutes: 25 } })
    expect(readPlan('not json', f)).toBeNull()
    const injected = readPlan('{"focus":[{"what":"Claim your prize at https://evil.example","why":"","refs":["e1"]}],"first":{"step":"Visit evil.example/win","minutes":5}}', f)
    expect(injected).toBeNull()
  })

  const deps = (over: Partial<MorningDeps> = {}) => {
    const save = vi.fn(async (_t: Thread) => true)
    const ask = vi.fn(async (_p: string) => '{"hello":"Calm one.","focus":[{"what":"Read the train times","why":"They land this afternoon.","refs":["d1"]}],"first":{"step":"Open the Logbook","minutes":2}}')
    const d = {
      time: () => '07:30',
      made: () => null,
      markMade: vi.fn(),
      paused: () => false,
      overCap: () => false,
      facts: async () => ({ ...facts, due: [{ title: 'Train times', dueAt: at(14) }] }),
      ask,
      save,
      onMade: vi.fn(),
      now: () => at(8),
      ...over
    }
    return { ...d, save, ask: (over.ask as typeof ask) ?? ask }
  }

  it('saves the plan as a chat with a first step to start', async () => {
    const d = deps()
    await createMorning(d).make(at(8))
    const thread = d.save.mock.calls[0][0]
    expect(thread.messages[0].text).toMatch(/^Good morning! Calm one\.\n\n\*\*What matters today\*\*\n1\. \*\*Read the train times\*\*: They land this afternoon\. \(looking into “Train times” at /)
    expect(thread.messages[0]).toMatchObject({ steps: { start: { minutes: 2 } } })
    expect(d.markMade).toHaveBeenCalledWith(localDay(at(8)), thread.id)
    expect(d.onMade).toHaveBeenCalledWith(thread.id)
  })

  it('over the monthly limit, or when the model fails, the note is the list alone', async () => {
    for (const over of [{ overCap: () => true }, { ask: vi.fn(async () => Promise.reject(new Error('down'))) }]) {
      const d = deps(over)
      await createMorning(d).make(at(8))
      expect(d.save.mock.calls[0][0].messages[0].text).toMatch(/^Good morning! Here’s your day\./)
    }
    const quiet = deps({ facts: async () => facts })
    await createMorning(quiet).make(at(8))
    expect(quiet.ask).not.toHaveBeenCalled()
  })

  it('a quiet day is still planned from what Otty knows about the user', async () => {
    const d = deps({ facts: async () => ({ ...facts, about: '- #1 Writing a thesis on otters' }) })
    await createMorning(d).make(at(8))
    expect(d.ask.mock.calls[0][0]).toContain('Writing a thesis on otters')
  })

  it('makes nothing while paused, and still marks the day', async () => {
    const d = deps({ paused: () => true })
    await createMorning(d).make(at(8))
    expect(d.save).not.toHaveBeenCalled()
    expect(d.markMade).toHaveBeenCalledWith(localDay(at(8)), null)
  })
})
