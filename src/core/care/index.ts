// D-105b: Look after me. Code finds what might be worth saying; everything goes through the one door (D-105), so the
// attention budget, the good moment and Less of this hold. Off means nothing is even looked at. No electron.
import type { SayPage } from '../../shared/types'
import { t } from '../../shared/i18n'
import { careOn, type LookAfterMe } from '../../shared/care'
import { mayBringUp, type Attention } from '../../shared/attention'
import type { Offering } from '../attention'
import { worthSaying } from '../attention/worth'
import type { OfferStore } from '../attention/offers'
import type { CalendarEvent } from '../connections/types'
import { health } from '../goals/review'
import type { Goal } from '../goals/store'
import { clock } from '../logbook/words'
import { alarm, createScheduler, type Scheduler } from '../runs/scheduler'
import { dayCandidates, tomorrow, type Candidate } from './candidates'
import { bedLine, fitToSay, pushLine, stretchLine } from './lines'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
/** How often the Mac's idle time is looked at while breaks are wanted, and how often otherwise. */
const SAMPLE = 5 * MIN
const LOOK = 30 * MIN
const AT_IT = 3 * HOUR
const PUSH_AFTER = 3
/** A day ends at 4 in the morning, so a late night counts as the day before. */
const DAY_STARTS = 4 * HOUR

export interface CareState {
  firstSeen?: number
  /** Since when the user has been at the Mac without a break, and when that was last looked at. */
  since?: number
  seen?: number
  /** The last minute of each recent day with someone at the Mac, counted from 4am. */
  days?: { day: string; last: number }[]
  /** The day the model was last asked for wording. */
  askedOn?: string
  /** How many times each goal step has been put off. */
  moves?: Record<string, number>
  /** Prepared clashes already dealt with. */
  done?: string[]
}

export interface CareDeps {
  setting(): LookAfterMe | null
  turnOn(x: LookAfterMe): void
  state(): CareState
  save(s: CareState): void
  onboarded(): boolean
  /** Paused, or the pet is on Quiet. */
  silent(): boolean
  offers(): OfferStore
  attention(): Attention | undefined
  offer(o: Offering): Promise<void>
  ask(question: NonNullable<SayPage['ask']>, answer: (index: number | null) => void, offered: { why: string[]; less: () => number }): void
  events(from: number, to: number): Promise<CalendarEvent[]>
  idleMs(): number | Promise<number>
  /** One background call for the wording, or null when the month's limit is reached. */
  word(): ((prompt: string) => Promise<string>) | null
  goals(): Goal[]
  dropGoal(id: string): void
  open(where: 'calendar' | 'goal', goalId?: string): void
  now?: () => number
  scheduler?: Scheduler
}

const dayKey = (at: number) => new Date(at - DAY_STARTS).toDateString()
const minutesIn = (at: number) => Math.floor((at - new Date(at - DAY_STARTS).setHours(0, 0, 0, 0) - DAY_STARTS) / MIN)

/** The middle of the last days' ends, once there are enough to mean something. */
export function usualEnd(days: CareState['days'], today: string): number | null {
  const past = (days ?? []).filter((d) => d.day !== today).map((d) => d.last).sort((a, b) => a - b)
  return past.length >= 5 ? past[Math.floor(past.length / 2)] : null
}

/** Keeps track of breaks and when days end. */
export function watched(s: CareState, idleMs: number, now: number): CareState {
  // A gap in the looking means the Mac slept, which is a break too.
  const rested = idleMs >= SAMPLE || !s.seen || now - s.seen > 3 * SAMPLE
  const since = rested || !s.since ? now : s.since
  if (idleMs >= SAMPLE) return { ...s, since, seen: now }
  const day = dayKey(now)
  const days = [...(s.days ?? []).filter((d) => d.day !== day), { day, last: minutesIn(now) }].slice(-15)
  return { ...s, since, seen: now, days }
}

