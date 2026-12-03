import { describe, expect, it, vi } from 'vitest'
import type { FoundTarget, StepTarget } from '../../shared/types'
import { target } from '../act/card'
import { readFound, type LocateResult } from '../hands'
import { missingNote, pointWords, showMe, type PointHands } from '../showMe'

describe('a step’s target (D-94)', () => {
  it('keeps the words a control is called by, and drops anything else', () => {
    expect(target({ label: '  Export…  ', role: 'menu item', menu: ['File', '', 'Export…', 3], near: 'PDF', app: 'Pages', x: 10 })).toEqual({
      label: 'Export…',
      role: 'menu item',
      menu: ['File', 'Export…'],
      near: 'PDF',
      app: 'Pages'
    })
    expect(target({ label: 'Night Shift', role: 'lever' })).toEqual({ label: 'Night Shift' })
  })
  it('is never a place: coordinates and empty labels are dropped', () => {
    expect(target({ label: '(420, 88)' })).toBeUndefined()
    expect(target({ label: '120,40' })).toBeUndefined()
    expect(target({ label: ' ' })).toBeUndefined()
    expect(target('Export')).toBeUndefined()
    // A description isn't the words on a control.
    expect(target({ label: 'the cell', role: 'field' })).toBeUndefined()
    expect(target({ label: 'A row', role: 'list row' })).toBeUndefined()
    expect(target({ label: 'Theme' })).toEqual({ label: 'Theme' })
  })
})

describe('the helper’s answer', () => {
  it('takes a box with real numbers, and nothing else', () => {
    expect(readFound('{"found":{"x":104,"y":0,"width":42,"height":33,"how":"menu","shortcut":"⇧⌘N","level":0}}')).toEqual({
      found: { x: 104, y: 0, width: 42, height: 33, how: 'menu', shortcut: '⇧⌘N', level: 0 }
    })
    expect(readFound('{"found":{"x":"1","y":0,"width":4,"height":3}}')).toEqual({ found: null, why: 'failed' })
    expect(readFound('{"found":{"x":1,"y":0,"width":0,"height":3}}')).toEqual({ found: null, why: 'failed' })
    expect(readFound('{"found":null,"why":"no-access"}')).toEqual({ found: null, why: 'no-access' })
    expect(readFound('{"found":null,"why":"rm -rf"}')).toEqual({ found: null, why: 'failed' })
    expect(readFound('nope')).toEqual({ found: null, why: 'failed' })
  })
})

const box = (over: Partial<FoundTarget> = {}): FoundTarget => ({ x: 10, y: 20, width: 30, height: 12, how: 'ax', ...over })

function hands(answers: LocateResult[]): PointHands & { points: string[]; calls: (number | undefined)[] } {
  const points: string[] = []
  const calls: (number | undefined)[] = []
  return {
    points,
    calls,
    locate: vi.fn(async (_t: StepTarget, _a: unknown, wait?: number): Promise<LocateResult> => {
      calls.push(wait)
      return answers.shift() ?? { found: null, why: 'timeout' }
    }),
    point: (found, words, risky) => points.push(`${words}${risky ? ' !' : ''}@${found.x}`)
  }
}

describe('Show me', () => {
  it('points at a control found in the window, and says nothing on the step', async () => {
    const h = hands([{ found: box() }])
    expect(await showMe(h, { label: 'Night Shift', role: 'switch' }, null, () => true)).toBeNull()
    expect(h.points).toEqual(['Night Shift@10'])
  })

  it('walks a menu path one level at a time as the user opens it', async () => {
    const h = hands([{ found: box({ how: 'menu', level: 0, x: 104 }) }, { found: box({ how: 'menu', level: 1, x: 110, shortcut: '⌘E' }) }])
    const aim: StepTarget = { label: 'Export…', menu: ['File', 'Export…'] }
    expect(await showMe(h, aim, null, () => true)).toBeNull()
    expect(h.points).toEqual(['Open File@104', 'Export…@110'])
    expect(h.calls).toEqual([undefined, 0])
  })

  it('lets go when another Show me starts', async () => {
    let alive = true
    const h = hands([{ found: box({ how: 'menu', level: 0 }) }, { found: box({ how: 'menu', level: 1 }) }])
    h.point = (found) => {
      h.points.push(String(found.level))
      alive = false
    }
    await showMe(h, { label: 'Export…', menu: ['File', 'Export…'] }, null, () => alive)
    expect(h.points).toEqual(['0'])
  })

  it('rings a control that can’t be taken back as risky', async () => {
    const h = hands([{ found: box() }])
    await showMe(h, { label: 'Empty Trash', menu: ['Finder', 'Empty Trash…'] }, null, () => true)
    expect(h.points).toEqual(['Empty Trash !@10'])
  })

  it('says why when there’s nothing to point at, never guessing a place', async () => {
    const h = hands([{ found: null, why: 'not-found' }])
    expect(await showMe(h, { label: 'Export…', menu: ['File', 'Export…'] }, null, () => true)).toBe('I can’t spot “Export…” on your screen. It may be in the File menu.')
    expect(h.points).toEqual([])
    expect(missingNote({ label: 'x', app: 'System Settings' }, 'no-app')).toBe('Open System Settings, then press Show me again.')
    expect(missingNote({ label: 'x' }, 'no-access')).toMatch(/Accessibility/)
    expect(pointWords({ label: 'Export…', menu: ['File', 'Export…'] }, box({ how: 'menu', level: 1 }))).toBe('Export…')
    // Otty says the step itself once the paw is on the control, and still "Open File" on the way there.
    expect(pointWords({ label: 'Export…', menu: ['File', 'Export…'] }, box({ how: 'menu', level: 1 }), 'Choose File › Export…')).toBe('Choose File › Export…')
    expect(pointWords({ label: 'Export…', menu: ['File', 'Export…'] }, box({ how: 'menu', level: 0 }), 'Choose File › Export…')).toBe('Open File')
  })
})
