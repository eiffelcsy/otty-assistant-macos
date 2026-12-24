import { screens, type Place } from '../frame/Frame'

/** Which way the camera travels between two screens, by their order in the menu: 1 is onward, -1 back. */
export function travel(from: Place, to: Place): 1 | -1 {
  const all = screens()
  const order = (p: Place) => {
    const at = all.findIndex((n) => n.place === p)
    return at < 0 ? all.length : at
  }
  return order(to) >= order(from) ? 1 : -1
}

export type Look = { full: boolean; place: Place }

/**
 * What Otty does as the camera leaves or returns to the cove (D-103). Leaving for another screen, he swims out that way;
 * a question sent from the empty chat (same place) dips him under. Coming back, he swims in only if he swam out.
 */
export function ottyMove(from: Look, to: Look, away: 1 | -1 | 0): { kind: 'out' | 'in'; side: 1 | -1 } | { kind: 'dip' } | null {
  if (from.full === to.full) return null
  if (!to.full) return from.place === to.place ? { kind: 'dip' } : { kind: 'out', side: travel(from.place, to.place) }
  return away ? { kind: 'in', side: away } : null
}
