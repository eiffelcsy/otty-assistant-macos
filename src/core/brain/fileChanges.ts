import { MemoryFileChanges, SqliteFileChanges, type FileChanges } from '../folders/changes'
import { getStored } from '../settings'
import { database } from '../store'

// D-109: what Otty changed in the user's folders, kept like the ledger: in `otty.db`, or in memory with chats off.

let saved: SqliteFileChanges | null = null
const unsaved = new MemoryFileChanges()

export function fileChanges(): FileChanges {
  if (!getStored().rememberChats) return unsaved
  try {
    return (saved ??= new SqliteFileChanges(database()))
  } catch (err) {
    console.error('Could not open what Otty changed in folders', err)
    return unsaved
  }
}
