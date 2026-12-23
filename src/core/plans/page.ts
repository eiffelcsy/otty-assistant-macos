import { t, uiLocale } from '../../shared/i18n'
import type { GoalStepView, GoalView, LookupView, PlansPage, RecipeView, RunView } from '../../shared/plans'
import { repeatWords } from '../../shared/repeat'
import type { Goal } from '../goals/store'
import { dayOf } from '../goals/clean'
import { health, nextStep, overdue } from '../goals/review'
import type { Job } from '../jobs/types'
import { kept } from '../recipes/run'
import type { Recipe } from '../recipes/store'
import type { RunEvent } from '../runs/log'
import type { RoutineView, TeachDraft } from '../../shared/routines'
import { looksWords, putsWords, whenWords } from './words'

// The Plans screen: one read-only look at goals and at what Otty does for you, every word chosen here (D-110).

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()
const date = (at: number) => new Date(at).toLocaleDateString(uiLocale(), { weekday: 'short', day: 'numeric', month: 'short' })
const dayWords = (at: number, now: number) =>
  sameDay(at, now) ? t('today') : sameDay(at, now - 86_400_000) ? t('yesterday') : date(at)

export function goalView(g: Goal, jobs: Job[], now: number): GoalView {
  const next = nextStep(g)
  const behind = health(g, now) !== 'fine'
  const steps = g.steps.map(
    (s): GoalStepView => ({
      id: s.id,
      title: s.title,
      who: s.who,
      dueWords: s.dueAt ? date(s.dueAt) : '',
      due: s.dueAt ? dayOf(s.dueAt) : '',
      done: s.doneAt !== undefined,
      overdue: overdue(s, now),
      note: s.note,
      working: jobs.some((j) => j.seriesId === s.id && j.status !== 'done' && j.status !== 'failed')
    })
  )
  const nextWords = next ? [t('Next: {title}', { title: next.title }), next.dueAt ? date(next.dueAt) : ''].filter(Boolean).join(' · ') : ''
  return {
    id: g.id,
    title: g.title,
    why: g.why,
    state: g.state,
    dueWords: g.dueAt ? t('Due {date}', { date: date(g.dueAt) }) : '',
    next: nextWords,
    done: g.steps.filter((s) => s.doneAt).length,
    total: g.steps.length,
    word: g.state === 'paused' ? t('Paused') : g.state === 'done' ? t('Done') : behind ? t('Behind') : '',
    behind,
    ...(g.chatId ? { chatId: g.chatId } : {}),
    steps
  }
}

const OUTCOME = () => ({ told: t('Told you'), quiet: t('Nothing new'), failed: t('Couldn’t') })

export function recipeView(r: Recipe, events: RunEvent[], now: number): RecipeView {
  const words = OUTCOME()
  const runs = events
    .filter((e) => e.kind === 'finished' || e.kind === 'failed')
    .slice(-5)
    .reverse()
    .map((e): RunView => ({ time: `${dayWords(e.at, now)}, ${new Date(e.at).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' })}`, word: words[e.detail as keyof typeof words] ?? words.failed }))
  const when = whenWords(r.trigger)
  const chatId = kept(r).chatId ?? kept(r).brief?.chatId
  return {
    id: r.id,
    title: r.title,
    icon: r.trigger.kind === 'page' ? 'eye' : r.trigger.kind === 'before-event' ? 'users-alt' : 'arrows-repeat',
    line: [when, r.lastAt ? t('last looked {day}', { day: dayWords(r.lastAt, now) }) : ''].filter(Boolean).join(' · '),
    on: r.state === 'on',
    pausedWhy: r.pausedWhy === 'damaged' ? t('Otty couldn’t read what this was allowed to do, so it stopped it.') : r.pausedWhy,
    when,
    time: r.trigger.kind === 'before-event' ? '' : r.trigger.time,
    looks: looksWords(r.trigger, r.steps),
    puts: putsWords(r.place),
    brief: r.brief,
    runs,
    ...(chatId ? { chatId } : {})
  }
}

const GOAL_ORDER = { active: 0, paused: 1, done: 2, dropped: 3 }

export function plansPage(s: { now: number; goals: Goal[]; recipes: Recipe[]; jobs: Job[]; runs(id: string): RunEvent[]; routines?: RoutineView[]; draft?: TeachDraft | null }): PlansPage {
  return {
    routines: s.routines ?? [],
    draft: s.draft ?? null,
    goals: s.goals.filter((g) => g.state !== 'dropped').sort((a, b) => GOAL_ORDER[a.state] - GOAL_ORDER[b.state]).map((g) => goalView(g, s.jobs, s.now)),
    recipes: s.recipes.map((r) => recipeView(r, s.runs(r.id), s.now)),
    // Repeating and later looks asked for in a chat, as the Logbook holds them.
    lookups: s.jobs
      .filter((j) => j.status === 'scheduled' && j.dueAt && !j.parentId)
      .map((j): LookupView => ({ id: j.id, title: j.title, line: j.repeat ? repeatWords(j.repeat, j.dueAt!) : `${dayWords(j.dueAt!, s.now)}, ${new Date(j.dueAt!).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' })}` }))
  }
}