export function createCare(deps: CareDeps) {
  const now = deps.now ?? (() => Date.now())
  const set = alarm(deps.scheduler ?? createScheduler({ now }), 'care', () => void tick())
  let looking = false

  const offered = (kind: string) => deps.offers().ofKind(kind)

  /** "Now and then?", once ever, after a week or the first goal or recipe. */
  function offerItself(hasPlans: boolean): void {
    const s = deps.state()
    const at = now()
    if (!s.firstSeen) deps.save({ ...s, firstSeen: at })
    if (!deps.onboarded() || offered('care').length || !(hasPlans || at - (s.firstSeen ?? at) >= 7 * DAY)) return
    const because = [hasPlans ? t('You’ve started something with Otty') : t('You’ve had Otty for a week')]
    const line = t('Want me to look out for you now and then? I’d only suggest things.')
    void deps.offer({
      kind: 'care',
      key: 'offer',
      title: t('Look after me'),
      because,
      show: (react) => {
        if (deps.setting() !== null) return false
        deps.ask(
          { title: t('Look after me'), detail: line, answers: [t('Yes, a little')] },
          (index) => {
            if (index === null) return void react('later')
            react('taken')
            deps.turnOn({ wellbeing: true, day: true, pushback: true, often: 'day' })
          },
          { why: because, less: () => react('less') }
        )
        return true
      }
    })
  }

  /** `still` is asked again when the moment comes: it may no longer be true. */
  function bring(c: Candidate, wanted: (x: LookAfterMe) => boolean, answers: string[], picked: (index: number) => void, still: () => boolean = () => true): void {
    void deps.offer({
      kind: c.kind,
      key: c.key,
      title: c.line,
      because: c.because,
      ...(c.kind === 'care-bed' ? { late: true } : {}),
      show: (react) => {
        const x = deps.setting()
        if (!x || !wanted(x) || !still()) return false
        deps.ask(
          { title: c.title, detail: c.line, answers },
          (index) => {
            if (index === null) return void react('later')
            react('taken')
            picked(index)
          },
          { why: c.because, less: () => react('less') }
        )
        return true
      }
    })
  }

  /** Said once: what was brought up before isn't again. */
  const fresh = (c: Candidate) => !offered(c.kind).some((o) => o.key === c.key)

  function pushback(x: LookAfterMe): boolean {
    if (!x.pushback) return false
    const moves = deps.state().moves ?? {}
    for (const g of deps.goals()) {
      const step = g.state === 'active' && g.steps.find((s) => !s.doneAt && (moves[s.id] ?? 0) >= PUSH_AFTER)
      if (!step) continue
      // Once a month for a goal, however often it moves.
      if (offered('care-push').some((o) => o.key.startsWith(`${g.id}:`) && now() - o.at < 30 * DAY)) continue
      const settle = () => deps.save({ ...deps.state(), moves: { ...deps.state().moves, [step.id]: 0 } })
      bring(
        { kind: 'care-push', key: `${g.id}:${now()}`, title: g.title, line: pushLine(g.title), because: [t('You’ve put “{step}” off three times', { step: step.title })] },
        (y) => y.pushback,
        [t('Keep it'), t('Shrink it'), t('Let it go')],
        (index) => {
          settle()
          if (index === 1) deps.open('goal', g.id)
          if (index === 2) deps.dropGoal(g.id)
        },
        () => deps.goals().some((latest) => latest.id === g.id && latest.state === 'active')
      )
      return true
    }
    return false
  }

  function wellbeing(x: LookAfterMe, idle: number): boolean {
    if (!x.wellbeing || idle >= SAMPLE) return false
    const s = deps.state()
    const at = now()
    const usual = usualEnd(s.days, dayKey(at))
    if (usual !== null && minutesIn(at) >= usual + 120 && !offered('care-bed').some((o) => at - o.at < 7 * DAY)) {
      bring({ kind: 'care-bed', key: dayKey(at), title: t('Getting late'), line: bedLine(), because: [t('You’re usually done a couple of hours before now')] }, (y) => y.wellbeing, [t('Okay')], () => {})
      return true
    }
    if (s.since === undefined || at - s.since < AT_IT) return false
    const c: Candidate = { kind: 'care-stretch', key: String(s.since), title: t('A stretch?'), line: stretchLine(clock(s.since)), because: [t('Three hours at your Mac without a ten minute break')] }
    if (!fresh(c)) return false
    bring(c, (y) => y.wellbeing, [t('Okay')], () => {}, () => deps.state().since === s.since)
    return true
  }

  async function day(x: LookAfterMe): Promise<void> {
    if (!x.day) return
    const s = deps.state()
    const today = dayKey(now())
    // One look at wording a day, and none when nothing could be said anyway.
    if (s.askedOn === today) return
    const range = tomorrow(now())
    const found = dayCandidates(await deps.events(range.from, range.to)).filter(fresh)
    if (!found.length || !careOn(deps.setting()) || deps.silent()) return
    deps.save({ ...deps.state(), askedOn: today })
    let c = found[0]
    const ask = deps.word()
    if (ask) {
      const worth = await worthSaying(
        found.map((f) => f.line),
        ask
      )
      if (!worth.say) return
      c = found[worth.because[0]]
      // Its wording only, and only when it's fit to say: the facts and the reasons stay code's.
      if (fitToSay(worth.line, [...worth.line.matchAll(/“([^”]*)”/g)].map((m) => m[1]).filter((q) => c.line.includes(q)))) c = { ...c, line: worth.line }
    }
    bring(c, (y) => y.day, [t('Show me')], () => deps.open('calendar'))
  }

  async function look(): Promise<void> {
    const x = deps.setting()
    // A step that's slipping has the day's one word first: the user asked for that, and nobody asked for this offer.
    if (x === null) return deps.goals().some((g) => health(g, now()) === 'slipping') ? undefined : offerItself(deps.goals().length > 0)
    if (!careOn(x)) return
    const idle = x.wellbeing ? await deps.idleMs() : 0
    if (x.wellbeing) deps.save(watched(deps.state(), idle, now()))
    if (deps.silent() || !mayBringUp(deps.attention(), now())) return
    if (x.often === 'week' && deps.offers().latest(20).some((o) => o.kind.startsWith('care-') && now() - o.at < 2 * DAY)) return
    // One thing at most: what matters most to them first.
    if (pushback(x) || wellbeing(x, idle)) return
    await day(x)
  }

  async function tick(): Promise<void> {
    if (looking) return
    looking = true
    try {
      await look()
    } catch (err) {
      console.error('Could not look out for you', err)
    } finally {
      looking = false
      arm()
    }
  }

  function arm(): void {
    const x = deps.setting()
    if (x !== null && !careOn(x)) return set(null)
    set(now() + (x?.wellbeing ? SAMPLE : LOOK))
  }

  return {
    /** At launch, wake and a changed setting. */
    check: arm,
    tick,
    /** A goal step was put off to a later day. */
    moved(stepId: string): void {
      const s = deps.state()
      deps.save({ ...s, moves: { ...s.moves, [stepId]: (s.moves?.[stepId] ?? 0) + 1 } })
    },
    /** Whether Look after me has its own word to say about this step, so the goal's slipping question steps aside. */
    speaksFor: (stepId: string): boolean => Boolean(deps.setting()?.pushback) && (deps.state().moves?.[stepId] ?? 0) >= PUSH_AFTER
  }
}
