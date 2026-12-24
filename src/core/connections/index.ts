// D-54: connecting, checking and disconnecting, and what windows see. Windows get views, never secrets.
import { serviceAt, serviceById } from '../../shared/services'
import type { ConnectionKind, ConnectionOffer, ConnectionsState, ConnectionToolView, ConnectionView, ConnectRequest, ConnectResult } from '../../shared/types'
import { getStored } from '../settings'
import { webOff } from '../tools'
import { clearCalendarCache } from '../calendar/range'
import { t } from '../../shared/i18n'
import { appleAccess } from './apple'
import { appleMailCheck } from './appleMail'
import { canvasOrigin, checkCanvas } from './canvas'
import { GOOGLE_SCOPES, googleClient, revokeGoogle, signInGoogle } from './google'
import { MICROSOFT_SCOPES, microsoftClient, signInMicrosoft } from './microsoft'
import { revokeSlack, signInSlack, slackClient } from './slack'
import { authFor } from './tools'
import { checkAddress, forgetClient, listTools, reconcile, signInMcp, turnOn, type ListedTool } from './mcp'
import { checkNotion } from './notion'
import { dropConnection, lockSecret, markExpired, newOwnId, putConnection, savedConnection, savedConnections, unlockSecret } from './store'
import { ConnectionError, KIND_LABEL, type SavedConnection, type Secret } from './types'

let pending: AbortController | null = null

/** A new sign-in in the browser; an older one still waiting is cancelled. */
function begin(): AbortSignal {
  pending?.abort()
  pending = new AbortController()
  return pending.signal
}

function end(): void {
  pending = null
}

const providerLabel = (): string => serviceById(serviceAt(getStored().baseUrl)).label

const ONLINE: ConnectionKind[] = ['google', 'gmail', 'microsoft', 'slack', 'canvas', 'notion', 'mcp']
/** The ones with a "Let Otty add things" switch (D-107). */
const SWITCHED = new Set<ConnectionKind>(['apple', 'google', 'microsoft', 'notion'])
/** The permission a sign-in must have come back with for the switch to be on. */
const WRITE_SCOPE: Partial<Record<ConnectionKind, string>> = { google: 'calendar.events', microsoft: 'Calendars.ReadWrite' }

/** A sign-in for one of the built-ins, with or without the permission to change things. */
function signIn(kind: ConnectionKind, writes: boolean): Promise<Secret> {
  if (kind === 'google') return signInGoogle(begin(), writes ? GOOGLE_SCOPES.calendarWrite : GOOGLE_SCOPES.calendar)
  if (kind === 'gmail') return signInGoogle(begin(), GOOGLE_SCOPES.mail)
  if (kind === 'microsoft') return signInMicrosoft(begin(), writes ? MICROSOFT_SCOPES.write : MICROSOFT_SCOPES.read)
  return signInSlack(begin())
}

/** Whether this build has the service's app id. */
const built = (kind: ConnectionKind): boolean =>
  kind === 'google' || kind === 'gmail' ? Boolean(googleClient()) : kind === 'microsoft' ? Boolean(microsoftClient()) : kind === 'slack' ? Boolean(slackClient()) : true
import { connectionWords } from './words'
const offWords = () => t('Off while Otty uses a model on this Mac.')

/** What a window sees of one connection. Never a token. */
export function viewOf(c: SavedConnection): ConnectionView {
  const tools = c.tools ?? []
  const status: ConnectionView['status'] = c.expired
    ? 'needs-sign-in'
    : tools.some((t) => t.changed)
      ? 'changed'
      : ONLINE.includes(c.kind) && webOff()
        ? 'off'
        : 'on'
  // Only Canvas and the user's own have an address of their own.
  const hosts: Partial<Record<ConnectionKind, string>> = { google: 'www.googleapis.com', gmail: 'gmail.googleapis.com', microsoft: 'graph.microsoft.com', slack: 'slack.com', notion: 'api.notion.com' }
  const host = hosts[c.kind] ?? (c.url ? new URL(c.url).host : '')
  const reads: Record<ConnectionKind, string> = {
    apple: t('Reads your calendars and reminders on this Mac'),
    google: t('Reads your Google calendars'),
    gmail: t('Reads your mail and writes drafts. It never sends.'),
    applemail: t('Reads Mail’s inboxes on this Mac and writes drafts. It never sends.'),
    microsoft: t('Reads your Outlook calendar and mail. It never sends.'),
    slack: t('Reads and searches your Slack messages'),
    canvas: t('Reads what’s due and announcements at {host}', { host }),
    notion: t('Reads pages you’ve shared with Otty'),
    mcp: t('{n} of {total} tools on · {host}', { n: tools.filter((x) => x.on).length, total: tools.length, host })
  }
  const privacy = (c.kind === 'apple' || c.kind === 'applemail') && webOff() ? t('Stays on this Mac.') : t('What Otty reads goes to {service} with your question, and shows in What left your Mac.', { service: providerLabel() })
  const toolViews: ConnectionToolView[] = c.kind === 'mcp'
    ? tools.map((t) => ({ name: t.name, title: t.title, description: t.description, on: t.on, readOnly: t.readOnly, changed: Boolean(t.changed) }))
    : []
  return { id: c.id, kind: c.kind, label: c.label, host, status, reads: reads[c.kind], privacy, tools: toolViews, ...(SWITCHED.has(c.kind) ? { writes: Boolean(c.writes) } : {}) }
}

