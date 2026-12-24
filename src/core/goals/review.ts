import type { GoalDraft } from '../../shared/plans'
import type { AnswerLanguage, SayPage } from '../../shared/types'
import { t } from '../../shared/i18n'
import { morningAt, untilNextMorning } from '../../shared/morning'
import type { Offering } from '../attention'
import type { NewJob } from '../jobs/runner'
import type { Job } from '../jobs/types'
import { happened } from '../runs/log'
import { alarm, createScheduler, type Scheduler } from '../runs/scheduler'
import { PUBLIC_SCOPE, type Scope } from '../runs/scope'
import { dayAt, line, STEPS_MAX, TITLE } from './clean'
import type { Goal, GoalStep, GoalStore } from './store'

// D-110: goals. A look once a day in code for what's slipping or stalled, brought up through the one door, and Otty's
// own steps started when due (the card they were on is the yes; public reading only). No electron.

const DAY = 86_400_000
const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0)

export const nextStep = (g: Goal): GoalStep | undefined => g.steps.find((s) => !s.doneAt)
export const overdue = (s: GoalStep, now: number): boolean => !s.doneAt && s.dueAt !== undefined && s.dueAt < startOfDay(now)

export function health(g: Goal, now: number): 'slipping' | 'stalled' | 'fine' {
  if (g.state !== 'active') return 'fine'
  if (g.steps.some((s) => overdue(s, now))) return 'slipping'
  const patience = Math.max(7 * DAY, g.dueAt ? (g.dueAt - g.updatedAt) / 3 : 0)
  return nextStep(g) && now - g.updatedAt > patience ? 'stalled' : 'fine'
}

export interface GoalDeps {
  store(): GoalStore
  jobs: { start(job: NewJob): Promise<string | null>; all(): Promise<Job[]> }
  /** When the day's look is made: the morning note's time, or 9:00. */
  morning(): string
  paused(): boolean
  language(): AnswerLanguage
  offer(offering: Offering): Promise<void>
  ask(question: NonNullable<SayPage['ask']>, answer: (index: number | null) => void, offered: { why: string[]; less: () => number }): void
  open(goalId: string): void
  deliver(chatId: string | undefined, title: string, text: string): Promise<string | undefined>
  /** The cheer, and a keepsake's hook (the den, later). */
  onGoalDone(goal: Goal): void
  /** D-105b: a step was put off, and whether Look after me speaks for it instead of the slipping question. */
  moved?(stepId: string): void
  spokenFor?(stepId: string): boolean
  onChange(): void
  now?: () => number
  scheduler?: Scheduler
}

const unfinished = (j: Job) => j.status !== 'done' && j.status !== 'failed'
const RUN: Scope = { ...PUBLIC_SCOPE, tools: ['search_web', 'read_page', 'calculate'] }

