import type { CalendarItem, HomeAfter, HomeGoal, HomeNeed, HomePage, HomeTick, LogControl, Words } from '../../shared/types'
import { repeatWords } from '../../shared/repeat'
import { t, uiLocale } from '../../shared/i18n'
import type { Job } from '../jobs/types'
import type { Goal } from '../goals/store'
import { goalView } from '../plans/page'
import { entryDetails, needsYouEntries, typicalPages, type LogSources } from '../logbook'
import { clock, dayKey } from '../logbook/words'

// Home (D-66, Spec 06): where Otty looks after you. One read-only query, every word chosen here, from the same sources
// as the Logbook: its Needs you view (so the two can't disagree), the job store for today and what's planned, and the
// sent log and ledger for what left the Mac. Pure, so it's tested without a Mac.

export interface HomeSources extends LogSources {
  /** With Remember my chats off the logs cover only this session. */
  remembered: boolean
  /** Nothing may leave the Mac (a local model with the web off). */
  webOff: boolean
  /** The AI service's name, for "6 questions went to DeepSeek". */
  service: string
  /** Has the user asked Otty anything, ever? Until then Home offers things to try. */
  asked: boolean
  /** D-73: today's events from every calendar, Otty's and the connected ones. */
  events: CalendarItem[]
  /** D-110: goals. */
  goals?: Goal[]
  /** D-93: today's morning note, if one was written and its chat is kept. */
  morning?: { chatId: string; title: string }
}

const numberWords = () => ['', '', t('Two'), t('Three'), t('Four'), t('Five'), t('Six'), t('Seven'), t('Eight'), t('Nine')]
/** Two to nine as words. */
const inWords = (n: number) => (n < 10 ? numberWords()[n] : n)

export function greeting(now: number): string {
  const h = new Date(now).getHours()
  return h >= 5 && h < 12 ? t('Good morning') : h >= 12 && h < 18 ? t('Good afternoon') : t('Good evening')
}

const today = (at: number | undefined, now: number) => at !== undefined && dayKey(at) === dayKey(now)

/** The jobs on Today's river: runs that started or finished today, and checks due later today. Never a series row. */
function todaysJobs(s: HomeSources): Job[] {
  return s.jobs.filter((j) => (j.status === 'scheduled' ? !j.repeat && today(j.dueAt, s.now) : today(j.updatedAt, s.now) || today(j.createdAt, s.now)))
}

/** What's due later today, soonest first. */
const dueToday = (s: HomeSources) =>
  s.jobs.filter((j) => j.status === 'scheduled' && j.dueAt && j.dueAt > s.now && today(j.dueAt, s.now)).sort((a, b) => a.dueAt! - b.dueAt!)

/** The one sentence on how things stand (Spec 06's priority table). */
export function statusLine(s: HomeSources, needs: number): string {
  if (s.held) return s.pausedUntil ? t('Otty is paused until {when}. Nothing runs on its own.', { when: clock(s.pausedUntil) }) : t('Otty is paused. Nothing runs on its own.')
  const next = dueToday(s)[0]
  const nextWords = next ? t('Next: {title} at {time}.', { title: next.title, time: clock(next.dueAt!) }) : ''
  if (needs) return [needs === 1 ? t('One thing needs you.') : t('{n} things need you.', { n: inWords(needs) }), nextWords].filter(Boolean).join(uiLocale() ? '' : ' ')
  const running = s.jobs.filter((j) => j.status === 'working')
  if (running.length) return running.length === 1 ? t('Looking into {title} now.', { title: running[0].title }) : t('Looking into {n} things now.', { n: String(inWords(running.length)).toLowerCase() })
  if (next) return nextWords
  const ahead = s.events.filter((e) => !e.allDay && e.start > s.now && today(e.start, s.now)).sort((a, b) => a.start - b.start)
  if (ahead.length === 1) return t('One thing today: {title} at {time}.', { title: ahead[0].title, time: clock(ahead[0].start) })
  if (ahead.length) return t('{n} things today. {title} is first.', { n: inWords(ahead.length), title: ahead[0].title })
  return t('Nothing needs you. Ask me anything.')
}

/** The card's own words for a decision (Spec 01): Read it or Skip, rather than the Logbook's Allow. */
const buttonWords = (): Partial<Record<LogControl['kind'], string>> => ({ allow: t('Read it'), deny: t('Skip') })

