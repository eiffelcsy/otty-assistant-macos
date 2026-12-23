import { t } from './i18n'
import type { QuickAction } from './types'

// The ways Otty can change how writing sounds (ROADMAP 4.11).

export const TONE_ACTIONS = ['tone-shorter', 'tone-warmer', 'tone-firmer', 'tone-formal', 'tone-plain'] as const
export type ToneAction = (typeof TONE_ACTIONS)[number]

export const isTone = (a: QuickAction | undefined): a is ToneAction => (TONE_ACTIONS as readonly unknown[]).includes(a)

/** The menu's words, made while drawing so they follow the app's language. */
export const tones = (): { action: ToneAction; label: string }[] => [
  { action: 'tone-shorter', label: t('Shorter') },
  { action: 'tone-warmer', label: t('Warmer') },
  { action: 'tone-firmer', label: t('Firmer') },
  { action: 'tone-formal', label: t('More formal') },
  { action: 'tone-plain', label: t('Plainer') }
]
