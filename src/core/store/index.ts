import type { Db } from './sqlite'
import { join } from 'path'
import { databaseKey, getStored, setDatabaseFailed, setDataLocked } from '../settings'
import { closeDatabase, openDatabase } from './db'
import { applyRestore, canOpen, dropReplaced, encryptDatabase, fileKind, sweep } from './files'
import { importJsonFile } from './importJson'
import { retentionCutoff } from './retention'
import { SqliteChatStore } from './sqliteStore'
import type { ChatStore } from './types'

export type { ChatStore, Thread, WriteFrom } from './types'

let folder: string | null = null
let db: Db | null = null
let store: SqliteChatStore | null = null

/** Where `otty.db` lives, from the shell (D-90 stage 2): the Mac's is its userData folder. Set before the first open. */
export function setDataFolder(dir: string): void {
  folder = dir
}

export function dataFolder(): string {
  if (!folder) throw new Error('The data folder was never set')
  return folder
}

/**
 * Opens `otty.db` the D-101 way: a new one is encrypted, a plain one is moved over, and one the key doesn't open is
 * left exactly as it is.
 */
function openSafely(file: string): Db {
  sweep(dataFolder())
  const found = fileKind(file)
  // A new key is only made where nothing is locked yet.
  const got = databaseKey(found !== 'other')
  let key = 'key' in got ? got.key : null
  applyRestore(file)
  const kind = fileKind(file)
  if (kind === 'plain' && key) {
    try {
      encryptDatabase(file, key)
    } catch (err) {
      console.error('Could not encrypt otty.db; will try again next launch', err)
    }
    if (fileKind(file) === 'plain') key = null
  }
  if (kind === 'plain' && !key) return opened(file, null)
  if (kind === 'other' && !(key && canOpen(file, key))) throw new Locked()
  return opened(file, key)
}

class Locked extends Error {
  constructor() {
    super('The key doesn’t open otty.db')
  }
}

function opened(file: string, key: string | null): Db {
  const opened = openDatabase(file, key)
  setDataLocked(Boolean(key))
  try {
    dropReplaced(file, { key, now: Date.now() })
  } catch (err) {
    console.error('Could not tidy what a restore replaced', err)
  }
  return opened
}

/**
 * Opens `otty.db` and imports any `chats.json` before returning, all synchronously, so the first read already
 * sees every chat. Main calls it at startup, so the panel never waits for it.
 */
function open(): SqliteChatStore {
  if (store) return store
  const dir = dataFolder()
  let saved = true
  try {
    db = openSafely(join(dir, 'otty.db'))
  } catch (err) {
    // Locked, damaged, or from a newer Otty: keep working, with chats kept for this session only.
    console.error('Could not open otty.db; chats will not be saved this session', err)
    db = openDatabase(':memory:')
    saved = false
    setDataLocked(false)
    setDatabaseFailed(err instanceof Locked ? 'locked' : true)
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

/** "Forget all chats" and "Forget everything": what a restore kept aside goes too. */
export function forgetReplaced(): void {
  try {
    dropReplaced(join(dataFolder(), 'otty.db'))
  } catch (err) {
    console.error('Could not delete what a restore replaced', err)
  }
}

/** The chat store. */
export function chatStore(): ChatStore {
  return open()
}

/** The local database, shared by saved chats and (later) memories and intent feedback. */
export function database(): Db {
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
