// D-107: changes through a connection. Each asks with a card showing exactly what will be written and where, is offered
// only when that connection's own switch is on, and leaves a link that undoes it. No guests are ever added.
import { t } from '../../shared/i18n'
import { writeCard } from '../cards'
import { permit } from '../policy'
import { declined, text, type Args, type Setup, type Tool, type ToolOutcome } from '../tools'
import { appleAdd, appleEvent, appleMove, appleRemind, appleReminder, appleRemove, appleTick, appleUnremind } from './apple'
import { gmailRemoveDraft } from './gmail'
import { googleAdd, googleEvent, googleMove, googleRemove } from './google'
import { microsoftAdd, microsoftEvent, microsoftMove, microsoftRemove, microsoftRemoveDraft } from './microsoft'
import { notionAdd, notionArchive, notionTitle } from './notion'
import { attempt, authFor, fmtDay, fmtTime, fn, note, online, tokenOf, usable } from './tools'
import { eventStore } from '../calendar/hub'
import { savedConnection } from './store'
import { ConnectionError, KIND_LABEL, type NewEvent, type OneEvent } from './types'

type CalendarId = 'google' | 'apple' | 'microsoft'
const CALENDARS: Record<CalendarId, { name: string; host: string }> = {
  google: { name: 'Google Calendar', host: 'www.googleapis.com' },
  apple: { name: 'Apple Calendar', host: 'this Mac' },
  microsoft: { name: 'Outlook Calendar', host: 'graph.microsoft.com' }
}

const writable = (id: string): boolean => Boolean(usable(id)?.writes) && (id === 'apple' || online())
const calendars = (setup: Setup): CalendarId[] => (Object.keys(CALENDARS) as CalendarId[]).filter((id) => setup.writes?.has(id) && (id === 'apple' || setup.web !== 'off'))

const NOT_ON = 'That isn’t turned on. The user can turn on “Let Otty add things” for it in Settings › Connections.'
const fail = (result: string): ToolOutcome => ({ result, status: 'error' })

const TIME = { type: 'string', description: '“YYYY-MM-DDTHH:MM” in the user’s time zone, or “YYYY-MM-DD” for an all-day event' }

/** A local time from the model, or null. */
function timeOf(s: string): { at: number; day: boolean } | null {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/)
  if (!m) return null
  const [, y, mo, d, h, mi] = m.map(Number)
  const day = m[4] === undefined
  const date = new Date(y, mo - 1, d, day ? 0 : h, day ? 0 : mi)
  return date.getMonth() === mo - 1 && date.getDate() === d ? { at: date.getTime(), day } : null
}

/** Start and end, or why not. An all-day event's end is the midnight after its last day. */
function times(args: Args): { start: number; end: number; allDay: boolean } | string {
  const a = timeOf(text(args, 'start'))
  const b = timeOf(text(args, 'end'))
  if (!a || !b || a.day !== b.day) return 'Times must look like 2026-12-01T14:00, or 2026-12-01 for all day.'
  const end = b.day ? new Date(b.at).setDate(new Date(b.at).getDate() + 1) : b.at
  if (end <= a.at) return 'The end must be after the start.'
  if (end - a.at > 14 * 86_400_000) return 'An event can be at most 14 days long.'
  return { start: a.at, end, allDay: a.day }
}

const span = (start: number, end: number, allDay: boolean): string => {
  if (!allDay) return `${fmtDay(start)}, ${fmtTime(start)}–${fmtDay(start) === fmtDay(end) ? '' : `${fmtDay(end)}, `}${fmtTime(end)}`
  const last = end - 1
  return fmtDay(start) === fmtDay(last) ? fmtDay(start) : `${fmtDay(start)} – ${fmtDay(last)}`
}

const rows = (...pairs: [string, string][]) => pairs.filter(([, value]) => value).map(([label, value]) => ({ label, value }))

const link = (to: Link, label: string) => ({ ref: JSON.stringify(to), label })

