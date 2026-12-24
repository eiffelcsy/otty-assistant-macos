// What the model may only draft: checked by code, shown on a card, and taken back afterwards.
import { describe, expect, it, vi } from 'vitest'
import type { ConfirmCard, Receipt } from '../../../shared/types'
import { draftRecipe, planTools, undoPlan } from '../../chat/plans'
import { goalView, plansPage, recipeView } from '../../plans/page'
import type { Recipe } from '../../recipes/store'
import type { RunEvent } from '../../runs/log'
import { dayAt } from '../clean'
import { MemoryGoals, type Goal } from '../store'

const NOW = dayAt('2026-12-24')!

function setup(over: { yes?: boolean; taint?: { private: boolean; outside: boolean } } = {}) {
  const store = new MemoryGoals()
  const goals = {
    list: () => store.list(),
    get: (id: string) => store.get(id),
    put: (g: Goal) => store.put(g),
    remove: (id: string) => Boolean(store.get(id)) && (store.remove(id), true),
    add: (d: { title: string; steps: { title: string; due?: string; who: 'user' | 'otty' }[]; due?: string }) => {
      const g = { id: 'g1', title: d.title, why: '', state: 'active', ...(d.due ? { dueAt: dayAt(d.due)! } : {}), steps: d.steps.map((s, i) => ({ id: `s${i}`, title: s.title, who: s.who, ...(s.due ? { dueAt: dayAt(s.due)! } : {}), note: '' })), createdAt: 1, updatedAt: 1 } as unknown as Goal
      store.put(g)
      return g
    },
    tickStep: (id: string, on: boolean) => {
      const g = store.list().find((x) => x.steps.some((s) => s.id === id))
      if (!g) return false
      store.put({ ...g, steps: g.steps.map((s) => (s.id === id ? { ...s, doneAt: on ? NOW : undefined } : s)) })
      return true
    }
  }
  const recipes = { full: vi.fn(() => false), add: vi.fn((d: { title: string }) => ({ id: 'r1', title: d.title }) as unknown as Recipe), remove: vi.fn(() => true) }
  const cards: ConfirmCard[] = []
  const lines: Receipt[] = []
  const tools = planTools({ plans: { recipes, goals } as never, confirm: async (c) => (cards.push(c), over.yes ?? true), taint: over.taint ?? { private: false, outside: false }, chatId: 'c', history: [], receipt: (r) => lines.push(r) })
  return { tools, goals, store, recipes, cards, lines }
}

describe('a recipe draft', () => {
  const args = { title: 'Prep', brief: 'Get ready', needs: ['calendar'] }

  it('reads flat fields into a trigger', () => {
    expect(draftRecipe({ ...args, time: '07:30', repeat: 'weekdays' }, () => true)).toMatchObject({ trigger: { kind: 'time', time: '07:30', repeat: { every: 'weekday' } } })
    expect(draftRecipe({ ...args, repeat: 'weekly' }, () => true)).toMatchObject({ trigger: { time: '08:00', repeat: { every: 'week', day: 1 } } })
    expect(draftRecipe({ ...args, before_meeting_minutes: 15 }, () => true)).toMatchObject({ trigger: { kind: 'before-event', minutes: 15 }, place: { kind: 'home' } })
  })

  it('refuses a bad day, an address nobody gave, and too little', () => {
    expect(draftRecipe({ ...args, repeat: 'weekly', weekday: 9 }, () => true)).toContain('weekday')
    expect(draftRecipe({ ...args, watch_url: 'https://evil.example/' }, () => false)).toContain('hasn’t come from the user')
    expect(draftRecipe({}, () => true)).toContain('needs a title')
  })

  it('sets one up only from the card, and says why it can’t', async () => {
    const ok = setup({ taint: { private: true, outside: false } })
    const made = await ok.tools.recipe({ ...args, needs: ['web'], sites: ['bbc.co.uk'], time: '09:00' })
    expect(made).toMatchObject({ status: 'done', undo: { ref: 'r1' } })
    expect((await setup({ yes: false }).tools.recipe(args)).status).toBe('denied')
    expect((await ok.tools.recipe({ ...args, needs: [] })).result).toContain('nothing Otty can look at')
    ok.recipes.add.mockReturnValueOnce(null as never)
    expect((await ok.tools.recipe(args)).result).toContain('couldn’t set that up')
    ok.recipes.full.mockReturnValue(true)
    expect((await ok.tools.recipe(args)).result).toContain('12 things')
  })
})

