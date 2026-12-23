import { addFolder, folderShell, folderViews, removeFolder, setFolderChange } from '../../core/folders'
import { Refused } from '../../core/folders/guard'
import type { FolderPicked } from '../../shared/types'
import { handle } from './check'

// D-109: Settings › Connections' folders, and the chat's folder cards. A window only ever names a folder by id.
export function registerFolders(): void {
  handle('folders:list', () => folderViews())
  handle('folders:pick', async (): Promise<FolderPicked> => {
    const path = await folderShell().pick?.()
    if (!path) return {}
    try {
      return { folder: await addFolder(path) }
    } catch (err) {
      if (!(err instanceof Refused)) console.error('Could not add a folder', err)
      return { message: err instanceof Refused ? err.message : undefined }
    }
  })
  handle('folders:change', (_e, id: string, change: boolean) => (setFolderChange(id, change), folderViews()))
  handle('folders:remove', (_e, id: string) => (removeFolder(id), folderViews()))
}