const calendarAdd: Tool = {
  offer: (setup) => {
    const on = calendars(setup)
    if (!on.length) return null
    return fn(
      'calendar_add',
      `Add an event to the user’s ${on.map((c) => CALENDARS[c].name).join(' or ')}, after they confirm on a card. It never invites anyone. For Otty’s own calendar use plan_event.`,
      {
        title: { type: 'string' },
        start: TIME,
        end: TIME,
        place: { type: 'string' },
        notes: { type: 'string' },
        ...(on.length > 1 ? { calendar: { type: 'string', enum: on, description: 'The one the user picked. Ask if they haven’t said.' } } : {})
      },
      ['title', 'start', 'end']
    )
  },
  label: (args) => ({ icon: 'calendar-plus', label: t('Adding “{title}” to your calendar', { title: text(args, 'title') }) }),
  undo: 'link',
  async run(args, ctx) {
    const on = (Object.keys(CALENDARS) as CalendarId[]).filter(writable)
    const picked = text(args, 'calendar') || (on.length === 1 ? on[0] : '')
    if (!on.length) return fail(NOT_ON)
    if (!picked) return fail(`Ask the user which calendar: ${on.map((c) => CALENDARS[c].name).join(' or ')}.`)
    const id = on.find((c) => c === picked)
    if (!id) return fail(NOT_ON)
    const when = times(args)
    if (typeof when === 'string') return fail(when)
    const e: NewEvent = { ...when, title: text(args, 'title').trim().slice(0, 200), place: text(args, 'place').trim().slice(0, 200), notes: text(args, 'notes').trim().slice(0, 2000) }
    if (!e.title) return fail('An event needs a title.')
    const card = () =>
      writeCard({
        icon: 'calendar-plus',
        title: t('Add this to {calendar}?', { calendar: CALENDARS[id].name }),
        yes: t('Add it'),
        verb: t('Added to {calendar}', { calendar: CALENDARS[id].name }),
        item: e.title,
        rows: rows([t('Title'), e.title], [t('When'), span(e.start, e.end, e.allDay)], [t('Place'), e.place!]),
        body: e.notes || undefined
      })
    if (!(await permit('calendar_add', ctx, card))) return declined
    const got = await attempt(id, CALENDARS[id].name, () => (id === 'apple' ? appleAdd(e) : id === 'google' ? googleAdd(authFor('google'), e) : microsoftAdd(authFor('microsoft'), e)))
    if ('words' in got) return fail(got.words)
    note(ctx, CALENDARS[id].name, CALENDARS[id].host, id === 'apple', t('Added an event'))
    return {
      result: `Added “${e.title}” to ${CALENDARS[id].name}, ${span(e.start, e.end, e.allDay)}.`,
      status: 'done',
      undo: link({ k: 'event', c: id, id: got.value.id, etag: got.value.etag }, t('Remove “{title}”', { title: e.title }))
    }
  }
}

export const eventOf = (c: CalendarId, id: string): Promise<OneEvent> => (c === 'apple' ? appleEvent(id) : c === 'google' ? googleEvent(authFor('google'), id) : microsoftEvent(authFor('microsoft'), id))

/** Moves it only while it's as it was (`etag`). Null when it has changed. */
export async function moveEvent(c: CalendarId, id: string, etag: string, start: number, end: number, allDay: boolean): Promise<{ id: string; etag: string } | null> {
  if (c === 'apple') return appleMove(id, etag, start, end)
  const next = c === 'google' ? await googleMove(authFor('google'), id, etag, start, end, allDay) : await microsoftMove(authFor('microsoft'), id, etag, start, end, allDay)
  return next === null ? null : { id, etag: next }
}

const calendarMove: Tool = {
  offer: (setup) =>
    calendars(setup).length
      ? fn('calendar_move', 'Move one of the user’s events to a new time, after they confirm on a card. Only an event with no other guests. Take its id from calendar_events.', { id: { type: 'string' }, start: TIME, end: TIME }, ['id', 'start', 'end'])
      : null,
  label: () => ({ icon: 'calendar-clock', label: t('Moving an event') }),
  undo: 'link',
  async run(args, ctx) {
    const [, c, at] = text(args, 'id').match(/^(google|apple|microsoft):(.+)$/) ?? []
    const id = c as CalendarId
    if (!id) return fail('Use an id from calendar_events.')
    if (!writable(id)) return fail(NOT_ON)
    const when = times(args)
    if (typeof when === 'string') return fail(when)
    const got = await attempt(id, CALENDARS[id].name, () => eventOf(id, at))
    if ('words' in got) return fail(got.words)
    const e = got.value
    if (e.guests) return fail('Other people are in that event, so Otty won’t move it.')
    if (e.allDay !== when.allDay) return fail('Keep it all-day or timed, as it is now.')
    const card = () =>
      writeCard({
        icon: 'calendar-clock',
        title: t('Move this event?'),
        yes: t('Move it'),
        verb: t('Moved'),
        item: e.title,
        rows: rows([t('Event'), e.title], [t('Was'), span(e.start, e.end, e.allDay)], [t('Becomes'), span(when.start, when.end, when.allDay)], [t('Calendar'), CALENDARS[id].name])
      })
    if (!(await permit('calendar_move', ctx, card))) return declined
    const moved = await attempt(id, CALENDARS[id].name, () => moveEvent(id, at, e.etag, when.start, when.end, when.allDay))
    if ('words' in moved) return fail(moved.words)
    if (!moved.value) return fail('It has been changed since, so Otty left it.')
    note(ctx, CALENDARS[id].name, CALENDARS[id].host, id === 'apple', t('Moved an event'))
    return {
      result: `Moved “${e.title}” to ${span(when.start, when.end, when.allDay)}.`,
      status: 'done',
      undo: link({ k: 'move', c: id, ...moved.value, start: e.start, end: e.end, allDay: e.allDay }, t('Move “{title}” back', { title: e.title }))
    }
  }
}

