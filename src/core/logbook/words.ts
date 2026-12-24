import type { LogControl, LogView, SentItem, SentKind } from '../../shared/types'
import { repeatWords } from '../../shared/repeat'
import { describeWhen } from '../../shared/when'
import type { Job } from '../jobs/types'
import type { ActionRow } from '../ledger'
import { t, uiLocale } from '../../shared/i18n'
import { errorWords } from './errorWords'

// Every word the Logbook shows (D-63, Spec 04), in one place in main: one verb first, past tense for what happened
// and present for what's waiting, and times only from `describeWhen` and one locale (UX_REVIEW #12).

const DAY = 86_400_000
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0)
const daysFrom = (at: number, now: number) => Math.round((midnight(at) - midnight(now)) / DAY)

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** A job split into parts (D-100). */
export const readingLine = (n: number): string => (n === 1 ? t('Reading 1 thing') : t('Reading {n} things at once', { n }))

export function partState(job: Job): string {
  if (job.status === 'done') return t('Done')
  if (job.status === 'failed') return t('Couldn’t finish')
  if (job.status === 'waiting') return t('Needs your OK')
  if (job.status === 'paused') return t('Paused')
  return job.status === 'queued' ? t('Waiting its turn') : t('Reading…')
}

export const clock = (at: number): string => new Date(at).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' })

/** "3:44", without AM or PM, for the ledger's 44 px time column (Spec 04); sentences keep `clock`. */
export const shortClock = (at: number): string =>
  new Intl.DateTimeFormat(uiLocale(), { hour: 'numeric', minute: '2-digit' })
    .formatToParts(at)
    .filter((p) => p.type !== 'dayPeriod')
    .map((p) => p.value)
    .join('')
    .trim()

/** "Today", "Yesterday", "Tomorrow", "Monday" within a week, then "Tue 11 Nov". */
export function dayTitle(at: number, now: number): string {
  const days = daysFrom(at, now)
  if (days === 0) return t('Today')
  if (days === -1) return t('Yesterday')
  if (days === 1) return t('Tomorrow')
  if (Math.abs(days) < 7) return new Date(at).toLocaleDateString(uiLocale(), { weekday: 'long' })
  return new Date(at).toLocaleDateString(uiLocale(), { weekday: 'short', day: 'numeric', month: 'short' })
}

/** The local day, as "2026-11-19", which also sorts. */
export const dayKey = (at: number): string => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Coming up's time column: "in 2 h", "Thu", "daily". */
export function soonTime(job: Job, now: number): string {
  if (job.repeat) return job.repeat.every === 'week' ? t('weekly') : t('daily')
  const due = job.dueAt ?? now
  const hours = Math.round((due - now) / 3_600_000)
  if (due - now < 60 * 60_000) return t('in {n} min', { n: Math.max(1, Math.round((due - now) / 60_000)) })
  if (hours < 12) return t('in {n} h', { n: hours })
  return daysFrom(due, now) === 0 ? clock(due) : new Date(due).toLocaleDateString(uiLocale(), { weekday: 'short' })
}

// What left the Mac (D-31): moved here from the renderer's SentList.

export const SENT_GLYPHS: Record<SentKind, string> = {
  question: 'comment',
  job: 'lookup',
  title: 'edit',
  explain: 'book-open-reader',
  check: 'plug-connection',
  search: 'search',
  page: 'globe',
  connection: 'plug-connection',
  morning: 'sun',
  picture: 'picture',
  feature: 'apps'
}

