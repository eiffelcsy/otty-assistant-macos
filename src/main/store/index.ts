import type { DatabaseSync } from 'node:sqlite'
import { join } from 'path'
import { getStored, setDatabaseFailed } from '../settings'
import { closeDatabase, openDatabase } from './db'
import { importJsonFile } from './importJson'
import { retentionCutoff } from './retention'
import { SqliteChatStore } from './sqliteStore'
import type { ChatStore } from './types'

export type { ChatStore, Thread, WriteFrom } from './types'

let folder: string | null = null
let db: DatabaseSync | null = null
let store: SqliteChatStore | null = null

/** Where `otty.db` lives, from the shell (D-90 stage 2): the Mac's is its userData folder. Set before the first open. */
export function setDataFolder(dir: string): void {
  folder = dir
}

/**
 * Opens `otty.db` and imports any `chats.json` before returning, all synchronously, so the first read already
 * sees every chat. Main calls it at startup, so the panel never waits for it.
 */
function open(): SqliteChatStore {
  if (store) return store
  if (!folder) throw new Error('The data folder was never set')
  const dir = folder
  let saved = true
  try {
    db = openDatabase(join(dir, 'otty.db'))
  } catch (err) {
    // A damaged file, or one from a newer Otty: keep working, with chats kept for this session only.
    console.error('Could not open otty.db; chats will not be saved this session', err)
    db = openDatabase(':memory:')
    saved = false
    setDatabaseFailed()
  }
  store = new SqliteChatStore(db)
  // Importing deletes `chats.json`, so it waits for a database that keeps what it's given.
  if (!saved) return store
  try {
    importJsonFile(store, join(dir, 'chats.json'))
  } catch (err) {
    console.error('Could not import chats.json; will try again next launch', err)
  }
  return store
}

/** The chat store. */
export function chatStore(): ChatStore {
  return open()
}

/** The local database, shared by saved chats and (later) memories and intent feedback. */
export function database(): DatabaseSync {
  open()
  return db!
}

/** Forgets chats older than the "Keep chats" setting. Cheap when there's nothing to forget (an indexed range). */
export async function pruneOldChats(): Promise<number> {
  const cutoff = retentionCutoff(getStored().keepChats)
  return cutoff === null ? 0 : open().prune(cutoff)
}

export function closeStore(): void {
  if (db) closeDatabase(db)
  db = null
  store = null
}
