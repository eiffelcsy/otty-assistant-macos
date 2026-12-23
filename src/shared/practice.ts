import { t } from './i18n'
import type { PracticeAnswer } from './types'

/**
 * The practice card's sentence (FIRST_RUN): jargon worth explaining, about Otty's own kind. Main sends this text, never
 * what the window says was highlighted, so the practice can't carry anything else.
 */
export const PRACTICE = 'Sea otters rely on thermoregulation through dense underfur rather than blubber, trapping an insulating layer of air.'

// Practising the phrasebook: SM-2, simplified. All of it is code; no model decides when a word comes back.

const DAY = 86_400_000
const AGAIN_MS = 10 * 60_000
const MAX_DAYS = 180
export const SITTING = 20

export function schedule(p: { days: number; ease: number }, answer: PracticeAnswer, now: number): { days: number; ease: number; dueAt: number } {
  if (answer === 'again') return { days: 0, ease: Math.max(1.3, p.ease - 0.2), dueAt: now + AGAIN_MS }
  const easy = answer === 'easy'
  const days = Math.min(MAX_DAYS, Math.max(easy ? 3 : 1, p.days * p.ease * (easy ? 1.3 : 1)))
  return { days, ease: easy ? p.ease + 0.1 : p.ease, dueAt: now + days * DAY }
}

/** The next time under a practice button: "10 min", "3 days", "a week". */
export function whenWords(days: number): string {
  const n = Math.round(days)
  if (days === 0) return t('10 min')
  if (n <= 1) return t('a day')
  if (n < 7) return t('{n} days', { n })
  if (n < 11) return t('a week')
  if (n < 30) return t('{n} weeks', { n: Math.round(n / 7) })
  if (n < 45) return t('a month')
  return t('{n} months', { n: Math.round(n / 30) })
}

/** The example with its term hidden, so it can be a clue. */
export const blanked = (example: string, term: string): string => example.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '＿＿＿')
