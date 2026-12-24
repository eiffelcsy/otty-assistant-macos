// D-54: Google Calendar, after a sign-in in the browser (PKCE); changes only with their own permission (D-107).
import { maskSecrets } from '../../shared/secrets'
import { call, json, jsonBody, type Auth } from './http'
import { ConnectionError, ymd, type CalendarEvent, type NewEvent, type OneEvent, type Secret } from './types'
import { freshToken, signInWith, type Service } from './oauth'

const TOKEN = 'https://oauth2.googleapis.com/token'
const SETUP = 'Google sign-in isn’t set up in this build.'

/** The app's Google client, from the build's environment. Null when this build has none. */
export function googleClient(): { id: string; secret: string } | null {
  const id = import.meta.env.MAIN_VITE_GOOGLE_CLIENT_ID
  const secret = import.meta.env.MAIN_VITE_GOOGLE_CLIENT_SECRET ?? ''
  return id ? { id, secret } : null
}

const service = (): Service => {
  const client = googleClient()
  if (!client) throw new ConnectionError(SETUP, 'bad')
  return { name: 'Google', authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: TOKEN, client }
}

export const GOOGLE_SCOPES = {
  calendar: 'https://www.googleapis.com/auth/calendar.readonly',
  calendarWrite: 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events',
  // `compose` would allow sending too. Otty has no code that sends (`noSend.test.ts`).
  mail: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose'
}

/** Signs in in the browser and returns the tokens. Rejects when the user cancels (`signal`). */
export async function signInGoogle(signal: AbortSignal, scopes = GOOGLE_SCOPES.calendar): Promise<Secret> {
  return signInWith(service(), { scopes, signal, extra: { access_type: 'offline', prompt: 'consent' } })
}

/** A token good for at least a minute, refreshed when it isn't. `save` keeps the new one. */
export async function googleToken(secret: Secret, save: (s: Secret) => void, fresh = false): Promise<string> {
  if (!fresh && secret.token && (secret.expiresAt ?? 0) > Date.now() + 60_000) return secret.token
  return freshToken(service(), secret, save, fresh)
}

const clean = (value: unknown, max: number): string =>
  maskSecrets(typeof value === 'string' ? value : '').text.slice(0, max).trim()

const API = 'https://www.googleapis.com/calendar/v3'

const others = (e: any): number => (Array.isArray(e?.attendees) ? e.attendees.filter((a: any) => !a?.self && !a?.resource).length : 0)

/** Events from the user's calendars (up to ten) between `from` and `to` (epoch ms). No attendees, notes or organiser. */
export async function googleEvents(auth: Auth, from: number, to: number): Promise<CalendarEvent[]> {
  const list = await json('Google', `${API}/users/me/calendarList?minAccessRole=reader`, { auth })
  const calendars: any[] = (Array.isArray(list?.items) ? list.items : []).filter((c: any) => c?.selected !== false).slice(0, 10)
  const out: CalendarEvent[] = []
  for (const cal of calendars) {
    const q = new URLSearchParams({
      timeMin: new Date(from).toISOString(),
      timeMax: new Date(to).toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '50'
    })
    const data = await json('Google', `${API}/calendars/${encodeURIComponent(cal.id)}/events?${q}`, { auth })
    const calendar = clean(cal.summaryOverride ?? cal.summary, 100)
    for (const e of Array.isArray(data?.items) ? data.items : []) {
      if (e?.status === 'cancelled' || !e?.start || !e?.end) continue
      const allDay = Boolean(e.start.date)
      out.push({
        title: clean(e.summary, 200) || '(No title)',
        allDay,
        start: Date.parse(e.start.dateTime ?? `${e.start.date}T00:00:00`),
        end: Date.parse(e.end.dateTime ?? `${e.end.date}T00:00:00`),
        ...(e.location ? { location: clean(e.location, 200) } : {}),
        // Only how many others: never who.
        ...(others(e) ? { others: others(e) } : {}),
        calendar,
        source: 'Google Calendar',
        ...(e.id ? { ref: `google:${encodeURIComponent(cal.id)}/${encodeURIComponent(e.id)}` } : {})
      })
    }
  }
  return out
}

const eventUrl = (calendar: string, id?: string) => `${API}/calendars/${calendar}/events${id ? `/${id}` : ''}`
const when = (at: number, allDay: boolean) => (allDay ? { date: ymd(at) } : { dateTime: new Date(at).toISOString() })

/** Adds to the user's main calendar. Never a guest: inviting someone would be acting in the user's name. */
export async function googleAdd(auth: Auth, e: NewEvent): Promise<{ id: string; etag: string }> {
  const made = await json('Google', eventUrl('primary'), {
    auth,
    ...jsonBody('POST', { summary: e.title, start: when(e.start, e.allDay), end: when(e.end, e.allDay), ...(e.place ? { location: e.place } : {}), ...(e.notes ? { description: e.notes } : {}) })
  })
  return { id: String(made.id), etag: String(made.etag) }
}

/** `at`: `<calendar>/<event>`, as `googleEvents` put it in `ref`. */
export async function googleEvent(auth: Auth, at: string): Promise<OneEvent> {
  const [calendar, id] = at.split('/')
  const e = await json('Google', eventUrl(calendar, id), { auth })
  const allDay = Boolean(e.start?.date)
  return {
    title: clean(e.summary, 200) || '(No title)',
    allDay,
    start: Date.parse(e.start?.dateTime ?? `${e.start?.date}T00:00:00`),
    end: Date.parse(e.end?.dateTime ?? `${e.end?.date}T00:00:00`),
    etag: String(e.etag),
    guests: (e.attendees ?? []).some((a: any) => !a?.self) || e.organizer?.self === false
  }
}

/** Only while the event is as Otty last saw it (`etag`). Null when it has changed since. */
export async function googleMove(auth: Auth, at: string, etag: string, start: number, end: number, allDay: boolean): Promise<string | null> {
  const [calendar, id] = at.split('/')
  const res = await call('Google', eventUrl(calendar, id), { auth, ...jsonBody('PATCH', { start: when(start, allDay), end: when(end, allDay) }, { 'If-Match': etag }), allow: [412] })
  return res.status === 412 ? null : String((await res.json()).etag)
}

/** False when it has changed since Otty made it. Already gone counts as removed. */
export async function googleRemove(auth: Auth, at: string, etag: string): Promise<boolean> {
  const [calendar, id] = at.split('/')
  const res = await call('Google', eventUrl(calendar, id), { auth, method: 'DELETE', headers: { 'If-Match': etag }, allow: [404, 410, 412] })
  return res.status !== 412
}

/** Revokes the sign-in at Google. Never throws: a failed revoke is only logged. */
export async function revokeGoogle(secret: Secret): Promise<void> {
  const token = secret.refresh ?? secret.token
  if (!token) return
  try {
    await call('Google', 'https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token })
    })
  } catch {
    console.warn('Could not revoke the Google sign-in')
  }
}
