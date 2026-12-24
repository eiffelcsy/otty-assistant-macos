import { isCapNote } from '../../shared/cap'
import { t, uiLocale } from '../../shared/i18n'
import { describeWhen } from '../../shared/when'
import type { Job } from '../jobs/types'

/** A saved job error is kept in English (the runner compares it), and worded in the app's language where it's shown. */
export function errorWords(job: Pick<Job, 'error' | 'dueAt'>): string {
  const error = job.error ?? ''
  // English is what was saved.
  if (!uiLocale()) return error
  if (isCapNote(error)) {
    const [, n, unit] = /of ([\d,.\s]+) (question|token)s?\./.exec(error) ?? []
    if (n) return t('You’ve reached this month’s limit of {amount}. Run it anyway?', { amount: unit === 'question' ? t('{n} questions', { n }) : t('{n} units', { n }) })
  }
  if (error.startsWith('This was due ') && job.dueAt) return t('This was due {when}, while Otty wasn’t running. Look into it now?', { when: describeWhen(job.dueAt) })
  return t(error)
}
