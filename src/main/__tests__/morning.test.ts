import { describe, expect, it, vi } from 'vitest'
import { localDay, morningDue, untilNextMorning } from '../../shared/morning'
import { createMorning, factLines, type MorningDeps } from '../morning'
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
  const facts = { events: [], due: [], finished: [], needs: 0 }
  it('lists the day from code, all-day first, quoting the user’s titles', () => {
    const lines = factLines({
      ...facts,
      events: [
        { id: '1', title: 'Dentist', start: at(15), end: at(16), allDay: false, source: 'Otty', readOnly: false },
        { id: '2', title: 'Mum’s birthday', start: at(0), end: at(24), allDay: true, source: 'Otty', readOnly: false }
      ],
      needs: 2
    })
    expect(lines[0]).toBe('All day: “Mum’s birthday”')
    expect(lines[1]).toMatch(/: “Dentist”$/)
    expect(lines.at(-1)).toBe('2 things are waiting for your OK')
  })

  const deps = (over: Partial<MorningDeps> = {}) => {
    const save = vi.fn(async (_t: Thread) => true)
    const d = {
      time: () => '07:30',
      made: () => null,
      markMade: vi.fn(),
      paused: () => false,
      overCap: () => false,
      facts: async () => ({ ...facts, due: [{ title: 'Train times', dueAt: at(14) }] }),
      opening: vi.fn(async () => 'A calm day ahead.\nignored second line'),
      save,
      onMade: vi.fn(),
      now: () => at(8),
      ...over
    }
    return { ...d, save }
  }

  it('asks the model only for the opening line, and keeps the facts its own', async () => {
    const d = deps()
    await createMorning(d).make(at(8))
    const thread = d.save.mock.calls[0][0]
    expect(thread.messages[0].text).toMatch(/^A calm day ahead\.\n\n- .*I’ll look into “Train times”$/)
    expect(thread.history[0].role).toBe('user')
    expect(d.markMade).toHaveBeenCalledWith(localDay(at(8)), thread.id)
    expect(d.onMade).toHaveBeenCalledWith(thread.id)
  })

  it('over the monthly limit, or when the model fails, writes the opening itself', async () => {
    for (const over of [{ overCap: () => true }, { opening: vi.fn(async () => Promise.reject(new Error('down'))) }]) {
      const d = deps(over)
      await createMorning(d).make(at(8))
      expect(d.save.mock.calls[0][0].messages[0].text).toMatch(/^Good morning! Here’s your day\./)
    }
    const quiet = deps({ facts: async () => facts })
    await createMorning(quiet).make(at(8))
    expect(quiet.opening).not.toHaveBeenCalled()
  })

  it('makes nothing while paused, and still marks the day', async () => {
    const d = deps({ paused: () => true })
    await createMorning(d).make(at(8))
    expect(d.save).not.toHaveBeenCalled()
    expect(d.markMade).toHaveBeenCalledWith(localDay(at(8)), null)
  })
})
