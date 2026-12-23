import { BrowserWindow, dialog } from 'electron'
import { plugFolders } from '../core/folders'
import { readInWorker } from './files'
import { pdfOf } from './draw'

// D-109: what picking and reading folders need from the Mac.

async function pick(): Promise<string | null> {
  const win = BrowserWindow.getFocusedWindow()
  const options: Electron.OpenDialogOptions = { title: 'Choose a folder', buttonLabel: 'Choose', properties: ['openDirectory', 'createDirectory'] }
  const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options))
  return canceled ? null : (filePaths[0] ?? null)
}

export function plugFolderShell(): void {
  plugFolders({
    pick,
    pdf: pdfOf,
    read: async (path, name, kind) => {
      const reply = await readInWorker(path, name, kind)
      if (!reply.ok) throw new Error(reply.message ?? 'It may be damaged.')
      return reply.result
    }
  })
}
