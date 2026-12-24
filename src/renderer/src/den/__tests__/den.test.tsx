// @vitest-environment jsdom
// D-124: Otty's den: play with Otty, keepsakes, little promises and the story, all from main's page.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type * as Motion from 'motion/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DenPage } from '../../../../shared/den'
import { Den } from '../Den'

// jsdom has no layout or animation: the hooks are faked so a throw's two legs can be stepped through.
const motion = vi.hoisted(() => ({ reduced: true, legs: [] as (() => void)[], land: null as null | (() => void) }))
vi.mock('motion/react', async (original) => {
  const real = await original<typeof Motion>()
  return {
    ...real,
    useReducedMotion: () => motion.reduced,
    useAnimate: () => [{ current: document.createElement('span') }, () => Object.assign(new Promise<void>((done) => motion.legs.push(done)), { stop: () => {} })],
    m: {
      span: ({ children, onAnimationComplete, className }: { children: React.ReactNode; onAnimationComplete: () => void; className: string }) => {
        motion.land = onAnimationComplete
        return createElement('span', { className }, children)
      }
    }
  }
})

const full: DenPage = {
  keepsakes: [{ id: 'question', at: 0, fresh: true }],
  snacks: 2,
  promises: [{ id: 'p1', text: 'Drink water', everyDay: true, kept: false }],
  story: [
    { at: new Date(2026, 0, 5).getTime(), kind: 'keepsake', id: 'question' },
    { at: 0, kind: 'goal', title: 'Run 5k' },
    { at: 0, kind: 'month' },
    { at: 0, kind: 'year', years: 1 },
    { at: 0, kind: 'year', years: 3 }
  ],
  stats: { words: 1, kept: 4, lookups: 0, promises: 2 }
}

let page: DenPage
let changed: () => void
const otty = {
  den: vi.fn(async () => page),
  onLogbook: vi.fn((f: () => void) => ((changed = f), () => {})),
  feedDen: vi.fn(async () => ({ ...page, snacks: page.snacks - 1 })),
  addPromise: vi.fn(async (_t: string, _d: boolean) => page),
  tickPromise: vi.fn(async (_id: string, _on: boolean) => page),
  dropPromise: vi.fn(async (_id: string) => ({ ...page, promises: [] })),
  petInteract: vi.fn()
}
beforeEach(() => {
  page = full
  motion.reduced = true
  motion.legs = []
  motion.land = null
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const show = async () => {
  const view = render(<Den />)
  await act(async () => {})
  return view
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))

describe('playing', () => {
  it('a snack goes from the basket, by button or dropped on Otty, and not once it’s empty', async () => {
    const { container } = await show()
    expect(within(screen.getByRole('list', { name: 'Snack basket' })).getAllByRole('listitem').length).toBe(2)
    await press('Give a snack')
    expect(otty.feedDen).toHaveBeenCalledTimes(1)
    expect(within(screen.getByRole('list', { name: 'Snack basket' })).getAllByRole('listitem').length).toBe(1)

    const target = container.querySelector('.den__otty')!
    const data = { types: ['application/x-otty-snack'], setData: vi.fn() }
    fireEvent.dragStart(container.querySelector('.den__snack')!, { dataTransfer: data })
    fireEvent.dragOver(target, { dataTransfer: data })
    fireEvent.dragEnter(target, { dataTransfer: data })
    fireEvent.dragLeave(target, { dataTransfer: data })
    await act(async () => void fireEvent.drop(target, { dataTransfer: data }))
    fireEvent.dragEnd(container.querySelector('.den__snack') ?? target)
    expect(otty.feedDen).toHaveBeenCalledTimes(2)
    // Something else dragged over him is left alone.
    await act(async () => void fireEvent.drop(target, { dataTransfer: { types: ['Files'] } }))
    expect(otty.feedDen).toHaveBeenCalledTimes(2)
  })

  it('says the basket is empty, and a press still pats him', async () => {
    page = { ...full, snacks: 0 }
    await show()
    const snack = screen.getByRole<HTMLButtonElement>('button', { name: 'Give a snack' })
    expect(snack.disabled).toBe(true)
    expect(snack.title).toBe('The basket is empty for now')
    await press('Pat Otty')
    expect(otty.petInteract).toHaveBeenCalledWith('pat')
  })

  it('with Reduce Motion a tossed shell just lands, one at a time', async () => {
    const { container } = await show()
    vi.useFakeTimers()
    await press('Toss a shell')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Toss a shell' }).disabled).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(1500))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Toss a shell' }).disabled).toBe(false)
    expect(otty.petInteract).toHaveBeenCalledWith('pat')
    expect(container.querySelector('.den__tossed')).toBeNull()
  })

  it('otherwise Otty swims out to where the water was pressed and brings it home', async () => {
    motion.reduced = false
    const { container } = await show()
    const stage = container.querySelector('.den__stage')!
    fireEvent.pointerDown(stage, { clientX: 200, clientY: 40 })
    fireEvent.pointerUp(stage, { clientX: 240, clientY: 40 })
    await act(async () => motion.land!())
    expect(container.querySelector('[data-swimming]')).toBeTruthy()
    await act(async () => motion.legs[0]())
    expect(container.querySelector('.den__carried')).toBeTruthy()
    await act(async () => motion.legs[1]())
    expect(container.querySelector('[data-swimming]')).toBeNull()
    expect(otty.petInteract).toHaveBeenCalledWith('pat')
    // A release with no press on the water (on a button, say) throws nothing.
    fireEvent.pointerUp(stage, { clientX: 1, clientY: 1 })
    expect(container.querySelector('.den__tossed')).toBeNull()
  })
})

