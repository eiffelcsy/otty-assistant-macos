// D-111: Microsoft 365 through Graph, after a sign-in in the browser (public client, PKCE, loopback). Calendar and mail;
// drafts and calendar changes only with their own permission. Nothing here sends mail.
// Docs checked 2026-12-23: loopback ports are ignored for `http://localhost`
// (https://learn.microsoft.com/entra/identity-platform/reply-url); refresh tokens are replaced on every use
// (https://learn.microsoft.com/entra/identity-platform/refresh-tokens).
import { call, json, jsonBody, type Auth } from './http'
import { body, clean, type Draft, type Mail, type MailQuery } from './mail'
import { freshToken, signInWith, type Service } from './oauth'
import { ConnectionError, LIMITS, ymd, type CalendarEvent, type NewEvent, type OneEvent, type Secret } from './types'

const LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0'
const API = 'https://graph.microsoft.com/v1.0/me'
const READ = 'offline_access User.Read Calendars.Read Mail.Read'
export const MICROSOFT_SCOPES = { read: READ, write: `${READ} Calendars.ReadWrite Mail.ReadWrite` }

export function microsoftClient(): { id: string } | null {
  const id = import.meta.env.MAIN_VITE_MICROSOFT_CLIENT_ID
  return id ? { id } : null
}

const service = (): Service => {
  const client = microsoftClient()
  if (!client) throw new ConnectionError('Microsoft sign-in isn’t set up in this build.', 'bad')
  return { name: 'Microsoft', authorize: `${LOGIN}/authorize`, token: `${LOGIN}/token`, client }
}

export const signInMicrosoft = (signal: AbortSignal, scopes = READ): Promise<Secret> => signInWith(service(), { scopes, signal, host: 'localhost' })

export const microsoftToken = (secret: Secret, save: (s: Secret) => void, fresh = false): Promise<string> => freshToken(service(), secret, save, fresh)

const UTC = { Prefer: 'outlook.timezone="UTC"' }
const at = (when: any, allDay: boolean): number => {
  const s = String(when?.dateTime ?? '')
  return Date.parse(allDay ? `${s.slice(0, 10)}T00:00:00` : `${s.slice(0, 19)}Z`)
}

