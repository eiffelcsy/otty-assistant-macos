import { database } from '../store'
import { DocStore, MemoryDocs, SqliteDocs } from './store'

// The one document store, and who hears when a document changes (the shell plugs that in).

let heard: (id: string) => void = () => {}
let saved: DocStore | null = null
let unsaved: DocStore | null = null

export function setDocsListener(listener: (id: string) => void): void {
  heard = listener
}

/** Always `otty.db` once it opens, whatever "Remember my chats" says; memory only if it fails. */
export function docStore(): DocStore {
  try {
    return (saved ??= new DocStore(new SqliteDocs(database()), (id) => heard(id)))
  } catch (err) {
    console.error('Could not open documents', err)
    return (unsaved ??= new DocStore(new MemoryDocs(), (id) => heard(id)))
  }
}