/** "Asked DeepSeek: Budget.xlsx · 3 keys hidden", and the part to show in bold. */
export function sentLine(item: SentItem): { first: string; strong?: string } {
  const service = t(item.service)
  const what = item.what
  // D-54: checked before `local`, since Apple's reads are on this Mac and still went to the connection.
  if (item.kind === 'connection') return { first: t('{what} from {service}', { what: what || t('Read something'), service }), strong: what || undefined }
  if (item.local) {
    if (item.kind === 'question') return { first: what ? t('Asked the model on this Mac: {what}', { what }) : t('Asked the model on this Mac') }
    return { first: what ? t('Used the model on this Mac: {what}', { what }) : t('Used the model on this Mac') }
  }
  switch (item.kind) {
    case 'question':
      return { first: what ? t('Asked {service}: {what}', { service, what }) : t('Asked {service}', { service }) }
    case 'job':
      return { first: what ? t('Looked into something with {service}: {what}', { service, what }) : t('Looked into something with {service}', { service }) }
    case 'title':
      return { first: t('Asked {service} for a chat title', { service }) }
    case 'morning':
      return { first: t('Asked {service} to plan your morning note', { service }) }
    case 'picture':
      return { first: t('Sent {service} a description for a picture', { service }) }
    case 'feature':
      return { first: what ? t('Asked {service} for your feature {name}', { service, name: what }) : t('Asked {service} to build a feature', { service }) }
    case 'explain':
      return { first: t('Asked {service} to explain “{what}”', { service, what: what ?? '' }), strong: what }
    case 'check':
      return { first: t('Checked the connection to {service}', { service }) }
    case 'search':
      return what ? { first: t('Searched {service} for “{what}”', { service, what }), strong: what } : { first: t('{service} searched the web', { service }) }
    case 'page': {
      const page = what || item.host || ''
      return service === item.host
        ? { first: t('Read {page}', { page }), strong: page }
        : { first: t('Read {page} through {service}', { page: what || t('a page'), service }), strong: what || undefined }
    }
  }
}

/** Where it went, and what it was part of: "DeepSeek search · Train times to Sendai". */
export function sentWhere(item: SentItem, partOf?: string): string {
  const parts: string[] = []
  if (item.local) parts.push(t('nothing left your Mac'))
  else parts.push(item.kind === 'search' ? t('{service} search', { service: t(item.service) }) : item.host && item.host !== item.service ? item.host : t(item.service))
  if (item.count > 1) parts.push(item.kind === 'job' ? t('{n} requests', { n: item.count }) : t('{n} rounds', { n: item.count }))
  if (partOf) parts.push(partOf)
  return parts.join(' · ')
}

/** Why something was sent, in one sentence. */
export function sentWhy(item: SentItem, job?: Job, chat?: string): string {
  if (job) return t('Your look-up “{title}” needed it.', { title: job.title })
  switch (item.kind) {
    case 'question':
      return chat ? t('You asked a question in “{chat}”.', { chat }) : t('You asked a question.')
    case 'search':
    case 'page':
      return chat ? t('Otty looked this up while answering in “{chat}”.', { chat }) : t('Otty looked this up while answering you.')
    case 'picture':
      return chat ? t('You asked for a picture in “{chat}”.', { chat }) : t('You asked for a picture.')
    case 'explain':
      return t('You asked what “{what}” means.', { what: item.what ?? '' })
    case 'title':
      return t('Otty named a chat, so you can find it later.')
    case 'feature':
      return item.what ? t('One of your features asked for help.') : t('You asked Otty to build a feature.')
    case 'morning':
      return t('You asked for a morning note: your day’s events and what Otty knows about you went to plan it.')
    case 'check':
      return t('You checked the connection in Settings.')
    case 'job':
      return t('A look-up needed it.')
    case 'connection':
      return t('Otty checked one of your connections to answer you.')
  }
}

// What Otty changed and noted (D-46).

const MEMORY_TOOLS = new Set(['remember', 'forget'])
export const isNote = (r: ActionRow): boolean => MEMORY_TOOLS.has(r.tool)

export function changeGlyph(r: ActionRow): string {
  if (r.tool === 'rewind') return 'time-past'
  if (isNote(r)) return 'notebook'
  if (r.tool === 'create_reminder') return 'alarm-clock'
  if (r.tool === 'start_job' || r.tool === 'schedule_job') return 'lookup'
  if (r.tool === 'change_files') return 'folder'
  if (r.tool === 'copy_to_clipboard') return 'copy-alt'
  if (r.tool === 'open_url') return 'globe'
  return r.tool.startsWith('step:') ? 'list-check' : 'check-circle'
}