const reminderAdd: Tool = {
  offer: (setup) =>
    setup.writes?.has('apple')
      ? fn('reminder_add', 'Add a reminder to a list in Apple Reminders, after the user confirms on a card.', { title: { type: 'string' }, due: { type: 'string', description: 'Optional, “YYYY-MM-DDTHH:MM”' }, list: { type: 'string', description: 'Optional list name' } }, ['title'])
      : null,
  label: (args) => ({ icon: 'bell', label: t('Adding the reminder “{title}”', { title: text(args, 'title') }) }),
  undo: 'link',
  async run(args, ctx) {
    if (!writable('apple')) return fail(NOT_ON)
    const title = text(args, 'title').trim().slice(0, 200)
    const list = text(args, 'list').trim().slice(0, 100)
    const due = text(args, 'due') ? timeOf(text(args, 'due')) : null
    if (!title) return fail('A reminder needs a title.')
    if (text(args, 'due') && !due) return fail('The due time must look like 2026-12-01T14:00.')
    const card = () =>
      writeCard({
        icon: 'bell',
        title: t('Add this reminder?'),
        yes: t('Add it'),
        verb: t('Added'),
        item: title,
        rows: rows([t('Reminder'), title], [t('Due'), due ? span(due.at, due.at, due.day).split('–')[0] : ''], [t('List'), list || t('Your usual list')])
      })
    if (!(await permit('reminder_add', ctx, card))) return declined
    const got = await attempt('apple', 'Apple Reminders', () => appleRemind(title, due?.at, list))
    if ('words' in got) return fail(got.words)
    note(ctx, 'Apple Reminders', 'this Mac', true, t('Added a reminder'))
    return { result: `Added the reminder “${title}” to ${got.value.list || 'Reminders'}.`, status: 'done', undo: link({ k: 'reminder', id: got.value.id }, t('Remove the reminder “{title}”', { title })) }
  }
}

const reminderDone: Tool = {
  offer: (setup) =>
    setup.writes?.has('apple') ? fn('reminder_done', 'Tick off one of the user’s reminders, after they confirm on a card. Take its id from reminders_due.', { id: { type: 'string' } }, ['id']) : null,
  label: () => ({ icon: 'list-check', label: t('Ticking off a reminder') }),
  undo: 'link',
  async run(args, ctx) {
    if (!writable('apple')) return fail(NOT_ON)
    const id = text(args, 'id')
    const got = await attempt('apple', 'Apple Reminders', () => appleReminder(id))
    if ('words' in got) return fail(got.words)
    const { title, list } = got.value
    const card = () => writeCard({ icon: 'list-check', title: t('Tick off this reminder?'), yes: t('Tick it off'), verb: t('Ticked off'), item: title, rows: rows([t('Reminder'), title], [t('List'), list]) })
    if (!(await permit('reminder_done', ctx, card))) return declined
    const done = await attempt('apple', 'Apple Reminders', () => appleTick(id, true))
    if ('words' in done) return fail(done.words)
    return { result: `Ticked off “${title}”.`, status: 'done', undo: link({ k: 'tick', id }, t('Untick “{title}”', { title })) }
  }
}

const lines = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())).slice(0, 50) : [])