export function connectionsState(): ConnectionsState {
  const saved = savedConnections()
  const have = new Set(saved.map((c) => c.kind))
  const offers: ConnectionOffer[] = (['apple', 'google', 'gmail', 'applemail', 'microsoft', 'slack', 'canvas', 'notion'] as const)
    .filter((kind) => !have.has(kind))
    .map((kind) => {
      if (!built(kind)) return { kind, available: false, why: t('Not set up in this build.') }
      if (ONLINE.includes(kind) && webOff()) return { kind, available: false, why: offWords() }
      return { kind, available: true }
    })
  return { connected: saved.map(viewOf), offers, online: !webOff() }
}

function done(id: string, message: string): ConnectResult {
  return { ok: true, message, view: viewOf(savedConnection(id)!) }
}

function unexpired(c: SavedConnection): SavedConnection {
  const { expired: _old, ...rest } = c
  return rest
}

/** Turns any failure into words for the form. Nothing else leaves a connect call. */
async function guarded(fn: () => Promise<ConnectResult>): Promise<ConnectResult> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof ConnectionError) return { ok: false, message: connectionWords(err.message) }
    console.warn('Connecting failed', (err as Error).name)
    return { ok: false, message: t('Something went wrong connecting. Try again.') }
  } finally {
    end()
  }
}

async function connectNow(req: ConnectRequest): Promise<ConnectResult> {
  if (ONLINE.includes(req.kind) && webOff()) return { ok: false, message: offWords() }
  const added = Date.now()
  switch (req.kind) {
    case 'apple': {
      if (!(await appleAccess())) throw new ConnectionError('Otty isn’t allowed to read your calendars. Turn it on in System Settings › Privacy & Security › Calendars.', 'denied')
      putConnection({ id: 'apple', kind: 'apple', label: KIND_LABEL.apple, auth: 'none', added })
      return done('apple', t('Connected. Ask “what’s on tomorrow?” to try it.'))
    }
    case 'google':
    case 'gmail':
    case 'microsoft':
    case 'slack': {
      const secret = await signIn(req.kind, false)
      putConnection({ id: req.kind, kind: req.kind, label: KIND_LABEL[req.kind], auth: 'oauth', secret: lockSecret(secret), added })
      const tries = {
        google: t('Connected. Ask “what’s on tomorrow?” to try it.'),
        gmail: t('Connected. Ask “any new mail today?” to try it.'),
        microsoft: t('Connected. Ask “any new mail today?” to try it.'),
        slack: t('Connected. Ask “what did I miss in Slack?” to try it.')
      }
      return done(req.kind, tries[req.kind])
    }
    case 'applemail': {
      await appleMailCheck()
      putConnection({ id: 'applemail', kind: 'applemail', label: KIND_LABEL.applemail, auth: 'none', added })
      return done('applemail', t('Connected. Ask “any new mail today?” to try it.'))
    }
    case 'canvas': {
      const origin = canvasOrigin(req.url)
      const token = req.token.trim()
      const name = await checkCanvas(origin, token)
      putConnection({ id: 'canvas', kind: 'canvas', label: 'Canvas', url: origin, auth: 'token', secret: lockSecret({ token }), added })
      return done('canvas', t('Connected as {name}. Ask “what’s due this week?” to try it.', { name }))
    }
    case 'notion': {
      const token = req.token.trim()
      const name = await checkNotion(token)
      putConnection({ id: 'notion', kind: 'notion', label: 'Notion', auth: 'token', secret: lockSecret({ token }), added })
      return done('notion', t('Connected to {name}. Ask about a page you’ve shared with Otty.', { name }))
    }
    case 'mcp': {
      const url = checkAddress(req.url).href
      const id = newOwnId()
      const label = req.name.trim().slice(0, 40) || new URL(url).host
      const base: SavedConnection = { id, kind: 'mcp', label, url, auth: req.auth, tools: [], added }
      try {
        if (req.auth === 'token') {
          const token = req.token?.trim()
          if (!token) throw new ConnectionError('Paste the key first.', 'bad')
          putConnection({ ...base, secret: lockSecret({ token }) })
        } else if (req.auth === 'oauth') {
          putConnection(base)
          await signInMcp(base, begin())
        } else putConnection(base)
        const tools = reconcile([], await listTools(savedConnection(id) ?? base))
        putConnection({ ...(savedConnection(id) ?? base), tools })
      } catch (err) {
        dropConnection(id)
        forgetClient(id)
        throw err
      }
      return done(id, t('Added. Turn on the tools you want Otty to use.'))
    }
  }
}