/** What happened to it, after where it was: "can't be undone", "you said no". */
export function changeState(r: ActionRow): string {
  if (r.status === 'failed') return t('didn’t work')
  if (r.status === 'denied') return t('you said no')
  if (r.status === 'running') return t('didn’t finish')
  if (r.undoneAt) return t('undone')
  return r.undo === 'none' || !r.ref ? t('can’t be undone') : ''
}

export function changeWhy(r: ActionRow, chat?: string): string {
  if (r.tool === 'rewind') return t('You pressed Rewind.')
  if (isNote(r)) return chat ? t('Otty kept this from what you said in “{chat}”. It never keeps what only a page or a file said.', { chat }) : t('Otty kept this from what you said. It never keeps what only a page or a file said.')
  if (r.tool.startsWith('step:')) return chat ? t('You pressed a step’s button in “{chat}”.', { chat }) : t('You pressed a step’s button.')
  return chat ? t('You said yes on a card in “{chat}”.', { chat }) : t('You said yes on a card.')
}

export const undoControl = (): LogControl => ({ kind: 'undo', label: t('Undo') })

// Look-ups and checks (D-22, D-27, D-34).

export function jobFirst(job: Job, held: boolean): { first: string; strong: string; tone?: 'wait' | 'fail' } {
  const title = job.title
  if (held && (job.status === 'working' || job.status === 'queued')) return { first: t('Paused: “{title}”', { title }), strong: title }
  switch (job.status) {
    case 'scheduled':
      return job.repeat ? { first: t('Checks “{title}”', { title }), strong: title } : { first: t('Will look into “{title}”', { title }), strong: title }
    case 'queued':
      return { first: t('Waiting its turn: “{title}”', { title }), strong: title }
    case 'working':
      return { first: t('Looking into “{title}”', { title }), strong: title }
    case 'waiting': {
      const host = hostIn(job.waitUrl)
      return { first: t('Waiting: read {host}?', { host }), strong: host, tone: 'wait' }
    }
    case 'paused':
      return { first: t('Waiting for you: “{title}”', { title }), strong: title, tone: 'wait' }
    case 'done':
      return { first: t('Looked into “{title}”', { title }), strong: title }
    case 'failed':
      return { first: t('Couldn’t finish “{title}”', { title }), strong: title, tone: 'fail' }
  }
}

export function jobSecond(job: Job, now: number): string {
  if (job.status === 'scheduled' && job.dueAt)
    return job.repeat ? t('{repeat} · next {when}', { repeat: capital(repeatWords(job.repeat, job.dueAt)), when: describeWhen(job.dueAt, now) }) : capital(describeWhen(job.dueAt, now))
  if (job.status === 'waiting') return t('Part of “{title}”', { title: job.title })
  if (job.error) return errorWords(job)
  const pages = !job.lookups ? t('Nothing read yet') : job.lookups === 1 ? t('1 page read') : t('{n} pages read', { n: job.lookups })
  if (job.status === 'done') {
    const late = job.ranLate && job.dueAt ? ` · ${t('a little late, it was due {when}', { when: describeWhen(job.dueAt, job.updatedAt) })}` : ''
    return `${pages}${job.partial ? ` · ${t('only part of the answer')}` : ''}${late}`
  }
  return pages
}