function need(s: HomeSources, id: string, glyph: string, first: string, second: string, at: number): HomeNeed {
  const d = entryDetails(s, id)
  const actions = (d?.controls ?? []).filter((c) => c.kind !== 'stop').map((c) => ({ ...c, label: buttonWords()[c.kind] ?? c.label }))
  return {
    id,
    glyph,
    question: first,
    subject: d?.waitUrl ?? second,
    since: t('since {time}', { time: clock(at) }),
    actions: id.startsWith('card:') ? [{ kind: 'open', label: t('Go to chat'), primary: true }] : actions,
    ...(d?.partOf ? { chatId: d.partOf.chatId } : {})
  }
}

/** A sentence with one {name} in it, that part in bold. */
function emphasised(sentence: string, name: string, key = '{title}'): Words {
  const [before = '', after = ''] = sentence.split(key)
  return [{ text: before }, { text: name, strong: true }, { text: after }].filter((w) => w.text)
}

function ticks(s: HomeSources): { ticks: HomeTick[]; folded: number } {
  const expected = typicalPages(s.jobs)
  const jobTicks: (HomeTick & { at: number })[] = todaysJobs(s)
    .map((j): HomeTick & { at: number } => {
      const at = j.status === 'scheduled' ? j.dueAt! : j.createdAt
      const title = j.title
      const state: HomeTick['state'] = j.status === 'working' ? 'now' : j.status === 'failed' ? 'failed' : j.status === 'done' ? 'done' : 'next'
      const text: Words =
        state === 'done'
          ? emphasised(t('{title}, looked into'), title)
          : state === 'now'
            ? emphasised(t('Looking into {title}'), title)
            : state === 'failed'
              ? [{ text: title, strong: true }]
              : emphasised(t('Will look into {title}'), title)
      const sub = state === 'now' ? t('Page {n} of about {total}', { n: Math.min(j.lookups + 1, Math.max(expected, j.lookups + 1)), total: Math.max(expected, j.lookups + 1) }) : state === 'failed' ? t('Couldn’t finish') : undefined
      return { id: `job:${j.id}`, at, time: state === 'now' ? t('now') : clock(at), state, title, text, ...(sub ? { sub } : {}) }
    })
  // D-73 (Spec 11, Part 7): today's events are ticks too, ordered with the jobs by time.
  const eventTicks = s.events.map((item): HomeTick & { at: number } => {
    const state: HomeTick['state'] = item.end <= s.now ? 'done' : item.start <= s.now ? 'now' : 'next'
    return {
      id: `event:${item.id}`,
      at: item.start,
      time: item.allDay ? t('All day') : clock(item.start),
      state,
      title: item.title,
      text: [{ text: item.title, strong: true }],
      ...(item.source !== 'Otty' && item.calendar ? { sub: item.calendar } : {})
    }
  })
  // D-110: goal steps due today.
  const stepTicks = (s.goals ?? [])
    .filter((g) => g.state === 'active')
    .flatMap((g) =>
      g.steps
        .filter((x) => x.dueAt && today(x.dueAt, s.now))
        .map((x): HomeTick & { at: number } => ({ id: `goal:${g.id}`, at: x.dueAt!, time: clock(x.dueAt!), state: x.doneAt ? 'done' : 'next', title: x.title, text: [{ text: x.title, strong: true }], sub: g.title }))
    )
  const all = [...jobTicks, ...eventTicks, ...stepTicks].sort((a, b) => a.at - b.at)
  // More than six: the earliest finished ones fold into one "N earlier" tick.
  const done = all.filter((t) => t.state === 'done')
  const folded = all.length > 6 ? Math.min(done.length, all.length - 6) : 0
  const hidden = new Set(done.slice(0, folded).map((t) => t.id))
  return { ticks: all.filter((t) => !hidden.has(t.id)).map(({ at: _a, ...t }) => t), folded }
}

