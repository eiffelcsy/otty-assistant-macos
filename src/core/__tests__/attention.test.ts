import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { goodMoment, type MomentSignals } from '../../shared/moment'
import { shouldStayAwake } from '../../shared/awake'
import { createDoor, type Offering, type Reaction } from '../attention'
import { MemoryOffers, SqliteOffers, type OfferStore } from '../attention/offers'
import { readWorth, worthSaying } from '../attention/worth'
import { openDatabase } from '../store/db'
import type { Attention } from '../../shared/attention'

const at = (day: number, h: number) => new Date(2026, 11, day, h).getTime()
const fine: MomentSignals = { idleMs: 0, awayOrLocked: false, micInUse: false, cameraInUse: false, screenShared: null, fullScreenApp: false, focus: null, msSinceTyping: 60_000, quiet: false, paused: false, beside: false, hour: 11 }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at(22, 11))
})
afterEach(() => vi.useRealTimers())

describe('a good moment (D-105)', () => {
  it('says why not, in the spec’s order, and ignores what can’t be read', () => {
    expect(goodMoment(fine)).toEqual({ ok: true })
    const cases: [Partial<MomentSignals>, string][] = [
      [{ awayOrLocked: true, micInUse: true }, 'away'],
      [{ idleMs: 6 * 60_000 }, 'away'],
      [{ cameraInUse: true, screenShared: true }, 'call'],
      [{ screenShared: true, fullScreenApp: true }, 'sharing'],
      [{ fullScreenApp: true, focus: true }, 'fullscreen'],
      [{ focus: true, msSinceTyping: 0 }, 'focus'],
      [{ msSinceTyping: 19_000, quiet: true }, 'typing'],
      [{ quiet: true, paused: true }, 'quiet'],
      [{ paused: true, beside: true }, 'paused'],
      [{ beside: true, hour: 23 }, 'beside'],
      [{ hour: 22 }, 'night'],
      [{ hour: 6 }, 'night']
    ]
    for (const [over, why] of cases) expect(goodMoment({ ...fine, ...over }), why).toEqual({ ok: false, why })
  })

  it('keeps the Mac awake only while a look-up runs on power', () => {
    const s = { on: true, paused: false, onBattery: false, working: true }
    expect(shouldStayAwake(s)).toBe(true)
    for (const over of [{ on: false }, { paused: true }, { onBattery: true }, { working: false }]) expect(shouldStayAwake({ ...s, ...over })).toBe(false)
  })
})

function door(store: OfferStore = new MemoryOffers()) {
  const signals = { ...fine }
  let attention: Attention | undefined
  let quieted: Record<string, number> = {}
  const d = createDoor({
    signals: async () => ({ ...signals, hour: new Date().getHours() }),
    busy: () => false,
    offers: () => store,
    attention: () => attention,
    saveAttention: (a) => (attention = a),
    quieted: () => quieted,
    setQuieted: (q) => (quieted = q)
  })
  const shown: string[] = []
  let react: (r: Reaction, ref?: string) => number = () => 0
  const offer = (key: string, over: Partial<Offering> = {}) =>
    d.offer({ kind: 'deadline', key, title: key, because: ['a', 'b', 'c', 'd'], show: (r) => ((react = r), shown.push(key), true), ...over })
  const nextWeek = async (days = 9) => {
    vi.setSystemTime(Date.now() + days * 86_400_000)
  }
  return { d, signals, offer, shown, nextWeek, react: (r: Reaction, ref?: string) => react(r, ref), quieted: () => quieted }
}

describe.each([
  ['memory', () => new MemoryOffers()],
  ['sqlite', () => new SqliteOffers(openDatabase(':memory:'))]
])('the door for unprompted things, %s store', (_name, make) => {
  it('waits for a good moment, then lets go after three hours', async () => {
    const { d, signals, offer, shown } = door(make())
    signals.micInUse = true
    await offer('a')
    await vi.advanceTimersByTimeAsync(4 * 3_600_000)
    signals.micInUse = false
    await d.recheck()
    expect(shown).toEqual([])
  })

  it('says a word about bed at night, and nothing else', async () => {
    const { offer, shown } = door(make())
    vi.setSystemTime(new Date(new Date().setHours(23, 0, 0, 0)))
    await offer('a', { letGoMs: 60_000 })
    await offer('bed', { late: true })
    expect(shown).toEqual(['bed'])
  })

  it('wakes by itself when typing stops', async () => {
    const { signals, offer, shown } = door(make())
    signals.msSinceTyping = 5_000
    await offer('a')
    signals.msSinceTyping = 30_000
    await vi.advanceTimersByTimeAsync(15_000)
    expect(shown).toEqual(['a'])
  })

  it('shows one a day, and never one that was turned down', async () => {
    const t = door(make())
    await t.offer('a')
    await t.offer('b')
    expect(t.shown).toEqual(['a'])
    t.react('later')
    await t.nextWeek()
    await t.offer('a')
    expect(t.shown).toEqual(['a'])
  })

  it('quiets a kind after Less of this once, and turns it off after twice', async () => {
    const t = door(make())
    await t.offer('a')
    expect(t.react('less')).toBe(1)
    await t.nextWeek()
    await t.offer('b')
    expect(t.react('less')).toBe(2)
    await t.nextWeek(30)
    await t.offer('c')
    expect(t.shown).toEqual(['a', 'b'])
    expect(t.quieted()).toEqual({ deadline: 2 })
  })

  it('an undo stops that one for good and its kind for a week', async () => {
    const store = make()
    const t = door(store)
    await t.offer('a')
    t.react('taken', 'event:1')
    t.d.undone('event:1')
    expect(store.byRef('event:1')).toMatchObject({ outcome: 'undone', because: ['a', 'b', 'c'] })
    await t.nextWeek(2)
    await t.offer('b')
    expect(t.shown).toEqual(['a'])
    await t.nextWeek(6)
    await t.offer('a')
    await t.offer('c')
    expect(t.shown).toEqual(['a', 'c'])
  })
})

describe('is it worth saying?', () => {
  it('takes only strict JSON that points at the facts given', async () => {
    const yes = '{"say": true, "line": "Your essay is due Friday.", "because": [0]}'
    expect(readWorth(yes, 1)).toEqual({ say: true, line: 'Your essay is due Friday.', because: [0] })
    for (const bad of [`Sure! ${yes}`, 'null', '{"say": "yes"}', '{"say": true, "line": "x", "because": [3]}', '{"say": true, "line": "x", "because": []}', `{"say": true, "line": "${'x'.repeat(91)}", "because": [0]}`])
      expect(readWorth(bad, 1).say, bad).toBe(false)
    expect((await worthSaying(['x'], async () => Promise.reject(new Error('offline')))).say).toBe(false)
  })
})
