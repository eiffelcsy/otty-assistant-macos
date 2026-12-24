// D-103: Otty swims between screens, dips when a question is sent, and only swims back if he swam away.
import { describe, expect, it } from 'vitest'
import { ottyMove, travel } from '../swim'

const home = { full: true, place: 'home' as const }
const log = { full: false, place: 'logbook' as const }

describe('Otty between screens', () => {
  it('travels onward or back by the menu’s order, Settings last', () => {
    expect(travel('home', 'logbook')).toBe(1)
    expect(travel('logbook', 'home')).toBe(-1)
    expect(travel('pouch', 'settings')).toBe(1)
  })

  it('swims out toward the new screen and back from that side', () => {
    expect(ottyMove(home, log, 0)).toEqual({ kind: 'out', side: 1 })
    expect(ottyMove(log, home, 1)).toEqual({ kind: 'in', side: 1 })
  })

  it('dips when the empty chat becomes a chat, and doesn’t swim back from that', () => {
    const empty = { full: true, place: 'chat' as const }
    const chat = { full: false, place: 'chat' as const }
    expect(ottyMove(empty, chat, 0)).toEqual({ kind: 'dip' })
    expect(ottyMove(chat, empty, 0)).toBeNull()
  })

  it('stays put while the cove stays as it was', () => {
    expect(ottyMove(log, { full: false, place: 'pouch' }, 1)).toBeNull()
  })
})
