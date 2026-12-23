import { BrowserWindow, shell } from 'electron'
import type { DocExportKind, DocExtras } from '../../shared/types'
import { brain } from '../brain'
import { exportDoc } from '../docExport'
import { handle } from './check'

// Saving a document out of Otty (D-118): the save panel is the shell's.
export function registerDocs(): void {
  let lastSaved: string | null = null

  handle('docs:export', async (e, id: string, how: DocExportKind, extras?: DocExtras) => {
    const view = await brain.docsView(id)
    return view ? exportDoc(view, how, extras ?? {}, BrowserWindow.fromWebContents(e.sender), (path) => (lastSaved = path)) : 'failed'
  })
  handle('docs:reveal', () => {
    if (lastSaved) shell.showItemInFolder(lastSaved)
  })
}