export function connect(req: ConnectRequest): Promise<ConnectResult> {
  // D-73: a new connection's calendar shows at once, not after the cached read runs out.
  return guarded(() => connectNow(req)).finally(clearCalendarCache)
}

export function cancelConnect(): void {
  pending?.abort()
}

/** Turns one of the user's own tools on or off. Turning on pins the copy the server listed now (decision 7). */
export async function setTool(id: string, tool: string, on: boolean): Promise<ConnectResult> {
  const c = savedConnection(id)
  if (!c || c.kind !== 'mcp') return { ok: false, message: t('That connection is gone.') }
  const tools = (c.tools ?? []).map((t) => (t.name === tool ? turnOn(t, on) : t))
  putConnection({ ...c, tools })
  return { ok: true, message: '', view: viewOf(savedConnection(id)!) }
}

async function recheckNow(id: string): Promise<ConnectResult> {
  const c = savedConnection(id)
  if (!c || c.kind !== 'mcp') throw new ConnectionError(t('That connection is gone.'), 'bad')
  let listed: ListedTool[]
  try {
    listed = await listTools(c)
  } catch (err) {
    if (err instanceof ConnectionError && err.kind === 'auth') markExpired(id)
    throw err
  }
  const old = c.tools ?? []
  const tools = reconcile(old, listed)
  putConnection({ ...unexpired(c), tools })
  const n = tools.filter((t) => t.changed && !old.find((o) => o.name === t.name)?.changed).length
  const message = n ? n === 1 ? t('1 tool changed since you turned them on, so they’re off until you check them.') : t('{n} tools changed since you turned them on, so they’re off until you check them.', { n }) : t('Up to date.')
  return { ok: true, message, view: viewOf(savedConnection(id)!) }
}

export function recheck(id: string): Promise<ConnectResult> {
  return guarded(() => recheckNow(id))
}

async function signInAgainNow(id: string): Promise<ConnectResult> {
  const c = savedConnection(id)
  if (c && (c.kind === 'google' || c.kind === 'gmail' || c.kind === 'microsoft' || c.kind === 'slack')) {
    const secret = await signIn(c.kind, Boolean(c.writes))
    putConnection({ ...unexpired(c), secret: lockSecret(secret) })
    return { ok: true, message: t('Signed in again.'), view: viewOf(savedConnection(id)!) }
  }
  if (c?.kind === 'mcp' && c.auth === 'oauth') {
    await signInMcp(c, begin())
    markExpired(id, false)
    return recheckNow(id)
  }
  return { ok: false, message: t('Disconnect it, then connect it again with a new key.') }
}

/** "Let Otty add things". Google and Microsoft only give the permission in a new sign-in, asked for only now. */
export function setWrites(id: string, on: boolean): Promise<ConnectResult> {
  return guarded(async () => {
    const c = savedConnection(id)
    if (!c || !SWITCHED.has(c.kind)) return { ok: false, message: t('That connection is gone.') }
    const scope = WRITE_SCOPE[c.kind]
    if (on && scope) {
      if (webOff()) return { ok: false, message: offWords() }
      const secret = await signIn(c.kind, true)
      if (!secret.scope?.includes(scope)) return { ok: false, message: t('The permission to add things wasn’t given, so Otty can still only read.') }
      putConnection({ ...unexpired(c), secret: lockSecret(secret), writes: true })
    } else putConnection({ ...c, writes: on })
    return { ok: true, message: '', view: viewOf(savedConnection(id)!) }
  })
}

export function signInAgain(id: string): Promise<ConnectResult> {
  return guarded(() => signInAgainNow(id))
}

export async function removeConnection(id: string): Promise<ConnectionsState> {
  const c = savedConnection(id)
  // Google takes back Otty's whole grant at once, so it's only asked when no other Google connection is left.
  const shared = savedConnections().some((x) => x.id !== id && (x.kind === 'google' || x.kind === 'gmail'))
  if ((c?.kind === 'google' || c?.kind === 'gmail') && !shared) {
    try {
      await revokeGoogle(unlockSecret(c))
    } catch (err) {
      console.warn('Could not revoke the Google sign-in', (err as Error).name)
    }
  }
  if (c?.kind === 'slack') await revokeSlack(authFor('slack'))
  if (c?.kind === 'mcp') forgetClient(id)
  dropConnection(id)
  clearCalendarCache()
  return connectionsState()
}

/** Checks every connection of the user's own again, one after another, at launch (and from Check again). */
export async function refreshAll(): Promise<void> {
  if (webOff()) return
  for (const c of savedConnections()) if (c.kind === 'mcp') await recheck(c.id)
}
