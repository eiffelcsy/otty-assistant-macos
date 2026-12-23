import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { basename, dirname } from 'node:path'
import type { FolderView } from '../../shared/types'
import { extract, type Extracted } from '../files/extract'
import { getStored, saveFolders, type PickedFolder } from '../settings'
import { dataFolder } from '../store'
import { fold, grantable } from './guard'

// The folders the user picked (D-109), and what the shell plugs in for them. Only a press by the user adds one.

export interface FolderShell {
  /** The open panel. Null when closed without choosing. Absent off the Mac, where folders come from the settings. */
  pick?: () => Promise<string | null>
  /** Reads a document's text away from the main thread. */
  read: (path: string, name: string, kind: Parameters<typeof extract>[1]) => Promise<Extracted>
  /** A document's HTML as a PDF. Absent off the Mac. */
  pdf?: (html: string) => Promise<Uint8Array>
}

let shell: FolderShell = { read: (path, name, kind) => extract(path, kind, name) }
export function plugFolders(plugged: FolderShell): void {
  shell = plugged
}
export const folderShell = (): FolderShell => shell

export const folders = (): PickedFolder[] => getStored().folders ?? []

/** Offered to the model when there is a folder, or a way to ask for one. */
export const foldersOffered = (): boolean => Boolean(shell.pick) || folders().length > 0

/** The folder the model named. */
export const folderNamed = (name: string): PickedFolder | undefined => folders().find((f) => fold(f.name) === fold(name.trim()))

function view(f: PickedFolder): FolderView {
  const parent = dirname(f.path)
  const home = homedir()
  const where = parent === home ? '~' : parent.startsWith(`${home}/`) ? `~${parent.slice(home.length)}` : parent
  return { id: f.id, name: f.name, where, change: f.change }
}

export const folderViews = (): FolderView[] => folders().map(view)

/** Adds a folder the user picked, "Look only". Throws `Refused` in words for one Otty may not have. */
export async function addFolder(path: string): Promise<FolderView> {
  const real = await grantable(path, homedir(), [dataFolder()])
  const have = folders()
  const again = have.find((f) => fold(f.path) === fold(real))
  if (again) return view(again)
  const base = basename(real)
  // The model tells folders apart by name, so two can't share one.
  let name = base
  for (let n = 2; have.some((f) => fold(f.name) === fold(name)); n++) name = `${base} ${n}`
  const added = { id: randomUUID(), path: real, name, change: false }
  saveFolders([...have, added])
  return view(added)
}

export function setFolderChange(id: string, change: boolean): void {
  saveFolders(folders().map((f) => (f.id === id ? { ...f, change } : f)))
}

export function removeFolder(id: string): void {
  saveFolders(folders().filter((f) => f.id !== id))
}