describe('keepsakes', () => {
  it('names the ones found, and says how to find the others', async () => {
    await show()
    const shelf = screen.getByRole('region', { name: 'Keepsakes' })
    expect(within(shelf).getByText('The first thing you asked Otty.')).toBeTruthy()
    await press('Not found yet: Drop a file on Otty')
    expect(within(shelf).getByText('Drop a file on Otty')).toBeTruthy()
    expect(within(shelf).queryByText('The first file you opened together.')).toBeNull()
  })

  it('keeps a new one shining after a reload says it was seen', async () => {
    await show()
    page = { ...full, keepsakes: [{ id: 'question', at: 0, fresh: false }] }
    await press('Give a snack')
    expect(screen.getByRole('button', { name: 'First hello' }).className).toContain('den__keepsake--new')
  })
})

describe('little promises', () => {
  it('adds one (every day if ticked), ticks it, and removes it', async () => {
    await show()
    const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'A little promise for today' })
    await act(async () => void fireEvent.submit(box.closest('form')!))
    expect(otty.addPromise).not.toHaveBeenCalled()
    fireEvent.change(box, { target: { value: 'Walk' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Every day' }))
    await press('Add')
    expect(otty.addPromise).toHaveBeenCalledWith('Walk', true)
    expect(box.value).toBe('')
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: /Drink water/ })))
    expect(otty.tickPromise).toHaveBeenCalledWith('p1', true)
    expect(otty.petInteract).toHaveBeenCalledWith('pat')
    await press('Remove “Drink water”')
    expect(otty.dropPromise).toHaveBeenCalledWith('p1')
    expect(screen.queryByText('Drink water')).toBeNull()
  })

  it('offers no fourth promise', async () => {
    page = { ...full, promises: [1, 2, 3].map((n) => ({ id: `p${n}`, text: `n${n}`, everyDay: false, kept: true })) }
    await show()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('our story', () => {
  it('lists what was done together and this month’s numbers above zero, and Esc closes it', async () => {
    await show()
    await press('Our story')
    const sheet = screen.getByRole('dialog', { name: 'Our story' })
    for (const line of ['First hello', 'Goal reached: Run 5k', 'A month of swimming together', 'A year of swimming together', '3 years of swimming together', '1 new word this month', '4 things kept this month', '2 little promises kept this month'])
      expect(within(sheet).getByText(line)).toBeTruthy()
    expect(within(sheet).queryByText(/look-up/)).toBeNull()
    expect(document.activeElement).toBe(within(sheet).getByRole('button', { name: 'Close' }))
    fireEvent.keyDown(window, { key: 'a' })
    await act(async () => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('words one and many the right way, and an empty story invites', async () => {
    page = { ...full, story: [], stats: { words: 3, kept: 1, lookups: 1, promises: 1 } }
    await show()
    await press('Our story')
    for (const line of ['3 new words this month', '1 thing kept this month', '1 look-up this month', '1 little promise kept this month', 'Your story starts with your first hello.'])
      expect(screen.getByText(line)).toBeTruthy()
    await press('Close')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reads again when something was done', async () => {
    page = { ...full, stats: { words: 0, kept: 0, lookups: 5, promises: 0 } }
    await show()
    page = { ...page, snacks: 5 }
    await act(async () => changed())
    expect(within(screen.getByRole('list', { name: 'Snack basket' })).getAllByRole('listitem').length).toBe(5)
    await press('Our story')
    expect(screen.getByText('5 look-ups this month')).toBeTruthy()
  })
})
