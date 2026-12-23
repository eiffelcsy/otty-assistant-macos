import { randomUUID } from 'crypto'
import { validTime, type RecipeDraft } from '../../shared/plans'
import { readRepeat } from '../../shared/repeat'
import { t } from '../../shared/i18n'
import type { ConfirmCard, Receipt } from '../../shared/types'
import { goalCard, goalChangeCard, recipeCard } from '../cards'
import { cleanGoal, dayAt, dayOf, line, STEPS_MAX, TITLE } from '../goals/clean'
import type { Goals } from '../goals/review'
import type { Goal, GoalStep } from '../goals/store'
import { isKnownUrl } from '../knownUrls'
import { cardLines } from '../plans/words'
import type { Message } from '../providers/types'
import { cleanDraft, stepsFor } from '../recipes/clean'
import type { Recipes } from '../recipes/run'
import type { RunTaint } from '../toolSafety'
import { text, type ToolOutcome } from '../tools'
import type { Confirm } from './offers'

// D-110: what a chat's model may only draft. Code checks it, the card shows it, and the user starts it.

export interface PlanEngines {
  recipes: Recipes
  goals: Goals
}

export interface PlanTurn {
  plans: PlanEngines
  confirm: Confirm
  taint: RunTaint
  chatId: string
  history: Message[]
  /** A line with an Undo, for a change that needed no card. */
  receipt(r: Receipt): void
}

const declined: ToolOutcome = { result: 'The user declined.', status: 'denied' }
const error = (result: string): ToolOutcome => ({ result, status: 'error' })

/** The model's flat fields as a draft. A watched page must be an address the user or a search gave. */
export function draftRecipe(args: Record<string, unknown>, known: (url: string) => boolean): RecipeDraft | string {
  const time = validTime(args.time) ? args.time : '08:00'
  const repeat = args.repeat === 'weekdays' ? { every: 'weekday' } : args.repeat === 'weekly' ? { every: 'week', day: args.weekday ?? 1 } : { every: 'day' }
  if (!readRepeat(JSON.stringify(repeat))) return 'weekday is 0 (Sunday) to 6.'
  const url = text(args, 'watch_url').trim()
  if (url && !known(url)) return 'That address hasn’t come from the user or a search. Ask them for the page’s address.'
  const trigger = url ? { kind: 'page', url, repeat, time } : args.before_meeting_minutes !== undefined ? { kind: 'before-event', minutes: args.before_meeting_minutes } : { kind: 'time', repeat, time }
  const draft = cleanDraft({ title: args.title, brief: args.brief, trigger, needs: args.needs, sites: args.sites, place: { kind: args.before_meeting_minutes !== undefined && args.place !== 'chat' ? 'home' : args.place } })
  return draft ?? 'That needs a title, a brief, and either a time, minutes before meetings, or an https page. Sites are plain names like bbc.co.uk.'
}

async function recipe(p: PlanTurn, args: Record<string, unknown>): Promise<ToolOutcome> {
  const draft = draftRecipe(args, (url) => isKnownUrl(url, p.history))
  if (typeof draft === 'string') return error(draft)
  const steps = stepsFor(draft)
  if (!steps) return error('There’s nothing Otty can look at for that. It can read the calendar, reminders, coursework and public web pages that are connected.')
  if (p.plans.recipes.full()) return error('Otty already does 12 things regularly. Ask the user to turn one off in Plans first.')
  // Words that came from someone else, or could carry private things to the web, are shown to be checked.
  const reaches = steps.some((s) => s.scope.tools.includes('read_page'))
  const from = p.taint.outside ? ('page' as const) : reaches && p.taint.private ? ('private' as const) : undefined
  const card: ConfirmCard = recipeCard(draft.title, cardLines(draft.trigger, steps, draft.place, from ? draft.brief : undefined), from)
  if (!(await p.confirm(card))) return declined
  const time = card.plan?.time
  if (draft.trigger.kind !== 'before-event' && validTime(time)) draft.trigger = { ...draft.trigger, time }
  const made = p.plans.recipes.add(draft)
  if (!made) return error('Otty couldn’t set that up.')
  return { result: `Set up “${made.title}”. It’s in Plans, where they can change or remove it.`, status: 'done', undo: { ref: made.id, label: t('Remove “{title}”', { title: made.title }) } }
}

async function goal(p: PlanTurn, args: Record<string, unknown>): Promise<ToolOutcome> {
  const draft = cleanGoal(args)
  if (!draft || !draft.steps.length) return error('That needs a title and at least one step.')
  const card = goalCard(draft, p.taint.outside ? 'page' : undefined)
  if (!(await p.confirm(card))) return declined
  const made = p.plans.goals.add(card.goal ?? draft, p.chatId)
  return { result: `Planned “${made.title}” with ${made.steps.length} steps. It’s in Plans.`, status: 'done', undo: { ref: `goal:${made.id}`, label: t('Remove “{title}”', { title: made.title }) } }
}