const notionAddTool: Tool = {
  offer: ({ writes, web }) =>
    writes?.has('notion') && web !== 'off'
      ? fn(
          'notion_add',
          'Add paragraphs or to-dos to a Notion page the user named or notion_search found, or a new page under it, after they confirm on a card.',
          { page_id: { type: 'string' }, text: { type: 'string', description: 'Paragraphs, one per line' }, todos: { type: 'array', items: { type: 'string' } }, new_page_title: { type: 'string', description: 'Make a new page under page_id with this title' } },
          ['page_id']
        )
      : null,
  label: () => ({ icon: 'brand-notion', label: t('Adding to Notion') }),
  undo: 'link',
  async run(args, ctx) {
    if (!writable('notion')) return fail(NOT_ON)
    const c = usable('notion')!
    const paragraphs = text(args, 'text').slice(0, 20_000).split('\n').filter((l) => l.trim())
    const todos = lines(args.todos)
    const newPage = text(args, 'new_page_title').trim().slice(0, 200)
    if (!paragraphs.length && !todos.length && !newPage) return fail('There’s nothing to add.')
    const id = text(args, 'page_id')
    const found = await attempt('notion', 'Notion', () => notionTitle(tokenOf(c), id))
    if ('words' in found) return fail(found.words)
    const page = found.value
    const card = () =>
      writeCard({
        icon: 'brand-notion',
        title: newPage ? t('Add a page to Notion?') : t('Add this to your Notion page?'),
        yes: t('Add it'),
        verb: t('Added to Notion'),
        item: newPage || page,
        rows: rows([newPage ? t('Under') : t('Page'), page], [t('New page'), newPage]),
        body: [...paragraphs, ...todos.map((x) => `☐ ${x}`)].join('\n') || undefined
      })
    if (!(await permit('notion_add', ctx, card))) return declined
    const got = await attempt('notion', 'Notion', () => notionAdd(tokenOf(c), id, paragraphs, todos, newPage || undefined))
    if ('words' in got) return fail(got.words)
    note(ctx, 'Notion', 'api.notion.com', false, newPage ? t('Added a page') : t('Added {n} blocks', { n: got.value.blocks.length }))
    return {
      result: newPage ? `Added the page “${newPage}” under “${page}” in Notion.` : `Added to “${page}” in Notion.`,
      status: 'done',
      undo: link({ k: 'notion', ...got.value }, newPage ? t('Remove the page “{title}”', { title: newPage }) : t('Take it off “{title}”', { title: page }))
    }
  }
}

export const WRITE_TOOLS = { calendar_add: calendarAdd, calendar_move: calendarMove, reminder_add: reminderAdd, reminder_done: reminderDone, notion_add: notionAddTool }

/** What a ledger row or receipt keeps to take one change back. */
export type Link =
  | { k: 'event'; c: CalendarId; id: string; etag: string }
  | { k: 'move'; c: CalendarId; id: string; etag: string; start: number; end: number; allDay: boolean }
  | { k: 'own'; id: string; updated: number; start: number; end: number }
  | { k: 'reminder' | 'tick'; id: string }
  | { k: 'notion'; pages: string[]; blocks: string[] }
  | { k: 'gmail'; id: string; message: string }
  | { k: 'outlook'; id: string; etag: string }

/**
 * Takes back one change. True when done; words when Otty left it alone, which the receipt shows. A connection that's
 * gone or unreachable throws.
 */
export async function undoLink(ref: string): Promise<true | string> {
  const to = JSON.parse(ref) as Link
  const needs = (id: string) => {
    if (!savedConnection(id)) throw new ConnectionError(`${KIND_LABEL[id as CalendarId]} isn’t connected.`, 'bad')
  }
  const kept = t('changed since, so Otty left it')
  switch (to.k) {
    case 'event': {
      needs(to.c)
      const gone = to.c === 'apple' ? await appleRemove(to.id, to.etag) : to.c === 'google' ? await googleRemove(authFor('google'), to.id, to.etag) : await microsoftRemove(authFor('microsoft'), to.id, to.etag)
      return gone || kept
    }
    case 'move':
      needs(to.c)
      return (await moveEvent(to.c, to.id, to.etag, to.start, to.end, to.allDay)) ? true : kept
    case 'own': {
      // Otty's own event, moved from Home: back to its old time unless it has been changed or removed since.
      const e = eventStore().get(to.id)
      if (!e || e.updated !== to.updated) return kept
      eventStore().save({ ...e, start: to.start, end: to.end, updated: Date.now() })
      return true
    }
    case 'reminder':
      await appleUnremind(to.id)
      return true
    case 'tick':
      await appleTick(to.id, false)
      return true
    case 'notion':
      needs('notion')
      await notionArchive(tokenOf(savedConnection('notion')!), to)
      return true
    case 'gmail':
      needs('gmail')
      return (await gmailRemoveDraft(authFor('gmail'), to.id, to.message)) || kept
    case 'outlook':
      needs('microsoft')
      return (await microsoftRemoveDraft(authFor('microsoft'), to.id, to.etag)) || kept
  }
}
