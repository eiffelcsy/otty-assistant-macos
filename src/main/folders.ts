import { t } from '../shared/i18n'
import { BrowserWindow, dialog } from 'electron'

// D-109: the folder panel.

export async function pickFolder(): Promise<string | null> {
  const win = BrowserWindow.getFocusedWindow()
  const options: Electron.OpenDialogOptions = { title: t('Choose a folder'), buttonLabel: t('Choose'), properties: ['openDirectory', 'createDirectory'] }
  const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options))
  return canceled ? null : (filePaths[0] ?? null)
}
