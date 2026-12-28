// @vitest-environment jsdom
// D-110: Plans shows goals and what Otty does, in main's words; a press sends an id back and shows what main answers.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GoalStepView, GoalView, PlansPage, RecipeView } from '../../../../shared/plans'
import { Plans } from '../Plans'

const step = (more: Partial<GoalStepView> = {}): GoalStepView => ({ id: 's1', title: 'Book the test', who: 'user', dueWords: 'Fri 8 Jan', due: '2027-01-08', done: false, overdue: false, note: '', working: false, ...more })
const goal = (more: Partial<GoalView> = {}): GoalView => ({ id: 'g1', title: 'Pass the driving test', why: 'So I can get home', state: 'active', dueWords: 'By March', next: 'Next: book the test', done: 1, total: 2, word: 'Behind', behind: true, chatId: 'c1', steps: [step(), step({ id: 's2', title: 'Practise', who: 'otty', done: true, dueWords: '', due: '' })], ...more })
const recipe = (more: Partial<RecipeView> = {}): RecipeView => ({ id: 'r1', title: 'Watch the price', icon: 'eye', line: 'Every day at 8:00', on: true, pausedWhy: '', when: 'Every day', time: '08:00', looks: 'One page', puts: 'On Home', brief: 'Has the price changed?', runs: [{ time: 'Yesterday', word: 'No change' }], chatId: 'c2', ...more })
const none: PlansPage = { goals: [], recipes: [], lookups: [], routines: [], draft: null }

