import { app, BrowserWindow, dialog, shell, type IpcMainInvokeEvent } from 'electron'
import { randomUUID } from 'crypto'
import { basename, dirname, join } from 'path'
import type { DataSaved, RestoreLook } from '../../shared/types'
import { t } from '../../shared/i18n'
import { localDay } from '../../shared/morning'
import { BackupError, lookAtBackup, makeBackup, restoreBackup } from '../../core/backup'
import { exportAll } from '../../core/exportAll'
import { handle } from './check'

// D-101: the Mac's panels for backup, restore and export. Windows get ids; the paths stay here.

const paths = new Map<string, string>()

/** Over the window that asked, so it can't open behind the floating panel. */
function savePanel(e: IpcMainInvokeEvent, options: Electron.SaveDialogOptions) {
  const win = BrowserWindow.fromWebContents(e.sender)
  return win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options)
}
function openPanel(e: IpcMainInvokeEvent, options: Electron.OpenDialogOptions) {
  const win = BrowserWindow.fromWebContents(e.sender)
  return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options)
}
function keep(path: string): string {
  const id = randomUUID()
  paths.set(id, path)
  return id
}

/** Friendly words for the window. Never the passphrase, and never the path, in the log. */
function words(err: unknown, what: string, otherwise: string): { error: string } {
  if (err instanceof BackupError) return { error: err.message }
  console.error(`Could not ${what}`, (err as NodeJS.ErrnoException)?.code ?? (err as Error)?.message?.split("'")[0])
  return { error: otherwise }
}

const saved = (path: string): DataSaved => ({ id: keep(path), folder: basename(dirname(path)) })

export function registerBackup(): void {
  handle('data:backup', async (e, passphrase: string): Promise<DataSaved> => {
    try {
      const { canceled, filePath } = await savePanel(e, {
        title: t('Back up your data'),
        defaultPath: join(app.getPath('documents'), `Otty backup ${localDay(Date.now())}.ottybackup`),
        filters: [{ name: t('Otty backup'), extensions: ['ottybackup'] }]
      })
      if (canceled || !filePath) return null
      await makeBackup(filePath, passphrase, app.getVersion())
      return saved(filePath)
    } catch (err) {
      return words(err, 'back up', t('Otty couldn’t save the backup. Check there’s room, then try again.'))
    }
  })
  handle('data:restore-pick', async (e) => {
    const { canceled, filePaths } = await openPanel(e, { properties: ['openFile'], filters: [{ name: t('Otty backup'), extensions: ['ottybackup'] }] })
    return canceled || !filePaths[0] ? null : { id: keep(filePaths[0]), name: basename(filePaths[0]) }
  })
  handle('data:restore-look', async (_e, id: string, passphrase: string): Promise<RestoreLook> => {
    try {
      return await lookAtBackup(paths.get(id)!, passphrase)
    } catch (err) {
      return words(err, 'look in a backup', t('That file isn’t an Otty backup, or it’s damaged.'))
    }
  })
  handle('data:restore', async (_e, id: string, passphrase: string) => {
    try {
      await restoreBackup(paths.get(id)!, passphrase)
    } catch (err) {
      return words(err, 'restore a backup', t('Otty couldn’t restore that. Nothing was changed.'))
    }
    app.relaunch()
    app.quit()
    return null
  })
  handle('data:export', async (e): Promise<DataSaved> => {
    try {
      const { canceled, filePaths } = await openPanel(e, {
        title: t('Choose where to export'),
        defaultPath: app.getPath('documents'),
        properties: ['openDirectory', 'createDirectory']
      })
      if (canceled || !filePaths[0]) return null
      return saved(await exportAll(filePaths[0]))
    } catch (err) {
      return words(err, 'export', t('Otty couldn’t export your data. Check there’s room, then try again.'))
    }
  })
  handle('data:reveal', (_e, id: string) => {
    const path = paths.get(id)
    if (path) shell.showItemInFolder(path)
  })
}
