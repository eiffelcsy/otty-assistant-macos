// D-105b: prepared, not done (ROADMAP 2.13). Each thing keeps the facts it rests on; opening it and saying yes both read
// them again, and anything that has changed since is said rather than acted on. No electron.
import type { ReadyDetail, ReadyItem } from '../../shared/care'
import type { ConfirmCard } from '../../shared/types'
import { t } from '../../shared/i18n'
import { writeCard } from '../cards'
import { freeTime } from '../connections/calendar'
import type { Draft, Mail } from '../connections/mail'
import type { CalendarEvent } from '../connections/types'
import { clock } from '../logbook/words'
import type { Brief } from '../recipes/run'
import { overlaps, short } from './candidates'
import { subjectOf, type Reply } from './replies'

const DAY = 86_400_000
const AHEAD = 7 * DAY
const MOST = 3

export interface PreparedDeps {
  briefs(): (Brief & { id: string })[]
  refreshBrief(recipeId: string): Promise<void>
  dropBrief(recipeId: string): void
  replies(): Reply[]
  dropReply(id: string): void
  events(from: number, to: number): Promise<CalendarEvent[]>
  /** Null when no mail could be read. */
  mailFrom(address: string, days: number): Promise<Mail[] | null>
  /** `mail_draft`'s card for it, and saving it. Null when this mail's drafts can't be saved. */
  draft(mailId: string, d: Draft): { card: ConfirmCard; save(): Promise<{ words: string } | { value: string | null }> } | null
  /** Whether Otty may move this event, after a card. */
  movable(e: CalendarEvent): boolean
  /** Moves it if it's still as it was, and writes it down with its Undo. Words when it didn't. */
  move(e: CalendarEvent, start: number, end: number): Promise<string | null>
  noteDraft(summary: string, ref: string): void
  done(): string[]
  markDone(key: string): void
  now?: () => number
}

const when = (at: number) => new Date(at).toLocaleDateString(undefined, { weekday: 'short' })
const clashId = ([a, b]: [CalendarEvent, CalendarEvent]) => `clash:${a.start}:${b.start}:${[a.title, b.title].join(' ').slice(0, 80)}`

/** The same event now: by its own id where it has one, else its name on the same day. */
const same = (e: CalendarEvent, all: CalendarEvent[]): CalendarEvent | undefined =>
  all.find((x) => x.title === e.title && x.start === e.start) ??
  all.find((x) => (e.ref ? x.ref === e.ref : x.title === e.title && x.source === e.source && new Date(x.start).toDateString() === new Date(e.start).toDateString()))