function after(s: HomeSources): HomeAfter[] {
  return s.jobs
    .filter((j) => j.status === 'scheduled' && j.dueAt && (j.repeat || !today(j.dueAt, s.now)))
    .sort((a, b) => a.dueAt! - b.dueAt!)
    .map((j) => ({
      id: `job:${j.id}`,
      title: j.title,
      when: j.repeat ? repeatWords(j.repeat, j.dueAt!) : new Date(j.dueAt!).toLocaleString(uiLocale(), { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
      repeat: Boolean(j.repeat)
    }))
}

/** What left the Mac today, in one sentence of counts, never estimates (Spec 06). */
export function leftWords(s: HomeSources): Words {
  const sent = s.sent.filter((i) => today(i.at, s.now) && !i.local)
  const changes = s.changes.filter((r) => today(r.at, s.now) && r.status === 'done')
  if (!sent.length && !changes.length) return [{ text: stayed(s) }]
  const n = (kind: string) => sent.filter((i) => i.kind === kind).reduce((sum, i) => sum + (kind === 'question' ? 1 : i.count), 0)
  const out: Words = []
  const opening = s.remembered ? t('Today, ') : t('Since Otty opened, ')
  const web = [
    n('search') && (n('search') === 1 ? t('1 search') : t('{n} searches', { n: n('search') })),
    n('page') && (n('page') === 1 ? t('1 page') : t('{n} pages', { n: n('page') }))
  ].filter(Boolean) as string[]
  if (web.length) {
    out.push({ text: opening })
    web.forEach((w, i) => out.push(...(i ? [{ text: t(' and ') }] : []), { text: w, strong: true }))
    out.push({ text: t(' left your Mac') })
  }
  const asked = n('question') + n('job')
  if (asked) {
    out.push({ text: web.length ? t(', and ') : opening }, ...emphasised(t('{questions} went to {service}', { service: s.service }), asked === 1 ? t('1 question') : t('{n} questions', { n: asked }), '{questions}'))
  }
  if (out.length) out.push({ text: t('.') })
  if (changes.length) {
    const lasting = changes.filter((r) => r.undo === 'none' || !r.ref).length
    out.push(
      { text: out.length && !uiLocale() ? ' ' : '' },
      { text: changes.length === 1 ? t('1 change') : t('{n} changes', { n: changes.length }), strong: true },
      { text: lasting ? t(', {n} can’t be undone.', { n: lasting }) : changes.length === 1 ? t(', which can be undone.') : changes.length === 2 ? t(', both can be undone.') : t(', all can be undone.') }
    )
  }
  return out.filter((w) => w.text)
}

/** Nothing went anywhere. */
function stayed(s: HomeSources): string {
  if (s.webOff) return s.remembered ? t('Everything stayed on your Mac today.') : t('Everything stayed on your Mac since Otty opened.')
  return s.remembered ? t('Nothing has left your Mac today.') : t('Nothing has left your Mac since Otty opened.')
}

const homeGoals = (s: HomeSources): HomeGoal[] =>
  (s.goals ?? [])
    .filter((g) => g.state === 'active')
    .slice(0, 3)
    .map((g) => {
      const v = goalView(g, s.jobs, s.now)
      return { id: g.id, title: g.title, next: v.next, done: v.done, total: v.total, behind: v.behind }
    })

export function home(s: HomeSources): HomePage {
  const waiting = needsYouEntries(s)
  const items = waiting.slice(0, 3).map((e) => need(s, e.id, e.glyph, e.first, e.second, e.at))
  const afterAll = after(s)
  const running = s.jobs.filter((j) => j.status === 'working')
  const expected = typicalPages(s.jobs)
  const now = running.length > 1
    ? [{ id: `job:${running[0].id}`, text: [{ text: t('{n} look-ups', { n: running.length }), strong: true }] as Words, paused: s.held }]
    : running.map((j) => ({
        id: `job:${j.id}`,
        text: [{ text: j.title, strong: true }, { text: s.held ? ` · ${t('Paused')}` : ` · ${t('{n} of about {total} pages', { n: Math.min(j.lookups + 1, Math.max(expected, j.lookups + 1)), total: Math.max(expected, j.lookups + 1) })}` }] as Words,
        paused: s.held
      }))
  return {
    date: new Date(s.now).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }),
    greeting: greeting(s.now),
    status: statusLine(s, waiting.length),
    now,
    needs: { items, total: waiting.length },
    today: { date: new Date(s.now).toLocaleDateString(uiLocale(), { weekday: 'short', day: 'numeric', month: 'short' }), ...ticks(s) },
    after: { items: afterAll.slice(0, 4), total: afterAll.length },
    left: leftWords(s),
    firstRun: !s.asked,
    ...(s.goals?.some((g) => g.state === 'active') ? { goals: homeGoals(s) } : {}),
    ...(s.morning ? { morning: s.morning } : {})
  }
}
