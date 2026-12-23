import { cleanShelf } from '../../shared/pebbles'
import { checkStep } from '../../core/pebbles'
import { doKept, forgetPouch, pebbles, pouch, putBack, undoPutBack } from '../core'
import { handle } from './check'

// D-77: the Pouch screen. Main looks every Pebble up by its answer and place; a window sends only those.
export function registerPouch(): void {
  handle('pouch:list', () => pouch())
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
}