let page: PlansPage
let changed: () => void
const otty = {
  plans: vi.fn(async () => page),
  onPlans: vi.fn((f: () => void) => ((changed = f), () => {})),
  newGoal: vi.fn(async (_g: object): Promise<string | null> => 'g9'),
  newRecipe: vi.fn(async (_r: object) => true),
  teachStart: vi.fn(async () => true),
  teachSave: vi.fn(async (_d: object) => {}),
  teachDiscard: vi.fn(async () => {}),
  goalAction: vi.fn(async (..._a: unknown[]) => page),
  stepAction: vi.fn(async (..._a: unknown[]) => page),
  recipeAction: vi.fn(async (..._a: unknown[]) => page),
  stopActivity: vi.fn(async (_id: string) => {}),
  playRoutine: vi.fn(async (_id: string): Promise<{ chatId: string } | null> => ({ chatId: 'c7' })),
  removeRoutine: vi.fn(async (_id: string) => {})
}
beforeEach(() => {
  page = none
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const onGoal = vi.fn()
const onOpenChat = vi.fn()
const show = async (props: Partial<Parameters<typeof Plans>[0]> = {}) => {
  const view = render(<Plans goalId={null} onGoal={onGoal} onOpenChat={onOpenChat} {...props} />)
  await act(async () => {})
  return view
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
// With nothing yet, the choices are on the screen itself.
const pick = (item: string) => press(new RegExp(`^${item}`))
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const hold = async (name: string) => {
  vi.useFakeTimers()
  fireEvent.pointerDown(screen.getByRole('button', { name }))
  await act(() => vi.advanceTimersByTimeAsync(2000))
  vi.useRealTimers()
}

describe('Plans with nothing yet', () => {
  it('invites a first plan, and reads again when main says they changed', async () => {
    await show()
    expect(screen.getByText('Tell Otty something you want to get done, or something to keep an eye on.')).toBeTruthy()
    page = { ...none, goals: [goal()] }
    await act(async () => changed())
    expect(screen.getByRole('button', { name: /Pass the driving test/ })).toBeTruthy()
  })

  it('adds a goal and opens it', async () => {
    await show()
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
    await pick('A goal')
    type('What do you want to get done?', 'Run 5k')
    type('By when (if there’s a date)', '2027-03-01')
    await press('Add it')
    expect(otty.newGoal).toHaveBeenCalledWith({ title: 'Run 5k', why: '', due: '2027-03-01', steps: [] })
    expect(onGoal).toHaveBeenCalledWith('g9')
    expect(screen.queryByRole('form', { name: 'A goal' })).toBeNull()
  })

  it('keeps the form and says why when main refuses', async () => {
    otty.newGoal.mockResolvedValueOnce(null)
    otty.newRecipe.mockResolvedValueOnce(false)
    await show()
    await pick('A goal')
    type('What do you want to get done?', ' ')
    await press('Add it')
    expect(screen.getByRole('alert').textContent).toBe('Give it a name first.')
    await press('Cancel')
    await pick('Watch a page')
    type('Page address', 'nope')
    await press('Start it')
    expect(screen.getByRole('alert').textContent).toContain('Check the address')
    type('Page address', 'nus.edu.sg')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['Watch a page', { 'Page address': 'a.sg', 'What do you care about?': 'the date', 'Look every day at': '09:00' }, { kind: 'watch', url: 'a.sg', about: 'the date', time: '09:00' }],
    ['Prepare for my week', { 'Every Monday at': '07:30', 'A website to check too (if you like)': 'nus.edu.sg' }, { kind: 'week', time: '07:30', web: 'nus.edu.sg' }],
    ['Draft replies for me', { 'Every day at': '18:00' }, { kind: 'replies', time: '18:00' }],
    ['Brief me before meetings', { 'How long before': '30' }, { kind: 'meetings', minutes: 30 }]
  ])('%s sends exactly what was typed', async (item, typed, sent) => {
    await show()
    await pick(item)
    for (const [label, value] of Object.entries(typed)) type(label, value)
    await press('Start it')
    expect(otty.newRecipe).toHaveBeenCalledWith(sent)
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('teaching: starts watching, or says it can’t while paused; Escape closes it', async () => {
    const onTeaching = vi.fn()
    otty.teachStart.mockResolvedValueOnce(false)
    await show({ teaching: true, onTeaching })
    await press('Start')
    expect(screen.getByRole('alert').textContent).toBe('Otty can’t watch while it’s paused.')
    await press('Start')
    expect(onTeaching).toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('form', { name: 'Teach Otty a routine' }), { key: 'Escape' })
    expect(onTeaching).toHaveBeenCalledTimes(2)
  })
})

describe('a goal', () => {
  it('lists with its next step and progress, and opens', async () => {
    page = { ...none, goals: [goal()] }
    await show()
    expect(screen.getByText('Next: book the test')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: '1 of 2' })).toBeTruthy()
    await press(/Pass the driving test/)
    expect(onGoal).toHaveBeenCalledWith('g1')
  })

  it('ticks, unticks, hands a step to Otty, dates and removes it', async () => {
    page = { ...none, goals: [goal()] }
    await show({ goalId: 'g1' })
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'Book the test' })))
    expect(otty.stepAction).toHaveBeenLastCalledWith('s1', 'tick', undefined)
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'Practise' })))
    expect(otty.stepAction).toHaveBeenLastCalledWith('s2', 'untick', undefined)
    await press('Let Otty do this')
    expect(otty.stepAction).toHaveBeenLastCalledWith('s1', 'otty', undefined)
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Change the date' })[0]))
    await act(async () => void type('Date', '2027-02-02'))
    expect(otty.stepAction).toHaveBeenLastCalledWith('s1', 'date', '2027-02-02')
    fireEvent.keyDown(screen.getByLabelText('Date'), { key: 'Escape' })
    expect(screen.queryByLabelText('Date')).toBeNull()
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Remove this step' })[0]))
    expect(otty.stepAction).toHaveBeenLastCalledWith('s1', 'remove', undefined)
  })

  it('says Otty is on a step, and waits before asking again', async () => {
    page = { ...none, goals: [goal({ steps: [step({ working: true, overdue: true })] })] }
    await show({ goalId: 'g1' })
    expect(screen.getByText('Otty is on it.')).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Let Otty do this' }).disabled).toBe(true)
  })

  it('adds a step (not a blank one), pauses, finishes, drops by holding, and opens its chat', async () => {
    page = { ...none, goals: [goal()] }
    await show({ goalId: 'g1' })
    const add = screen.getByLabelText<HTMLInputElement>('Add a step')
    await act(async () => void fireEvent.submit(add.closest('form')!))
    expect(otty.goalAction).not.toHaveBeenCalled()
    fireEvent.change(add, { target: { value: 'Buy L plates' } })
    await act(async () => void fireEvent.submit(add.closest('form')!))
    expect(otty.goalAction).toHaveBeenLastCalledWith('g1', 'add', { title: 'Buy L plates' })
    expect(add.value).toBe('')
    await press('Pause')
    expect(otty.goalAction).toHaveBeenLastCalledWith('g1', 'pause', undefined)
    await press('Mark as done')
    expect(otty.goalAction).toHaveBeenLastCalledWith('g1', 'done', undefined)
    await press('Open its chat')
    expect(onOpenChat).toHaveBeenCalledWith('c1')
    await hold('Hold to drop')
    await waitFor(() => expect(onGoal).toHaveBeenCalledWith(null))
    expect(otty.goalAction).toHaveBeenLastCalledWith('g1', 'drop', undefined)
  })

  it('a paused goal resumes, a done one only drops, and twelve steps is the limit', async () => {
    page = { ...none, goals: [goal({ state: 'paused' })] }
    const view = await show({ goalId: 'g1' })
    await press('Resume')
    expect(otty.goalAction).toHaveBeenLastCalledWith('g1', 'resume', undefined)
    view.unmount()
    page = { ...none, goals: [goal({ state: 'done', steps: Array.from({ length: 12 }, (_, i) => step({ id: `s${i}` })) })] }
    await show({ goalId: 'g1' })
    expect(screen.queryByRole('button', { name: 'Mark as done' })).toBeNull()
    expect(screen.queryByLabelText('Add a step')).toBeNull()
  })
})

