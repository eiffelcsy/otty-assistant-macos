import { cleanGoal, dayAt } from '../../goals/clean'
import { ready } from '../../recipes/ready'
import { validTime } from '../../../shared/plans'
import { beginTeaching, chat, goals, plans, recipes, teach } from '../brain'
import type { TeachSave } from '../../../shared/routines'
import { handle } from '../channels'

// D-110: the Plans screen. Windows send ids and form fields; recipes and goals check them.
export function registerPlans(): void {
  handle('plans:get', () => plans())
  handle('plans:new-recipe', (_e, form: unknown) => {
    const draft = ready(form)
    return Boolean(draft && recipes.add(draft))
  })
  handle('plans:recipe', async (_e, id: string, action: 'on' | 'off' | 'run' | 'remove' | 'time', time?: string) => {
    if (action === 'on' || action === 'off') recipes.turn(id, action === 'on')
    else if (action === 'run') await recipes.runNow(id)
    else if (action === 'remove') recipes.remove(id)
    else if (validTime(time)) recipes.setTime(id, time)
    return plans()
  })
  handle('plans:new-goal', (_e, form: unknown) => {
    const draft = cleanGoal(form)
    return draft ? goals.add(draft).id : null
  })
  handle('plans:goal', (_e, id: string, action: 'pause' | 'resume' | 'done' | 'drop' | 'add', step?: { title?: unknown; due?: unknown }) => {
    if (action === 'add') {
      if (typeof step?.title === 'string') goals.addStep(id, step.title, typeof step.due === 'string' ? step.due : undefined)
    } else goals.setState(id, ({ pause: 'paused', resume: 'active', done: 'done', drop: 'dropped' } as const)[action])
    return plans()
  })
  handle('plans:step', async (_e, id: string, action: 'tick' | 'untick' | 'remove' | 'date' | 'otty', date?: string) => {
    if (action === 'tick' || action === 'untick') goals.tickStep(id, action === 'tick')
    else if (action === 'remove') goals.removeStep(id)
    else if (action === 'otty') await goals.startStep(id)
    else goals.dateStep(id, dayAt(date))
    return plans()
  })
  // D-123: routines. Starting is only ever the user's press; Save takes places in the draft, never controls.
  handle('teach:start', (_e, routineId?: string, index?: number) => beginTeaching(routineId !== undefined && index !== undefined ? { routineId, index } : undefined))
  handle('teach:save', (_e, form: unknown) => Boolean(teach.save(form as TeachSave)))
  handle('teach:discard', () => teach.cancel())
  handle('routine:play', (_e, id: string) => chat.playRoutine(id))
  handle('routine:remove', (_e, id: string) => teach.remove(id))
  handle('steps:next', (_e, answerId: string, sure?: boolean) => chat.doNext(answerId, sure === true))
  handle('chat:edit-card', (_e, confirmId: string, edit: { time?: unknown; goal?: unknown }) => chat.editCard(confirmId, edit))
}
