// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSheet, sheetFromCsv, writeSheet, type SheetContent } from '../../../../shared/docs/sheet'
import { SheetView } from '../SheetView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let body = ''
function Host() {
  const [value, set] = useState(body)
  return <SheetView body={value} onChange={(next) => set((body = next))} onTab={(i) => i} />
}

let root: ReturnType<typeof createRoot>
const open = () => {
  body = writeSheet(sheetFromCsv('Item,Cost\nHall,240\nTea,40\nTotal,=SUM(B2:B3)') as SheetContent)
  const at = document.body.appendChild(document.createElement('div'))
  root = createRoot(at)
  act(() => root.render(<Host />))
}
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

const cell = (ref: string) => document.querySelector<HTMLElement>(`[data-ref="${ref}"]`)!
const box = () => document.querySelector<HTMLTextAreaElement>('textarea.sheet__input')!
const press = (key: string, extra: KeyboardEventInit = {}) => act(() => void box().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra })))
const click = (ref: string) => act(() => void cell(ref).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })))
const type = (text: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box(), text)
    box().dispatchEvent(new Event('input', { bubbles: true }))
  })
const stored = (ref: string) => parseSheet(body).sheets[0].cells[ref]

describe('the sheet grid', () => {
  it('replaces a number by typing over it, and the total follows; ⌘Z puts it back', () => {
    open()
    expect(cell('B4').textContent).toBe('280')
    click('B2')
    type('300')
    press('Enter')
    expect(stored('B2')).toEqual({ v: 300 })
    expect(cell('B4').textContent).toBe('340')
    press('z', { metaKey: true })
    expect(cell('B4').textContent).toBe('280')
  })

  it('takes a clicked cell into a formula being typed, and Esc leaves the sheet as it was', () => {
    open()
    click('C1')
    type('=')
    click('B2')
    expect(box().value).toBe('=B2')
    press('Escape')
    expect(stored('C1')).toBeUndefined()
  })

  it('selects with ⇧arrows, adds up what’s selected and clears it', () => {
    open()
    click('B2')
    press('ArrowDown', { shiftKey: true })
    expect(document.querySelector('.sheet__sum')!.textContent).toContain('Sum 280')
    press('Delete')
    expect(stored('B2')).toBeUndefined()
    expect(stored('B4')!.f).toBe('=SUM(B2:B3)')
  })
})
