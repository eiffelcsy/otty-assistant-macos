import { BrowserWindow } from 'electron'
import { prepareDrag, saveKept, startDrag } from '../pouchFiles'
import { handle, on } from './check'

// D-121: a kept thing as a file, to drag out or save.
export function registerPouch(): void {
  handle('pouch:prepare', (e, id: string, index: number, extras: unknown) => prepareDrag(id, index, extras, e.sender))
  on('pouch:drag', (e, id: string, index: number) => startDrag(id, index, e.sender))
  handle('pouch:save', (e, id: string, index: number, extras: unknown) => saveKept(id, index, extras, BrowserWindow.fromWebContents(e.sender)))
}