export function createGoals(deps: GoalDeps) {
  const now = deps.now ?? (() => Date.now())
  const scheduler = deps.scheduler ?? createScheduler({ now })
  const set = alarm(scheduler, 'goals', () => void tick())
  const store = () => deps.store()

  async function arm(): Promise<void> {
    if (deps.paused()) return set(null)
    const active = store().list().filter((g) => g.state === 'active')
    if (!active.length) return set(null)
    const ran = new Set((await deps.jobs.all()).map((j) => j.seriesId))
    const times = active.flatMap((g) => [g.reviewAt ?? now(), ...g.steps.flatMap((s) => (s.who === 'otty' && !s.doneAt && s.dueAt && !ran.has(s.id) ? [s.dueAt] : []))])
    set(Math.min(...times))
  }

  /** `moved`: something about the goal happened, so it isn't stalled. */
  function save(g: Goal, moved = true): Goal {
    const next = moved ? { ...g, updatedAt: now() } : g
    store().put(next)
    deps.onChange()
    void arm()
    return next
  }

  const find = (stepId: string): [Goal, GoalStep] | undefined => {
    for (const g of store().list()) {
      const s = g.steps.find((x) => x.id === stepId)
      if (s) return [g, s]
    }
    return undefined
  }

  function edit(stepId: string, change: (s: GoalStep, g: Goal) => GoalStep | null): boolean {
    const found = find(stepId)
    if (!found) return false
    const [g, step] = found
    const next = change(step, g)
    save({ ...g, steps: g.steps.flatMap((s) => (s.id !== stepId ? [s] : next ? [next] : [])) })
    return true
  }

  const tickStep = (stepId: string, on: boolean) => edit(stepId, (s) => ({ ...s, doneAt: on ? now() : undefined }))
  const dateStep = (stepId: string, at: number | null) =>
    edit(stepId, (s) => {
      if (at !== null && s.dueAt !== undefined && at > s.dueAt) deps.moved?.(stepId)
      return { ...s, dueAt: at ?? undefined }
    })
  const removeStep = (stepId: string) => edit(stepId, () => null)

  async function startStep(stepId: string): Promise<void> {
    const found = find(stepId)
    if (!found || deps.paused() || found[1].doneAt) return
    const [goal, step] = found
    if ((await deps.jobs.all()).some((j) => j.seriesId === step.id && unfinished(j))) return
    const cause = happened({ kind: 'timer', runKind: 'goal', runId: goal.id, detail: step.title, ...(goal.chatId ? { chatId: goal.chatId } : {}) })
    const problem = await deps.jobs.start({
      id: `${step.id}.${now()}`,
      title: step.title,
      brief: `Look this up on public web pages, and say what you found and what to do next.\n\nThe goal: “${goal.title}”.\nThe step: “${step.title}”.`,
      seriesId: step.id,
      scope: RUN,
      language: deps.language(),
      seedUrls: [],
      ...(cause !== undefined ? { cause } : {})
    })
    if (problem) console.warn('Could not start a goal’s step', problem)
  }

  function bringUp(goal: Goal, step: GoalStep, how: 'slipping' | 'stalled'): void {
    const key = `${step.id}:${step.dueAt ?? goal.updatedAt}`
    const day = step.dueAt ? new Date(step.dueAt).toLocaleDateString(undefined, { weekday: 'long' }) : ''
    const detail =
      how === 'slipping'
        ? t('“{step}” was due on {day}. Do it now, move it, or let it go?', { step: step.title, day })
        : t('“{step}” is next. Do it now, move it, or let it go?', { step: step.title })
    const because = [how === 'slipping' ? t('A date on one of your goals has passed') : t('One of your goals hasn’t moved for a while')]
    void deps.offer({
      kind: 'goal',
      key,
      title: goal.title,
      because,
      show: (react) => {
        // It may have waited: done, moved or paused since, it isn't said.
        const latest = find(step.id)
        if (!latest || latest[0].state !== 'active' || latest[1].doneAt || latest[1].dueAt !== step.dueAt) return false
        deps.ask(
          { title: goal.title, detail, answers: [t('Do it now'), t('Move it a week'), t('Let it go')] },
          (index) => {
            if (index === null) return void react('later')
            react('taken')
            if (index === 0) deps.open(goal.id)
            else if (index === 1) dateStep(step.id, Math.max(now(), step.dueAt ?? 0) + 7 * DAY)
            else removeStep(step.id)
          },
          { why: because, less: () => react('less') }
        )
        return true
      }
    })
  }

  async function tick(): Promise<void> {
    if (deps.paused()) return
    const at = now()
    const ran = new Set((await deps.jobs.all()).map((j) => j.seriesId))
    for (const g of store().list().filter((x) => x.state === 'active')) {
      for (const s of g.steps) if (s.who === 'otty' && !s.doneAt && s.dueAt !== undefined && s.dueAt <= at && !ran.has(s.id)) await startStep(s.id)
      if ((g.reviewAt ?? at) > at) continue
      const time = deps.morning()
      // Not before the morning, even when the Mac wakes at night.
      if (at < morningAt(time, at)) {
        save({ ...g, reviewAt: morningAt(time, at) }, false)
        continue
      }
      save({ ...g, reviewAt: at + untilNextMorning(time, at) }, false)
      const how = health(g, at)
      const step = g.steps.find((s) => overdue(s, at)) ?? nextStep(g)
      if (how !== 'fine' && step && !deps.spokenFor?.(step.id)) bringUp(g, step, how)
    }
    await arm()
  }

  return {
    check: () => void arm(),
    tick,
    tickStep,
    dateStep,
    removeStep,
    startStep,
    list: () => store().list(),
    get: (id: string) => store().get(id),

    add(d: GoalDraft, chatId?: string): Goal {
      const at = now()
      const due = dayAt(d.due)
      return save({
        id: crypto.randomUUID(),
        title: d.title,
        why: d.why,
        state: 'active',
        ...(due !== null ? { dueAt: due } : {}),
        reviewAt: at + untilNextMorning(deps.morning(), at),
        ...(chatId ? { chatId } : {}),
        steps: d.steps.map((s) => ({ id: crypto.randomUUID(), title: s.title, who: s.who, ...(dayAt(s.due) !== null ? { dueAt: dayAt(s.due)! } : {}), note: '' })),
        createdAt: at,
        updatedAt: at
      })
    },

    addStep(goalId: string, title: string, due?: string): void {
      const g = store().get(goalId)
      const words = line(title, TITLE)
      if (!g || !words || g.steps.length >= STEPS_MAX) return
      const at = dayAt(due)
      save({ ...g, steps: [...g.steps, { id: crypto.randomUUID(), title: words, who: 'user', ...(at !== null ? { dueAt: at } : {}), note: '' }] })
    },

    /** Puts a goal back as it was: a change card's Undo. */
    put: (g: Goal) => void save(g),

    remove(id: string): boolean {
      if (!store().get(id)) return false
      store().remove(id)
      deps.onChange()
      void arm()
      return true
    },

    setState(id: string, state: Goal['state']): void {
      const g = store().get(id)
      if (!g || g.state === state) return
      const next = save({ ...g, state })
      if (state === 'done') deps.onGoalDone(next)
    },

    /** A report for one of Otty's steps: into the goal's chat, and the step is ticked. Null when it isn't one. */
    async finished(job: Job, report: string): Promise<{ thread?: string } | null> {
      const found = job.seriesId ? find(job.seriesId) : undefined
      if (!found) return null
      const [goal, step] = found
      const chatId = await deps.deliver(goal.chatId, goal.title, `**${step.title}**\n\n${report}`)
      const latest = store().get(goal.id)
      if (latest) save({ ...latest, ...(chatId ? { chatId } : {}), steps: latest.steps.map((s) => (s.id === step.id ? { ...s, doneAt: now() } : s)) })
      return { thread: chatId }
    }
  }
}

export type Goals = ReturnType<typeof createGoals>
