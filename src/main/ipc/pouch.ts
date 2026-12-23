import { BrowserWindow } from 'electron'
import { cleanShelf } from '../../shared/pebbles'
import { checkStep } from '../../core/pebbles'
import { askAbout, takeFresh } from '../../core/pouch'
import { prepareDrag, saveKept, startDrag } from '../pouchFiles'
import { doKept, forgetPouch, pebbles, pouch, pouchNow, putBack, refreshKept, resetChat, searchKept, undoPutBack } from '../core'
import { handle, on } from './check'

// D-77: the Pouch screen. Main looks every Pebble up by its answer and place; a window sends only those.
export function registerPouch(): void {
  handle('pouch:list', () => pouchNow())
  handle('pouch:shelf', (_e, answerId: string, index: number, shelf: unknown) => {
    const name = cleanShelf(shelf)
    if (name === undefined) return pouch()
    pebbles().setShelf(answerId, index, name)
    return pouch()
  })
  handle('pouch:drop', (_e, answerId: string, index: number) => putBack(answerId, index))
  handle('pouch:undo-drop', (_e, answerId: string, index: number) => undoPutBack(answerId, index))
  handle('pouch:check', (_e, answerId: string, index: number, step: number, on: boolean) => {
    checkStep(pebbles(), answerId, index, step, on)
    return pouch()
  })
  handle('pouch:do', (_e, answerId: string, index: number) => doKept(answerId, index))
  handle('pouch:forget', () => forgetPouch())
  handle('pouch:search', (_e, query: string) => searchKept(query))
  handle('pouch:prepare', (e, id: string, index: number, extras: unknown) => prepareDrag(id, index, extras, e.sender))
  on('pouch:drag', (e, id: string, index: number) => startDrag(id, index, e.sender))
  handle('pouch:save', (e, id: string, index: number, extras: unknown) => saveKept(id, index, extras, BrowserWindow.fromWebContents(e.sender)))
  handle('pouch:ask', (_e, answerId: string, index: number) => {
    const row = pebbles().get(answerId, index)
    if (!row) return null
    resetChat()
    return askAbout(row)
  })
  handle('pouch:refresh', (_e, answerId: string, index: number) => refreshKept(answerId, index))
  handle('pouch:take', (_e, answerId: string, index: number, use: boolean) => {
    takeFresh(pebbles(), answerId, index, use)
    return pouch()
  })
}