describe('things Otty does for you', () => {
  it('has one New button, on the first section’s label, with the same choices', async () => {
    page = { ...none, goals: [goal()], recipes: [recipe()] }
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    await act(async () => void fireEvent.click(screen.getByRole('menuitem', { name: 'Watch a page' })))
    expect(screen.getByRole('form', { name: 'Watch a page' })).toBeTruthy()
  })

  it('turns one off and on, and opens it to change the time, run or remove it', async () => {
    page = { ...none, recipes: [recipe()] }
    await show()
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'Keep doing “Watch the price”' })))
    expect(otty.recipeAction).toHaveBeenLastCalledWith('r1', 'off', undefined)
    await press(/Every day at 8:00/)
    expect(within(screen.getByRole('list', { name: 'Last few times' })).getByText('No change')).toBeTruthy()
    await act(async () => void type('Time', '10:15'))
    expect(otty.recipeAction).toHaveBeenLastCalledWith('r1', 'time', '10:15')
    await press('Run now')
    expect(otty.recipeAction).toHaveBeenLastCalledWith('r1', 'run', undefined)
    await press('Open its chat')
    expect(onOpenChat).toHaveBeenCalledWith('c2')
    await hold('Hold to remove')
    expect(otty.recipeAction).toHaveBeenLastCalledWith('r1', 'remove', undefined)
  })

  it('says why one paused itself and offers Try again', async () => {
    page = { ...none, recipes: [recipe({ on: false, pausedWhy: 'The page is gone.', runs: [] })] }
    await show()
    await press(/The page is gone/)
    await press('Try again')
    expect(otty.recipeAction).toHaveBeenLastCalledWith('r1', 'on', undefined)
  })

  it('cancels a look-up, and plays or removes a routine', async () => {
    page = { ...none, lookups: [{ id: 'j1', title: 'Check the queue', line: 'At 9' }], routines: [{ id: 't1', title: 'Export slides', line: 'Keynote · 3 steps' }] }
    await show()
    await press('Cancel “Check the queue”')
    expect(otty.stopActivity).toHaveBeenCalledWith('j1')
    await press('Play “Export slides”')
    expect(onOpenChat).toHaveBeenCalledWith('c7')
    otty.playRoutine.mockResolvedValueOnce(null)
    onOpenChat.mockClear()
    await press('Play “Export slides”')
    expect(onOpenChat).not.toHaveBeenCalled()
    await hold('Hold to remove')
    expect(otty.removeRoutine).toHaveBeenCalledWith('t1')
  })
})

describe('checking what Otty watched (D-123)', () => {
  const draft = { title: 'Export', app: 'Keynote', steps: [{ text: 'Open File', you: false, locked: false }, { text: 'Type the password', you: true, locked: true }, { text: 'Click Export', you: false, locked: false }] }

  it('saves the steps reordered, reworded and trimmed, each tied to what was watched', async () => {
    page = { ...none, draft }
    await show()
    type('What it’s called', 'Export PDF')
    type('Step 1', 'Open the File menu')
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'You type this', checked: true }).disabled).toBe(true)
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0]))
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Remove this step' })[2]))
    await act(async () => void fireEvent.click(screen.getAllByRole('checkbox', { name: 'You type this' })[1]))
    await press('Save')
    expect(otty.teachSave).toHaveBeenCalledWith({ title: 'Export PDF', steps: [{ from: 1, text: 'Type the password', you: true }, { from: 0, text: 'Open the File menu', you: true }] })
  })

  it('can be thrown away, and can’t be saved empty', async () => {
    page = { ...none, draft: { ...draft, steps: [draft.steps[0]] } }
    await show()
    await press('Remove this step')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true)
    await press('Throw away')
    expect(otty.teachDiscard).toHaveBeenCalled()
  })
})