/** The one whose title is those words, else the only one containing them. */
function match<T extends { title: string }>(list: T[], words: string): T | undefined {
  const w = words.toLowerCase().trim()
  if (!w) return undefined
  const exact = list.find((x) => x.title.toLowerCase() === w)
  const near = list.filter((x) => x.title.toLowerCase().includes(w))
  return exact ?? (near.length === 1 ? near[0] : undefined)
}

const listGoals = (goals: Goal[]) =>
  goals.length
    ? goals.map((g) => `${g.title}${g.dueAt ? ` (due ${dayOf(g.dueAt)})` : ''}: ${g.steps.map((s) => `[${s.doneAt ? 'x' : ' '}] ${s.title}${s.dueAt ? ` (${dayOf(s.dueAt)})` : ''}`).join('; ')}`).join('\n')
    : 'They have no goals.'

/** What was last changed on a card, so its Undo can put it back. Gone after a restart, when Undo says it can't. */
const before = new Map<string, Goal>()

async function change(p: PlanTurn, args: Record<string, unknown>): Promise<ToolOutcome> {
  const open = p.plans.goals.list().filter((g) => g.state === 'active' || g.state === 'paused')
  const found = match(open, text(args, 'goal'))
  const asked = (Array.isArray(args.steps) ? args.steps : []) as Record<string, unknown>[]
  const added = (Array.isArray(args.add) ? args.add : []) as Record<string, unknown>[]
  const retitle = line(args.title, TITLE)
  const redate = dayAt(args.due)
  if (!found) return { result: `Which goal? Their goals:\n${listGoals(open)}`, status: 'done' }

  const lines: string[] = []
  const tick: GoalStep[] = []
  let steps = found.steps
  for (const a of asked) {
    const step = match(found.steps, typeof a?.step === 'string' ? a.step : '')
    if (!step) return { result: `No such step. Their goals:\n${listGoals(open)}`, status: 'error' }
    if (a.done === true && !step.doneAt) tick.push(step)
    const title = line(a.title, TITLE)
    const due = dayAt(a.due)
    if (a.remove === true) {
      lines.push(t('Remove “{step}”', { step: step.title }))
      steps = steps.filter((s) => s.id !== step.id)
      continue
    }
    if (title && title !== step.title) lines.push(`${step.title} → ${title}`)
    if (due !== null && due !== step.dueAt) lines.push(`${title || step.title}: ${step.dueAt ? dayOf(step.dueAt) : t('no date')} → ${dayOf(due)}`)
    steps = steps.map((s) => (s.id === step.id ? { ...s, ...(title ? { title } : {}), ...(due !== null ? { dueAt: due } : {}) } : s))
  }
  for (const a of added) {
    const title = line(a?.title, TITLE)
    if (!title || steps.length >= STEPS_MAX) continue
    const due = dayAt(a.due)
    lines.push(t('Add “{step}”', { step: title }))
    steps = [...steps, { id: randomUUID(), title, who: a.who === 'otty' ? 'otty' : 'user', ...(due !== null ? { dueAt: due } : {}), note: '' }]
  }
  if (retitle && retitle !== found.title) lines.push(`${found.title} → ${retitle}`)
  if (redate !== null && redate !== found.dueAt) lines.push(`${found.dueAt ? dayOf(found.dueAt) : t('no date')} → ${dayOf(redate)}`)
  if (!lines.length && !tick.length) return { result: `Nothing to change. Their goals:\n${listGoals(open)}`, status: 'done' }

  const ref = `change:${randomUUID()}`
  if (lines.length) {
    if (!(await p.confirm(goalChangeCard(found.title, lines)))) return declined
    before.set(ref, found)
    p.plans.goals.put({ ...found, ...(retitle ? { title: retitle } : {}), ...(redate !== null ? { dueAt: redate } : {}), steps })
  }
  for (const step of tick) {
    if (!p.plans.goals.tickStep(step.id, true)) continue
    p.receipt({ allowed: true, verb: t('Ticked off'), what: `“${step.title}”`, undo: { kind: 'goal', ref: `step:${step.id}`, label: t('Untick “{step}”', { step: step.title }) } })
  }
  return { result: 'Done.', status: 'done', ...(lines.length ? { undo: { ref, label: t('Put the goal back as it was') } } : {}) }
}

/** Takes back what a card or line made. False when it can't. */
export function undoPlan(plans: PlanEngines, kind: 'recipe' | 'goal', ref: string): boolean {
  if (kind === 'recipe') return plans.recipes.remove(ref)
  const [what, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)]
  if (what === 'goal') return plans.goals.remove(id)
  if (what === 'step') return plans.goals.tickStep(id, false)
  const was = before.get(ref)
  if (!was || !plans.goals.get(was.id)) return false
  plans.goals.put(was)
  return true
}

export const planTools = (p: PlanTurn) => ({
  recipe: (args: Record<string, unknown>) => recipe(p, args),
  goal: (args: Record<string, unknown>) => goal(p, args),
  change: (args: Record<string, unknown>) => change(p, args)
})
