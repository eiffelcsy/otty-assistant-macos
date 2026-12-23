import { randomUUID } from 'crypto'
import { basename, isAbsolute } from 'path'
import type { FileAttachment, PendingFile } from '../../shared/types'
import type { Extracted } from './extract'

// D-90 stage 1: the files a window has handed main, by id, with no electron. The open dialog and the reader
// (`files/index.ts`) add to it; a chat turn takes from it.

/** Files read but never sent (the panel was closed, say) are dropped oldest first past this. */
const MAX_KEPT = 20

interface Entry {
  path: string
  name: string
  meta?: FileAttachment
  doc?: Extracted
  image?: { dataUrl: string; width: number; height: number }
}

export const entries = new Map<string, Entry>()

export interface Prepared {
  meta: FileAttachment
  doc?: Extracted
  image?: { dataUrl: string; width: number; height: number }
}


export function remember(path: string): PendingFile {
  const id = randomUUID()
  const name = basename(path)
  entries.set(id, { path, name })
  while (entries.size > MAX_KEPT) entries.delete(entries.keys().next().value!)
  return { id, name }
}

/** Paths from a drop or paste (via the preload's `webUtils.getPathForFile`). */
export function registerFiles(paths: unknown): PendingFile[] {
  if (!Array.isArray(paths)) return []
  return paths.filter((p): p is string => typeof p === 'string' && isAbsolute(p)).map(remember)
}

/** Files main registered, by id, for a drop on the otter (D-37). An id main doesn't know is left out. */
export function pendingFiles(ids: string[]): PendingFile[] {
  return ids.flatMap((id) => {
    const e = entries.get(id)
    return e ? [{ id, name: e.name }] : []
  })
}

export function discardFile(id: string): void {
  entries.delete(id)
}

/** Hands over the files for one message and forgets them: from now on they live in the chat's history. */
export function takeFiles(ids: unknown): Prepared[] {
  if (!Array.isArray(ids)) return []
  const out: Prepared[] = []
  for (const id of ids.slice(0, 5)) {
    const e = typeof id === 'string' ? entries.get(id) : undefined
    if (!e?.meta) continue
    out.push({ meta: e.meta, doc: e.doc, image: e.image })
    entries.delete(id)
  }
  return out
}
