// @vitest-environment jsdom
// D-118c: the grid by keyboard, mouse and clipboard, its menu and tabs, and Otty's suggested changes.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Change } from '../../../../shared/docs/blocks'
import { parseSheet, sheetFromCsv, writeSheet, type SheetContent } from '../../../../shared/docs/sheet'
import { flaggedCells, flagLine, SheetView } from '../SheetView'

let body = ''
const onDecide = vi.fn()
const onTab = vi.fn()
function Host({ readOnly, changes }: { readOnly?: boolean; changes?: Change[] }) {
  const [value, set] = useState(body)
  return <SheetView body={value} readOnly={readOnly} changes={changes} onDecide={onDecide} onTab={onTab} onChange={(next) => set((body = next))} />
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const csv = 'Item,Cost\nHall,240\nTea,40\nTotal,=SUM(B2:B3)'
const open = (props: Parameters<typeof Host>[0] = {}, content = sheetFromCsv(csv) as SheetContent) => {
  body = writeSheet(content)
  return render(<Host {...props} />)
}
const cell = (ref: string) => document.querySelector<HTMLElement>(`[data-ref="${ref}"]`)!
const input = () => document.querySelector<HTMLTextAreaElement>('textarea.sheet__input')!
const key = (k: string, more: object = {}) => fireEvent.keyDown(input(), { key: k, ...more })
const click = (ref: string, more: object = {}) => fireEvent.mouseDown(cell(ref), { button: 0, ...more })
const type = (text: string) => fireEvent.change(input(), { target: { value: text } })
const sheet = (i = 0) => parseSheet(body).sheets[i]
const value = (ref: string) => sheet().cells[ref]?.v
const at = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Cell name' }).value
const menu = (ref: string, item: string) => {
  fireEvent.contextMenu(cell(ref), { clientX: 10, clientY: 10 })
  fireEvent.click(within(screen.getByRole('menu')).getByText(item))
}
const clip = (data: Record<string, string> = {}) => ({ clipboardData: { setData: (k: string, v: string) => void (data[k] = v), getData: (k: string) => data[k] ?? '' } })

describe('moving and typing', () => {
  it('goes by arrows, ⌘arrows, Tab and the name box', () => {
    open()
    key('ArrowDown', { metaKey: true })
    expect(at()).toBe('A4')
    key('ArrowRight')
    expect(at()).toBe('B4')
    key('ArrowUp', { metaKey: true })
    expect(at()).toBe('B1')
    key('ArrowRight', { metaKey: true })
    key('Tab', { shiftKey: true })
    key('Tab')
    const name = screen.getByRole('textbox', { name: 'Cell name' })
    fireEvent.change(name, { target: { value: 'c3' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(at()).toBe('C3')
    fireEvent.change(name, { target: { value: 'nonsense' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(at()).toBe('C3')
    fireEvent.blur(name)
    key('a', { metaKey: true })
    expect(at()).toBe('A1:B4')
  })

  it('edits with Enter or a double click, keeps with Tab, and redoes with ⇧⌘Z', () => {
    open()
    click('A2')
    key('Enter')
    expect(input().value).toBe('Hall')
    type('Room')
    key('Tab')
    expect(value('A2')).toBe('Room')
    fireEvent.doubleClick(cell('B2'))
    type('1')
    key('Enter', { shiftKey: true })
    key('z', { metaKey: true })
    key('z', { metaKey: true, shiftKey: true })
    expect(value('B2')).toBe(1)
  })

  it('leaves a Chinese composition alone', () => {
    open()
    click('C1')
    fireEvent.compositionStart(input())
    type('ㄓ')
    key('Enter', { isComposing: true })
    expect(sheet().cells.C1).toBeUndefined()
    type('中')
    key('Enter')
    expect(value('C1')).toBe('中')
  })

  it('takes typing in the formula bar', () => {
    open()
    click('C1')
    const bar = screen.getByRole('textbox', { name: 'Cell content' })
    fireEvent.focus(bar)
    fireEvent.change(bar, { target: { value: '=B2+B3' } })
    fireEvent.blur(bar)
    expect(cell('C1').textContent).toBe('280')
  })

  it('bolds, clears but keeps the format, and fills down', () => {
    open()
    click('B2')
    key('b', { metaKey: true })
    expect(sheet().cells.B2.b).toBe(true)
    key('Backspace')
    expect(sheet().cells.B2).toEqual({ b: true })
    click('B3')
    click('B4', { shiftKey: true })
    key('d', { metaKey: true })
    expect(value('B4')).toBe(40)
  })
})

describe('mouse', () => {
  it('drags a selection, and points a range into a formula', () => {
    open()
    click('B2')
    fireEvent.mouseEnter(cell('B3'), { buttons: 1 })
    expect(at()).toBe('B2:B3')
    click('D1')
    type('=SUM(')
    click('B2')
    fireEvent.mouseEnter(cell('B3'), { buttons: 1 })
    fireEvent.mouseUp(window)
    expect(input().value).toBe('=SUM(B2:B3')
  })

  it('drags the fill handle, and a column wider', () => {
    open()
    click('B3')
    fireEvent.mouseDown(document.querySelector('.sheet__fill')!)
    fireEvent.mouseEnter(cell('B4'), { buttons: 1 })
    fireEvent.mouseUp(window)
    expect(value('B4')).toBe(40)
    const grip = document.querySelector('.sheet__grip')!
    // jsdom's PointerEvent drops clientX.
    const pointer = (target: Element | Window, name: string, clientX: number) => act(() => void target.dispatchEvent(new MouseEvent(name, { clientX, bubbles: true })))
    pointer(grip, 'pointerdown', 100)
    pointer(window, 'pointermove', 140)
    pointer(window, 'pointerup', 140)
    expect(sheet().widths.A).toBe(144)
    fireEvent.doubleClick(grip)
    expect(sheet().widths.A).toBeLessThan(144)
  })
})

describe('clipboard', () => {
  it('copies what’s shown, keeps formulas pasting inside Otty, and cut empties', () => {
    open()
    click('B4')
    const data: Record<string, string> = {}
    fireEvent.copy(input(), clip(data))
    expect(data['text/plain']).toBe('280')
    expect(data['text/html']).toContain('<td>280</td>')
    click('C4')
    fireEvent.paste(input(), clip(data))
    expect(sheet().cells.C4.f).toBe('=SUM(C2:C3)')
    click('A2')
    fireEvent.cut(input(), clip(data))
    expect(sheet().cells.A2).toBeUndefined()
  })

  it('takes tabbed text from elsewhere, and one value fills a selection', () => {
    open()
    click('C1')
    fireEvent.paste(input(), clip({ 'text/plain': '1\t2\n3\t4' }))
    expect([value('C1'), value('D2')]).toEqual([1, 4])
    click('E1')
    click('E3', { shiftKey: true })
    fireEvent.paste(input(), clip({ 'text/plain': '7' }))
    expect([value('E1'), value('E3')]).toEqual([7, 7])
    fireEvent.paste(input(), clip({ 'text/plain': '' }))
    expect(value('E1')).toBe(7)
  })
})

describe('the menu and tabs', () => {
  it('inserts, deletes, sorts, freezes and formats', () => {
    open()
    menu('A2', 'Insert a row above')
    expect(value('A3')).toBe('Hall')
    menu('A2', 'Delete the row')
    menu('A1', 'Insert a column to the left')
    expect(value('B1')).toBe('Item')
    menu('A1', 'Delete the column')
    menu('A1', 'Freeze the first row')
    expect(sheet().frozen).toBe(1)
    menu('A1', 'Unfreeze the first row')
    expect(sheet().frozen).toBeUndefined()
    menu('B2', 'Two decimals')
    expect(cell('B2').textContent).toBe('240.00')
    menu('B2', 'Automatic')
    menu('A2', 'Sort Z to A')
    expect([value('A1'), value('A2'), value('A4')]).toEqual(['Item', 'Total', 'Hall'])
    menu('A2', 'Sort A to Z')
    expect([value('A1'), value('A2')]).toEqual(['Item', 'Hall'])
    fireEvent.contextMenu(cell('A1'))
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('adds, renames and deletes sheets', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Add a sheet' }))
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    expect(onTab).toHaveBeenLastCalledWith(1)
    fireEvent.doubleClick(screen.getAllByRole('tab')[1])
    const name = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' })
    fireEvent.change(name(), { target: { value: 'Budget' } })
    fireEvent.keyDown(name(), { key: 'Enter' })
    fireEvent.blur(screen.queryByRole('textbox', { name: 'Name' }) ?? document.body)
    expect(sheet(1).name).toBe('Budget')
    fireEvent.click(screen.getByRole('button', { name: 'This sheet' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))
    fireEvent.keyDown(name(), { key: 'Escape' })
    fireEvent.blur(screen.queryByRole('textbox', { name: 'Name' }) ?? document.body)
    expect(sheet(1).name).toBe('Budget')
    fireEvent.click(screen.getByRole('button', { name: 'This sheet' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(screen.getAllByRole('tab')).toHaveLength(1)
    fireEvent.click(screen.getByRole('tab'))
  })
})

describe('reading only, and Otty’s changes', () => {
  it('a read-only sheet can be walked but not changed', () => {
    open({ readOnly: true })
    const grid = screen.getByRole('grid')
    expect(input()).toBeNull()
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    fireEvent.keyDown(grid, { key: 'Delete' })
    fireEvent.keyDown(grid, { key: 'z', metaKey: true })
    expect(at()).toBe('A2')
    expect(value('A2')).toBe('Hall')
    expect(screen.queryByRole('button', { name: 'Add a sheet' })).toBeNull()
    fireEvent.scroll(grid)
  })

  it('shows a suggested change with what was there, to keep or leave', () => {
    const changes = [{ id: 'c|Sheet1|1', after: JSON.stringify({ B2: { v: 300 } }) }] as Change[]
    open({ changes })
    expect(cell('B2').textContent).toBe('240300')
    const actions = screen.getByRole('group', { name: 'Changed by Otty' })
    fireEvent.click(within(actions).getByRole('button', { name: 'Keep' }))
    fireEvent.click(within(actions).getByRole('button', { name: 'Leave' }))
    expect(onDecide.mock.calls).toEqual([[['c|Sheet1|1'], true], [['c|Sheet1|1'], false]])
  })

  it('says why a formula failed and which numbers aren’t the user’s', () => {
    const content = { sheets: [{ name: 'S', widths: {}, cells: { A1: { f: '=1/0' }, B1: { v: 5, x: true as const } } }] }
    open({}, content)
    expect(cell('A1').title).toBe('This divides by zero')
    expect(cell('B1').title).toBe('This number isn’t from your data')
    expect(screen.getByText('1 number isn’t from your data').title).toBe('B1')
    expect(flaggedCells(content, [{ id: 'c|S|1', after: JSON.stringify({ C1: {} }) }] as Change[])).toEqual([])
    expect(flagLine(2)).toBe('2 numbers aren’t from your data')
  })
})
