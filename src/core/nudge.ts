import type { SayPage } from '../shared/types'
import { mayBringUp, type Attention } from '../shared/attention'
import type { Offering } from './attention'
import { t, uiLocale } from '../shared/i18n'
import { morningAt, untilNextMorning } from '../shared/morning'
import { describeWhen } from '../shared/when'
import type { CalendarEvent } from './connections/types'
import { freeTime } from './connections/calendar'
import { clock } from './logbook/words'
import { happened } from './runs/log'
import { alarm, createScheduler, type Scheduler } from './runs/scheduler'

// D-97: the deadline nudge. Once a day Otty looks at what's due on Canvas, and brings up the soonest thing once, with
// free time from the calendars it can put aside. Titles are outside text: they're shown, and never choose what Otty
// does. No model call. No electron: `core.ts` plugs in the sources (D-90).

const FROM = '10:00'
const UNTIL_HOUR = 20
const RETRY_MS = 30 * 60_000
const HOUR = 3_600_000
/** How many deadlines already brought up are remembered. */
const TOLD_MAX = 50

export interface Deadline {
  id: string
  title: string
  course: string
  due: number
}

export interface NudgeState {
  attention?: Attention
  told: string[]
}

interface NudgeDeps {
  /** How many days before, or null when it's off. */
  days(): number | null
  /** Paused, or the pet is on Quiet: nothing until that changes, which checks again. */
  silent(): boolean
  /** Working beside the user, or already asking something: try again later. */
  busy(): boolean
  state(): NudgeState
  save(state: NudgeState): void
  /** What's due and not handed in. Null when Canvas couldn't be read. */
  deadlines(from: number, to: number): Promise<Deadline[] | null>
  events(from: number, to: number): Promise<Pick<CalendarEvent, 'title' | 'start' | 'end' | 'allDay'>[]>
  /** The one door for unprompted things (D-105): the budget and a good moment are its job. */
  offer(offering: Offering): Promise<void>
  ask(question: NonNullable<SayPage['ask']>, answer: (index: number | null) => void, offered: { why: string[]; less: () => number }): void
  /** Puts the time on Otty's calendar and returns the event's id. */
  plan(title: string, start: number, end: number): string
  scheduler?: Scheduler
}

/** The first free hour before it's due, or the first half hour when there's no whole one. */
export function timeFor(events: Pick<CalendarEvent, 'title' | 'start' | 'end' | 'allDay'>[], now: number, due: number): { start: number; end: number } | null {
  const half = HOUR / 2
  const soon = Math.ceil(now / half) * half
  // `freeTime` works in whole days, so the time already gone and the time after it's due count as taken.
  const taken = [...events, { title: '', start: soon - 24 * HOUR, end: soon, allDay: false }, { title: '', start: due, end: due + 24 * HOUR, allDay: false }]
  const gaps = freeTime(taken.map((e) => ({ ...e, calendar: '' }) as CalendarEvent), now, due)
  const gap = gaps.find((g) => g.end - g.start >= HOUR) ?? gaps[0]
  return gap ? { start: gap.start, end: Math.min(gap.end, gap.start + HOUR) } : null
}

export function createNudge(deps: NudgeDeps) {
  const set = alarm(deps.scheduler ?? createScheduler({ now: () => Date.now() }), 'nudge', () => check())
  let looking = false

  function again(ms: number): void {
    set(Date.now() + ms)
  }

  /** Looks now if it's the time of day and Otty may bring something up. Otherwise one alarm for when that could change. */
  function check(): void {
    set(null)
    const days = deps.days()
    if (days === null || deps.silent()) return
    const now = Date.now()
    if (now < morningAt(FROM, now) || new Date(now).getHours() >= UNTIL_HOUR || !mayBringUp(deps.state().attention, now)) return again(untilNextMorning(FROM, now))
    if (deps.busy()) return again(RETRY_MS)
    if (looking) return
    looking = true
    void look(days, now)
      .catch((err) => {
        console.error('Could not check what’s due', err)
        return RETRY_MS
      })
      .then((wait) => {
        looking = false
        again(wait)
      })
  }

  /** Brings up the soonest new deadline, if there is one. Returns how long until the next look. */
  async function look(days: number, now: number): Promise<number> {
    const to = new Date(now)
    to.setHours(24 * (days + 1), 0, 0, 0)
    const due = await deps.deadlines(now, to.getTime())
    if (!due) return RETRY_MS
    const { told } = deps.state()
    const [first, ...more] = due.filter((d) => d.due > now && !told.includes(d.id)).sort((a, b) => a.due - b.due)
    if (!first) return untilNextMorning(FROM, now)
    const slot = timeFor(await deps.events(now, first.due), now, first.due)
    // Reading took a moment: the user may have paused.
    if (deps.silent() || deps.days() === null) return RETRY_MS
    const name = first.title.length > 60 ? `${first.title.slice(0, 59).trim()}…` : first.title
    const detail = [
      first.course ? t('“{name}”, {course}.', { name, course: first.course.slice(0, 40) }) : t('“{name}”.', { name }),
      slot && t('You’re free {when}.', { when: describeWhen(slot.start) }),
      more.length > 0 && t('{n} more due soon.', { n: more.length })
    ]
    const because = [
      t('“{name}” is due {when}', { name, when: describeWhen(first.due) }),
      ...(slot ? [t('You have time from {time}', { time: clock(slot.start) })] : []),
      days === 1 ? t('You asked for 1 day’s notice') : t('You asked for {days} days’ notice', { days })
    ]
    void deps.offer({
      kind: 'deadline',
      key: first.id,
      title: name,
      because,
      show: (react) => {
        // It may have waited: turned off, or past due, it isn't said.
        if (deps.days() === null || first.due <= Date.now()) return false
        happened({ kind: 'timer', runKind: 'nudge', detail: first.title })
        deps.save({ ...deps.state(), told: [...deps.state().told, first.id].slice(-TOLD_MAX) })
        deps.ask(
          { title: t('Due {date}', { date: describeWhen(first.due) }), detail: detail.filter(Boolean).join(uiLocale() ? '' : ' '), answers: [...(slot ? [t('Save {time} for it', { time: clock(slot.start) })] : []), t('I’m on it')] },
          (index) => {
            if (index !== 0 || !slot) return void react(index === null ? 'later' : 'taken')
            // Answered late, the time put aside starts now rather than in the past.
            const start = Math.max(slot.start, Date.now())
            react('taken', `event:${deps.plan(t('Work on “{name}”', { name }), start, start + slot.end - slot.start)}`)
          },
          { why: because, less: () => react('less') }
        )
        return true
      }
    })
    return untilNextMorning(FROM, now)
  }

  return { check }
}