export function createPrepared(deps: PreparedDeps) {
  const now = () => deps.now?.() ?? Date.now()
  const week = () => deps.events(now(), now() + AHEAD)
  /** The clashes last listed, as they were then: what opening one reads again against. */
  let seen = new Map<string, [CalendarEvent, CalendarEvent]>()

  async function clashes(): Promise<[CalendarEvent, CalendarEvent][]> {
    const done = new Set(deps.done())
    const found = overlaps((await week()).filter((e) => e.start > now())).filter((c) => !done.has(clashId(c)))
    seen = new Map(found.map((c) => [clashId(c), c]))
    return found
  }

  async function list(): Promise<ReadyItem[]> {
    const briefs = deps.briefs().map((b): ReadyItem => ({ id: `brief:${b.id}`, kind: 'brief', line: b.event ? t('Brief for {time}, {title}', { time: clock(b.event.start), title: short(b.event.title) }) : b.heading, action: t('Open') }))
    const two = (await clashes().catch(() => [])).map((c): ReadyItem => ({ id: clashId(c), kind: 'clash', line: t('Two things at {time} on {day}', { time: clock(c[1].start), day: when(c[1].start) }), action: t('Sort it out') }))
    const replies = deps.replies().map((r): ReadyItem => ({ id: `reply:${r.id}`, kind: 'reply', line: t('Reply to {name}, drafted', { name: r.name }), action: t('See it') }))
    return [...briefs, ...two, ...replies].slice(0, MOST)
  }

  async function brief(recipeId: string): Promise<ReadyDetail | null> {
    const b = deps.briefs().find((x) => x.id === recipeId)
    if (!b) return null
    const d: ReadyDetail = { id: `brief:${recipeId}`, kind: 'brief', lines: b.lines, ...(b.chatId ? { chatId: b.chatId } : {}) }
    if (!b.event) return d
    const day = new Date(b.event.start).setHours(0, 0, 0, 0)
    const all = await deps.events(day, day + 2 * DAY)
    if (all.some((e) => e.title === b.event!.title && e.start === b.event!.start)) return d
    const moved = all.find((e) => e.title === b.event!.title)
    return {
      id: d.id,
      kind: 'brief',
      changed: moved ? t('The meeting moved to {time} since. Update the brief?', { time: clock(moved.start) }) : t('That meeting isn’t on your calendar any more.'),
      ...(moved ? { refresh: t('Update the brief') } : {})
    }
  }

  async function reply(replyId: string, say: 'look' | 'yes'): Promise<ReadyDetail | null> {
    const r = deps.replies().find((x) => x.id === replyId)
    if (!r) return null
    const id = `reply:${r.id}`
    const newer = await deps.mailFrom(r.to, Math.ceil((now() - r.date) / DAY) + 1)
    if (!newer) return { id, kind: 'reply', problem: t('Otty couldn’t check your mail just now, so it left it.') }
    if (newer.some((m) => m.date > r.date && subjectOf(m.subject) === subjectOf(r.subject))) return { id, kind: 'reply', changed: t('They’ve written again since, so this draft is out of date.'), refresh: t('Put it away') }
    const draft = deps.draft(r.mailId, { to: [r.to], subject: r.subject, body: r.body })
    if (!draft) return { id, kind: 'reply', lines: [{ text: r.body, source: 'otty' }], copy: r.body }
    if (say === 'look') return { id, kind: 'reply', card: draft.card }
    const saved = await draft.save()
    if ('words' in saved) return { id, kind: 'reply', problem: saved.words, card: draft.card }
    if (saved.value) deps.noteDraft(r.subject, saved.value)
    deps.dropReply(r.id)
    return null
  }

  /** Two other times for one of the pair, on the days after, the same length. */
  function slots(e: CalendarEvent, all: CalendarEvent[]): { start: number; end: number }[] {
    const length = e.end - e.start
    const gaps = freeTime(all, Math.max(now(), new Date(e.start).setHours(0, 0, 0, 0)), e.start + AHEAD)
    const fits = gaps.map((g) => ({ start: Math.max(g.start, Math.ceil(now() / 1_800_000) * 1_800_000), end: g.end })).filter((g) => g.end - g.start >= length)
    return fits.slice(0, 2).map((g) => ({ start: g.start, end: g.start + length }))
  }

  async function clash(id: string, what: string): Promise<ReadyDetail | null> {
    const was = seen.get(id) ?? (await clashes()).find((c) => clashId(c) === id)
    if (!was) return null
    const all = await week()
    const now2 = was.map((e) => same(e, all))
    const moved = was.find((e, i) => now2[i] !== undefined && now2[i].start !== e.start)
    if (moved || now2.some((e) => !e)) {
      const to = moved && now2[was.indexOf(moved)]!
      seen.delete(id)
      return {
        id,
        kind: 'clash',
        changed: to ? t('“{title}” moved to {time} since.', { title: short(to.title), time: clock(to.start) }) : t('One of them isn’t on your calendar any more.'),
        refresh: t('Look again')
      }
    }
    const [a, b] = now2 as CalendarEvent[]
    const one = deps.movable(b) ? b : deps.movable(a) ? a : null
    const free = slots(one ?? b, all)
    if (!one) {
      const other = free.map((s) => t('{day} at {time}', { day: when(s.start), time: clock(s.start) })).join(t(' or '))
      return { id, kind: 'clash', ...(other ? { copy: t('I have something else on at that time. Could we do {times} instead?', { times: other }) } : { problem: t('Otty couldn’t find another free time this week.') }) }
    }
    const choices = free.map((s) => ({ id: `slot:${s.start}`, label: t('{day} at {time}', { day: when(s.start), time: clock(s.start) }) }))
    const title = t('Move “{title}” to', { title: short(one.title) })
    const [, verb, at] = what.match(/^(slot|yes):(\d+)$/) ?? []
    const slot = free.find((s) => s.start === Number(at))
    if (!verb) return choices.length ? { id, kind: 'clash', lines: [{ text: title, source: 'calendar' }], choices } : { id, kind: 'clash', problem: t('Otty couldn’t find another free time this week.') }
    if (!slot) return { id, kind: 'clash', changed: t('That time isn’t free any more.'), refresh: t('Look again') }
    const card = writeCard({
      icon: 'calendar-clock',
      title: t('Move this event?'),
      yes: t('Move it'),
      no: t('Not now'),
      verb: t('Moved'),
      item: one.title,
      rows: [
        { label: t('Event'), value: one.title },
        { label: t('Was'), value: `${when(one.start)} ${clock(one.start)}` },
        { label: t('Becomes'), value: `${when(slot.start)} ${clock(slot.start)}` },
        { label: t('Calendar'), value: one.source === 'Otty' ? 'Otty' : one.calendar }
      ]
    })
    if (verb === 'slot') return { id, kind: 'clash', card }
    const problem = await deps.move(one, slot.start, slot.end)
    if (problem) return { id, kind: 'clash', problem }
    seen.delete(id)
    return null
  }

  /** `what`: '' to look, `yes`, `refresh`, `skip`, or a clash's `slot:`/`yes:` and time. Null once it's dealt with. */
  async function act(id: string, what: string): Promise<ReadyDetail | null> {
    const at = id.indexOf(':')
    const kind = id.slice(0, at)
    const rest = id.slice(at + 1)
    if (kind === 'brief') {
      if (what === 'refresh') {
        await deps.refreshBrief(rest)
        return null
      }
      if (what === 'skip') {
        deps.dropBrief(rest)
        return null
      }
      return brief(rest)
    }
    if (kind === 'reply') {
      if (what === 'skip' || what === 'refresh') {
        deps.dropReply(rest)
        return null
      }
      return reply(rest, what === 'yes' ? 'yes' : 'look')
    }
    if (kind !== 'clash') return null
    if (what === 'skip') {
      deps.markDone(id)
      return null
    }
    if (what === 'refresh') {
      seen.delete(id)
      return null
    }
    return clash(id, what)
  }

  return { list, open: (id: string) => act(id, ''), act }
}