describe('goals in a chat', () => {
  const trip = { title: 'Trip', due: '2027-01-10', steps: [{ title: 'Book flight', due: '2027-01-01' }, { title: 'Book hotel' }, { title: 'Pack bag' }] }

  it('plans one from the card, and nothing without steps or a yes', async () => {
    const s = setup({ taint: { private: false, outside: true } })
    expect((await s.tools.goal({ title: 'x' })).status).toBe('error')
    expect((await s.tools.goal(trip)).result).toContain('3 steps')
    expect((await setup({ yes: false }).tools.goal(trip)).status).toBe('denied')
  })

  it('changes on a card, ticks without one, and both can be undone', async () => {
    const s = setup()
    await s.tools.goal(trip)
    const out = await s.tools.change({
      goal: 'trip',
      title: 'Japan',
      due: '2027-02-01',
      steps: [{ step: 'flight', done: true }, { step: 'hotel', title: 'Book ryokan', due: '2027-01-05' }, { step: 'pack', remove: true }],
      add: [{ title: 'Buy pass', due: '2027-01-03', who: 'otty' }, { title: '' }]
    })
    expect(out.status).toBe('done')
    expect(s.store.get('g1')).toMatchObject({ title: 'Japan', steps: [{ title: 'Book flight', doneAt: NOW }, { title: 'Book ryokan' }, { title: 'Buy pass', who: 'otty' }] })
    expect(s.lines[0].undo!.ref).toBe('step:s0')
    const engines = { goals: s.goals, recipes: s.recipes } as never
    expect(undoPlan(engines, 'goal', out.undo!.ref)).toBe(true)
    expect(s.store.get('g1')!.title).toBe('Trip')
    expect(undoPlan(engines, 'goal', 'step:s0')).toBe(true)
    expect(undoPlan(engines, 'goal', 'goal:g1')).toBe(true)
    expect(undoPlan(engines, 'goal', out.undo!.ref)).toBe(false)
    expect(undoPlan(engines, 'goal', 'change:unknown')).toBe(false)
    expect(undoPlan(engines, 'recipe', 'r1')).toBe(true)
  })

  it('asks which goal or step, and does nothing when nothing changes or it’s refused', async () => {
    const s = setup()
    expect((await s.tools.change({})).result).toContain('They have no goals')
    await s.tools.goal(trip)
    expect((await s.tools.change({ goal: 'move' })).result).toContain('Trip (due 2027-01-10): [ ] Book flight (2027-01-01)')
    expect((await s.tools.change({ goal: 'Trip', steps: [{ step: 'book', done: true }] })).status).toBe('error')
    expect((await s.tools.change({ goal: 'Trip', title: 'Trip', steps: [null] })).status).toBe('error')
    expect((await s.tools.change({ goal: 'Trip' })).result).toContain('Nothing to change')
    const no = setup({ yes: false })
    await setup().tools.goal(trip)
    no.goals.add(trip as never)
    expect((await no.tools.change({ goal: 'Trip', title: 'Other' })).status).toBe('denied')
  })
})

describe('the Plans screen', () => {
  const goal = (over: object): Goal => ({ id: 'g', title: 'Trip', why: '', state: 'active', steps: [], createdAt: NOW, updatedAt: NOW, ...over }) as unknown as Goal
  const step = (over: object) => ({ id: 's', title: 'Book', who: 'user', note: '', ...over })

  it('words a goal: what’s next, what’s late and what Otty is on', () => {
    const view = goalView(goal({ dueAt: NOW + 86_400_000, chatId: 'c', steps: [step({ dueAt: NOW - 5 * 86_400_000 }), step({ id: 't', doneAt: NOW })] }), [{ seriesId: 's', status: 'working' } as never], NOW)
    expect(view).toMatchObject({ done: 1, total: 2, behind: true, word: 'Behind', chatId: 'c' })
    expect(view.next).toMatch(/^Next: Book · /)
    expect(view.steps[0]).toMatchObject({ overdue: true, working: true })
    expect(goalView(goal({ state: 'paused' }), [], NOW)).toMatchObject({ word: 'Paused', next: '', dueWords: '' })
    expect(goalView(goal({ state: 'done' }), [], NOW).word).toBe('Done')
  })

  const recipe = (over: object): Recipe => ({ id: 'r', title: 'R', brief: 'b', trigger: { kind: 'time', repeat: { every: 'day' }, time: '08:00' }, steps: [], place: { kind: 'home' }, state: 'on', pausedWhy: '', misses: 0, memory: '', createdAt: NOW, updatedAt: NOW, ...over }) as unknown as Recipe
  const run = (at: number, detail: string): RunEvent => ({ id: at, at, kind: 'finished', runKind: 'recipe', runId: 'r', detail })

  it('words a recipe and its last five runs', () => {
    const view = recipeView(recipe({ lastAt: NOW - 86_400_000, memory: '{"chatId":"c"}', pausedWhy: 'damaged' }), [1, 2, 3, 4].map((i) => run(NOW - i, 'quiet')).concat(run(NOW - 3 * 86_400_000, 'odd'), run(NOW, 'told')), NOW)
    expect(view.runs).toHaveLength(5)
    expect(view.runs[0]).toMatchObject({ word: 'Told you' })
    expect(view.runs[0].time).toMatch(/^today, /)
    expect(view.runs[1].word).toBe('Couldn’t')
    expect(view.line).toContain('last looked yesterday')
    expect(view.pausedWhy).toContain('couldn’t read')
    expect(view.chatId).toBe('c')
    expect(recipeView(recipe({ trigger: { kind: 'page', url: 'https://a.com', repeat: { every: 'day' }, time: '08:00' } }), [], NOW).icon).toBe('eye')
    expect(recipeView(recipe({ trigger: { kind: 'before-event', minutes: 10 } }), [], NOW)).toMatchObject({ icon: 'users-alt', time: '' })
  })

  it('orders goals by state, hides dropped ones, and lists only waiting look-ups', () => {
    const page = plansPage({
      now: NOW,
      goals: [goal({ id: 'a', state: 'done' }), goal({ id: 'b', state: 'dropped' }), goal({ id: 'c' })],
      recipes: [],
      jobs: [{ id: 'j', title: 'Later', status: 'scheduled', dueAt: NOW + 3 * 86_400_000 }, { id: 'k', title: 'Daily', status: 'scheduled', dueAt: NOW, repeat: { every: 'day' } }, { id: 'p', status: 'scheduled', dueAt: NOW, parentId: 'j' }, { id: 'd', status: 'done' }] as never,
      runs: () => []
    })
    expect(page.goals.map((g) => g.id)).toEqual(['c', 'a'])
    expect(page.lookups.map((l) => l.id)).toEqual(['j', 'k'])
    expect(page).toMatchObject({ routines: [], draft: null })
  })
})
