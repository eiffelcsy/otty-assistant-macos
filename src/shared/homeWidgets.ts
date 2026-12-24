import { t } from './i18n'
// Home's widgets (D-86): which ones show, in this order. Needs you and the What left your Mac line aren't here: they
// are the safety surface and always show when they have something. A feature's own widget (D-55) is `feature:<id>`.

export const HOME_WIDGETS = ['calendar', 'due', 'today', 'goals', 'after', 'tiles', 'phrases'] as const
export type HomeWidget = (typeof HOME_WIDGETS)[number] | `feature:${string}`

// Getters, so each read is in the app's language now, not the one Otty started in.
export const WIDGET_NAMES: Record<(typeof HOME_WIDGETS)[number], string> = {
  get calendar() {
    return t('Calendar')
  },
  get due() {
    return t('Due')
  },
  get today() {
    return t('Today')
  },
  get goals() {
    return t('Goals')
  },
  get after() {
    return t('Looking after')
  },
  get tiles() {
    return t('My tiles')
  },
  get phrases() {
    return t('Phrasebook')
  }
}

/** A list main may keep: known widgets, each at most once. */
export const validWidgets = (x: unknown): x is HomeWidget[] =>
  Array.isArray(x) && x.every((w) => (HOME_WIDGETS as readonly unknown[]).includes(w) || isFeature(w)) && new Set(x).size === x.length

const isFeature = (w: unknown): w is `feature:${string}` => typeof w === 'string' && /^feature:[\w-]{1,80}$/.test(w)

/** Turns one widget on or off, keeping the rest in Home's order. */
export const flipWidget = (on: HomeWidget[], w: HomeWidget): HomeWidget[] => {
  const next = on.includes(w) ? on.filter((x) => x !== w) : [...on, w]
  // Otty's own in Home's order, then the features' in the order they were added.
  return [...HOME_WIDGETS.filter((x) => next.includes(x)), ...next.filter(isFeature)]
}
