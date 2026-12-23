// D-108: what recipes and the morning note may be given about mail and the calendar. Fixed requests built here, with no
// words from a model, so nothing it wrote can leave. Not tools.
import { record } from '../sent'
import { appleMailSearch, appleMailSentTo } from './appleMail'
import { gmailSearch, gmailSentTo } from './gmail'
import { addressOf, type Mail, type MailQuery } from './mail'
import { microsoftSearch, microsoftSentTo } from './microsoft'
import { authFor, online, readCalendars, usable, type Events } from './tools'

/** Every connected mail, one after another; one that fails is left out and counted. Never opens Mail. */
async function everyMail<T>(what: (got: T[]) => string, reads: Record<'gmail' | 'microsoft' | 'applemail', () => Promise<T[]>>): Promise<{ got: T[]; failed: number }> {
  const sources = [
    { id: 'gmail' as const, name: 'Gmail', local: false },
    { id: 'microsoft' as const, name: 'Outlook', local: false },
    { id: 'applemail' as const, name: 'Apple Mail', local: true }
  ]
  const out: T[] = []
  let failed = 0
  for (const s of sources) {
    if (!usable(s.id) || (!s.local && !online())) continue
    try {
      const got = await reads[s.id]()
      out.push(...got)
      record({ kind: 'connection', service: s.name, host: s.local ? 'this Mac' : s.name, local: s.local, what: what(got) })
    } catch (err) {
      failed++
      console.error('Could not read a mail digest', (err as Error).name)
    }
  }
  return { got: out, failed }
}

const mail = (q: MailQuery) => ({
  gmail: () => gmailSearch(authFor('gmail'), q),
  microsoft: () => microsoftSearch(authFor('microsoft'), q),
  applemail: () => appleMailSearch(q, false)
})

/** Unread mail from the last `days`: headers and a preview. A source that fails is left out. */
export async function mailDigest(days: number): Promise<Mail[]> {
  const q = { query: '', unread: true, days: Math.max(1, Math.ceil(days)) }
  const { got } = await everyMail((m: Mail[]) => `Read ${m.length} unread mails for a summary`, mail(q))
  return got.sort((a, b) => b.date - a.date)
}

/** D-105b: recent mail from one address, to see whether they’ve written again. Null when none could be read. */
export async function mailFrom(address: string, days: number): Promise<Mail[] | null> {
  const { got, failed } = await everyMail((m: Mail[]) => `Read ${m.length} mails from one sender`, mail({ query: '', from: address, days }))
  return failed && !got.length ? null : got
}

/** D-105b: the addresses the user has written to lately. */
export async function writtenTo(): Promise<Set<string>> {
  const { got } = await everyMail((a: string[]) => `Read who ${a.length} sent mails went to`, {
    gmail: () => gmailSentTo(authFor('gmail')),
    microsoft: () => microsoftSentTo(authFor('microsoft')),
    applemail: appleMailSentTo
  })
  return new Set(got.flatMap((a) => addressOf(a) ?? []))
}

/** The connected calendars and Otty's own between two times. */
export const calendarDigest = (range: { from: number; to: number }): Promise<Events> =>
  readCalendars(range.from, range.to, (service, host, local, what) => record({ kind: 'connection', service, host, local, what: `${what} for a summary` }))