export function jobWhy(job: Job, chat: string | undefined, now: number): string {
  if (job.status === 'waiting') return t('Your look-up “{title}” found this page and needs your OK to read it.', { title: job.title })
  if (job.status === 'paused' && job.error) return errorWords(job)
  if (job.scope) return t('Something you asked Otty to do for you. It changes nothing.')
  if (job.seriesId || job.repeat) return t('A regular check you set up on a card. It reads public pages and changes nothing.')
  if (job.dueAt && job.status === 'scheduled') {
    const when = describeWhen(job.dueAt, now)
    return chat ? t('You asked for this on a card in “{chat}”. It looks {when}.', { chat, when }) : t('You asked for this on a card. It looks {when}.', { when })
  }
  return chat ? t('You asked for this on a card in “{chat}”. It reads public pages and changes nothing.', { chat }) : t('You asked for this on a card. It reads public pages and changes nothing.')
}

/** A look-up with a card in the chat that started it (D-87): its question is answered there, so this opens that chat. */
export const inChat = (job: Job): boolean => Boolean(job.sourceThread && !job.seriesId && !job.repeat)

const openWork = (): LogControl => ({ kind: 'open-work', label: t('Open chat'), primary: true })

/** The buttons a look-up's state allows, the primary one being what the state calls for. */
export function jobControls(job: Job, held: boolean, overCap: boolean): LogControl[] {
  const out: LogControl[] = []
  const live = job.status === 'scheduled' || job.status === 'queued' || job.status === 'working' || job.status === 'waiting' || job.status === 'paused'
  if (job.status === 'waiting') out.push(...(inChat(job) ? [openWork()] : [{ kind: 'allow', label: t('Allow'), primary: true } as const, { kind: 'deny', label: t('Don’t allow') } as const]))
  if (held && (job.status === 'working' || job.status === 'queued')) out.push({ kind: 'carry-on', label: t('Carry on'), primary: true })
  else if (job.status === 'paused') out.push({ kind: 'resume', label: overCap ? t('Run it anyway') : t('Keep going'), primary: true })
  if (job.status === 'failed') out.push({ kind: 'retry', label: t('Try again'), primary: true })
  if (job.resultThread) out.push({ kind: 'open', label: t('Open the report') })
  if (live) out.push({ kind: 'stop', label: job.repeat ? t('Stop repeating') : job.status === 'scheduled' ? t('Cancel') : t('Stop') })
  return out
}

/** The one action a look-up's line carries, if any. */
export function jobAction(job: Job, held: boolean): LogControl | undefined {
  if (job.status === 'waiting' && inChat(job)) return openWork()
  if (job.status === 'waiting' || job.status === 'paused') return { kind: 'decide', label: t('Decide') }
  if (held && (job.status === 'working' || job.status === 'queued')) return undefined
  if (job.status === 'scheduled') return { kind: 'stop', label: job.repeat ? t('Stop') : t('Cancel') }
  return undefined
}

function hostIn(url?: string): string {
  try {
    return url ? new URL(url).host : t('a page')
  } catch {
    return t('a page')
  }
}

export function viewNames(): Record<LogView, { name: string; description?: string; empty: string }> {
  return {
    wait: { name: t('Needs you'), empty: t('Nothing needs you.') },
    next: { name: t('Coming up'), empty: t('Nothing planned. Try “check this page again tomorrow at 9”.') },
    all: { name: t('Everything'), empty: t('When Otty looks into something, sends something or changes something, it’s written down here.') },
    sent: {
      name: t('What left my Mac'),
      description: t('Questions, searches, pages'),
      empty: t('Nothing has left your Mac yet. When Otty asks your service, searches or reads a page, it’s listed here: where it went, and why.')
    },
    changed: {
      name: t('What Otty changed'),
      description: t('Reminders, looks, steps'),
      empty: t('Otty hasn’t changed anything yet. When it adds a reminder or presses a button for you, it’s listed here, with whether it can be undone.')
    },
    noted: { name: t('What Otty noted'), description: t('Learned, updated, forgot'), empty: t('Otty hasn’t noted anything yet.') }
  }
}

export function pausedLine(until: number | null, now: number): string {
  return until ? t('Otty is paused until {when}. Nothing runs on its own.', { when: describeWhen(until, now) }) : t('Otty is paused. Nothing runs on its own until you let it carry on.')
}
