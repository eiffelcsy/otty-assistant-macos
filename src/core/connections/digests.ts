// D-108: what recipes and the morning note may be given about mail and the calendar. Fixed requests built here, with no
// words from a model, so nothing it wrote can leave. Not tools.
import { record } from '../sent'
import { appleMailSearch } from './appleMail'
import { gmailSearch } from './gmail'
import type { Mail } from './mail'
import { microsoftSearch } from './microsoft'
import { authFor, online, readCalendars, usable, type Events } from './tools'

/** Unread mail from the last `days`: headers and a preview. A source that fails is left out. */
export async function mailDigest(days: number): Promise<Mail[]> {
  const q = { query: '', unread: true, days: Math.max(1, Math.ceil(days)) }
  const sources = [
    { id: 'gmail', name: 'Gmail', local: false, read: () => gmailSearch(authFor('gmail'), q) },
    { id: 'microsoft', name: 'Outlook', local: false, read: () => microsoftSearch(authFor('microsoft'), q) },
    // Never opens Mail.
    { id: 'applemail', name: 'Apple Mail', local: true, read: () => appleMailSearch(q, false) }
  ]
  const out: Mail[] = []
  for (const s of sources) {
    if (!usable(s.id) || (!s.local && !online())) continue
    try {
      const got = await s.read()
      out.push(...got)
      record({ kind: 'connection', service: s.name, host: s.local ? 'this Mac' : s.name, local: s.local, what: `Read ${got.length} unread mails for a summary` })
    } catch (err) {
      console.error('Could not read a mail digest', (err as Error).name)
    }
  }
  return out.sort((a, b) => b.date - a.date)
}

/** The connected calendars and Otty's own between two times. */
export const calendarDigest = (range: { from: number; to: number }): Promise<Events> =>
  readCalendars(range.from, range.to, (service, host, local, what) => record({ kind: 'connection', service, host, local, what: `${what} for a summary` }))