export async function microsoftEvents(auth: Auth, from: number, to: number): Promise<CalendarEvent[]> {
  const q = new URLSearchParams({ startDateTime: new Date(from).toISOString(), endDateTime: new Date(to).toISOString(), $top: '100', $select: 'id,subject,start,end,isAllDay,location,isCancelled,attendees,isOrganizer' })
  const data = await json('Microsoft', `${API}/calendarView?${q}`, { auth, headers: UTC })
  return (Array.isArray(data?.value) ? data.value : []).flatMap((e: any) => {
    const start = at(e?.start, Boolean(e?.isAllDay))
    const end = at(e?.end, Boolean(e?.isAllDay))
    if (e?.isCancelled || Number.isNaN(start) || Number.isNaN(end)) return []
    const location = clean(e.location?.displayName, 200)
    // Only how many others: never who. The user is listed among them when someone else set it up.
    const listed = (Array.isArray(e.attendees) ? e.attendees : []).filter((a: any) => a?.type !== 'resource').length
    const others = e.isOrganizer === false ? Math.max(listed, 1) : listed
    return [{ title: clean(e.subject, 200) || '(No title)', start, end, allDay: Boolean(e.isAllDay), ...(location ? { location } : {}), ...(others ? { others } : {}), calendar: 'Outlook', source: 'Outlook Calendar' as const, ref: `microsoft:${e.id}` }]
  })
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
/** All-day events are midnights in a named zone; timed ones are UTC. */
const when = (ms: number, allDay: boolean) => (allDay ? { dateTime: `${ymd(ms)}T00:00:00`, timeZone: zone() } : { dateTime: new Date(ms).toISOString().slice(0, 19), timeZone: 'UTC' })
const eventUrl = (id: string) => `${API}/events/${encodeURIComponent(id)}`

export async function microsoftAdd(auth: Auth, e: NewEvent): Promise<{ id: string; etag: string }> {
  const made = await json('Microsoft', `${API}/events`, {
    auth,
    ...jsonBody('POST', {
      subject: e.title,
      start: when(e.start, e.allDay),
      end: when(e.end, e.allDay),
      isAllDay: e.allDay,
      ...(e.place ? { location: { displayName: e.place } } : {}),
      ...(e.notes ? { body: { contentType: 'text', content: e.notes } } : {})
    })
  })
  return { id: String(made.id), etag: String(made['@odata.etag']) }
}

export async function microsoftEvent(auth: Auth, id: string): Promise<OneEvent> {
  const e = await json('Microsoft', `${eventUrl(id)}?$select=subject,start,end,isAllDay,attendees,isOrganizer`, { auth, headers: UTC })
  const allDay = Boolean(e.isAllDay)
  return { title: clean(e.subject, 200) || '(No title)', allDay, start: at(e.start, allDay), end: at(e.end, allDay), etag: String(e['@odata.etag']), guests: (e.attendees ?? []).length > 0 || e.isOrganizer === false }
}

async function unchanged(auth: Auth, url: string, etag: string): Promise<boolean | 'gone'> {
  const res = await call('Microsoft', url, { auth, allow: [404] })
  if (res.status === 404) return 'gone'
  return String((await res.json())?.['@odata.etag']) === etag
}

export async function microsoftMove(auth: Auth, id: string, etag: string, start: number, end: number, allDay: boolean): Promise<string | null> {
  if ((await unchanged(auth, eventUrl(id), etag)) !== true) return null
  const made = await json('Microsoft', eventUrl(id), { auth, ...jsonBody('PATCH', { start: when(start, allDay), end: when(end, allDay) }) })
  return String(made['@odata.etag'])
}

export async function microsoftRemove(auth: Auth, id: string, etag: string): Promise<boolean> {
  const same = await unchanged(auth, eventUrl(id), etag)
  if (same === true) await call('Microsoft', eventUrl(id), { auth, method: 'DELETE', allow: [404] })
  return same !== false
}

const person = (p: any): string => {
  const { name, address } = p?.emailAddress ?? {}
  return clean(name && name !== address ? `${name} <${address}>` : String(address ?? ''), 200)
}
const mailOf = (m: any, text: string): Mail => ({
  id: `outlook:${m.id}`,
  from: person(m.from),
  to: (m.toRecipients ?? []).map(person).filter(Boolean),
  date: Date.parse(m.receivedDateTime) || 0,
  subject: clean(m.subject, 300) || '(No subject)',
  text
})
const FIELDS = 'id,subject,from,toRecipients,receivedDateTime,bodyPreview,isRead'
const words = (text: string) => (text.match(/[\p{L}\p{N}@._'-]+/gu) ?? []).slice(0, 12).join(' ')

/** KQL is built here from the fields. `$search` can't be combined with `$filter`, so read and age are filtered after. */
export async function microsoftSearch(auth: Auth, q: MailQuery): Promise<Mail[]> {
  const terms = [words(q.query), q.from ? `from:${words(q.from).replace(/ /g, '')}` : ''].filter(Boolean).join(' ')
  const params = new URLSearchParams({ $top: String(terms ? LIMITS.mailHits : 50), $select: FIELDS, ...(terms ? { $search: `"${terms}"` } : { $orderby: 'receivedDateTime desc' }) })
  const data = await json('Microsoft', `${API}/messages?${params}`, { auth })
  const since = q.days ? Date.now() - q.days * 86_400_000 : 0
  return (Array.isArray(data?.value) ? data.value : [])
    .filter((m: any) => !(q.unread && m.isRead) && Date.parse(m.receivedDateTime) >= since)
    .slice(0, LIMITS.mailHits)
    .map((m: any) => mailOf(m, clean(m.bodyPreview, 300)))
}

/** D-105b: the addresses the user has written to lately, from Sent. A fixed request. */
export async function microsoftSentTo(auth: Auth): Promise<string[]> {
  const data = await json('Microsoft', `${API}/mailFolders/sentitems/messages?${new URLSearchParams({ $top: '50', $select: 'toRecipients', $orderby: 'sentDateTime desc' })}`, { auth })
  return (Array.isArray(data?.value) ? data.value : []).flatMap((m: any) => (m.toRecipients ?? []).map(person))
}

export async function microsoftRead(auth: Auth, id: string): Promise<Mail> {
  const m = await json('Microsoft', `${API}/messages/${encodeURIComponent(id)}?$select=${FIELDS},body`, { auth, headers: { Prefer: 'outlook.body-content-type="text"' } })
  return mailOf(m, body(String(m.body?.content ?? '')))
}

export async function microsoftDraft(auth: Auth, d: Draft, replyTo?: string): Promise<{ id: string; etag: string }> {
  const toRecipients = d.to.map((address) => ({ emailAddress: { address } }))
  const made = replyTo
    ? await json('Microsoft', `${API}/messages/${encodeURIComponent(replyTo)}/createReply`, { auth, ...jsonBody('POST', { message: { toRecipients, subject: d.subject }, comment: d.body }) })
    : await json('Microsoft', `${API}/messages`, { auth, ...jsonBody('POST', { subject: d.subject, body: { contentType: 'Text', content: d.body }, toRecipients }) })
  return { id: String(made.id), etag: String(made['@odata.etag']) }
}

export async function microsoftRemoveDraft(auth: Auth, id: string, etag: string): Promise<boolean> {
  const url = `${API}/messages/${encodeURIComponent(id)}`
  const same = await unchanged(auth, url, etag)
  if (same === true) await call('Microsoft', url, { auth, method: 'DELETE', allow: [404] })
  return same !== false
}
