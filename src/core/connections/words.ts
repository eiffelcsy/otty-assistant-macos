import { t } from '../../shared/i18n'

// A connection's failure is thrown in English, because the model reads it too. This words it where a window shows it.

export function connectionWords(message: string): string {
  let m = /^Otty can’t reach (.+)\. Check the address and your connection\.$/.exec(message)
  if (m) return t('Otty can’t reach {host}. Check the address and your connection.', { host: m[1] })
  m = /^(.+)’s sign-in ran out\. Sign in again\.$/.exec(message)
  if (m) return t('{service}’s sign-in ran out. Sign in again.', { service: m[1] })
  m = /^(.+) is busy just now\. Try again in a little while\.$/.exec(message)
  if (m) return t('{service} is busy just now. Try again in a little while.', { service: m[1] })
  m = /^(.+) didn’t answer as expected \(error (\d+)\)\. Try again later\.$/.exec(message)
  if (m) return t('{service} didn’t answer as expected (error {status}). Try again later.', { service: m[1], status: m[2] })
  return t(message)
}
