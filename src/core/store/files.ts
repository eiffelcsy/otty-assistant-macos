import { closeSync, existsSync, fstatSync, fsyncSync, openSync, readdirSync, readSync, renameSync, rmSync, statSync, utimesSync, writeSync, copyFileSync, chmodSync } from 'fs'
import { basename, dirname, join } from 'path'
import { openFile, type Db } from './sqlite'

// What happens to `otty.db` as a file (D-101): the move to an encrypted one, a restore's swap, and what's left over.
// Every step leaves either the old file or the new one whole.

const PLAIN_HEADER = 'SQLite format 3\0'
const DAY = 86_400_000
/** How long a database a restore replaced is kept. */
const KEPT_FOR = 7 * DAY

export function fileKind(file: string): 'none' | 'plain' | 'other' {
  if (!existsSync(file) || !statSync(file).size) return 'none'
  const head = Buffer.alloc(PLAIN_HEADER.length)
  const fd = openSync(file, 'r')
  try {
    readSync(fd, head, 0, head.length, 0)
  } finally {
    closeSync(fd)
  }
  return head.toString('latin1') === PLAIN_HEADER ? 'plain' : 'other'
}

/** Whether `file` opens with this key. A plain one always does. */
export function canOpen(file: string, key: string | null): boolean {
  let db: Db | undefined
  try {
    db = openFile(file, fileKind(file) === 'plain' ? null : key)
    db.prepare('pragma user_version').get()
    return true
  } catch {
    return false
  } finally {
    db?.close()
  }
}

/** Zeros over an open file's bytes. Best effort: on an SSD the old blocks may outlive it, and FileVault covers that. */
function zero(fd: number): void {
  const size = fstatSync(fd).size
  const block = Buffer.alloc(Math.min(size, 1 << 20))
  for (let at = 0; at < size; at += block.length) writeSync(fd, block, 0, Math.min(block.length, size - at), at)
  fsyncSync(fd)
}

/** Overwrites, then deletes. Never throws: what it's cleaning up is already replaced. */
export function shred(file: string): void {
  try {
    if (!existsSync(file)) return
    const fd = openSync(file, 'r+')
    try {
      zero(fd)
    } finally {
      closeSync(fd)
    }
    rmSync(file, { force: true })
  } catch (err) {
    console.error('Could not delete a temporary file', err)
  }
}

/** A database file and the files SQLite keeps beside it. */
export function shredDatabase(file: string): void {
  for (const suffix of ['', '-wal', '-shm', '-journal']) shred(file + suffix)
}

function sync(file: string): void {
  const fd = openSync(file, 'r+')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

const integrity = (db: Db): boolean => (db.prepare('pragma integrity_check').get() as { integrity_check: string }).integrity_check === 'ok'

/** Every table's row count and the schema version, to tell two copies hold the same. */
function contents(db: Db): string {
  const tables = db.prepare("select name from sqlite_master where type = 'table' order by name").all() as { name: string }[]
  const counts = tables.map(({ name }) => [name, (db.prepare(`select count(*) as n from "${name}"`).get() as { n: number }).n])
  return JSON.stringify([(db.prepare('pragma user_version').get() as { user_version: number }).user_version, counts])
}

/** Folds the write-ahead log into the file and turns it off, so the file alone is the whole database. */
export function wholeFile(db: Db): void {
  const { journal_mode } = db.prepare('pragma journal_mode = delete').get() as { journal_mode: string }
  if (journal_mode !== 'delete') throw new Error('Could not fold the write-ahead log in')
}

/** Re-encrypts an open database in place with `key`; `''` decrypts it. It has to be a `wholeFile` first. */
export function rekey(db: Db, key: string): void {
  db.exec(`pragma rekey = '${key}'`)
}

/**
 * A plain `otty.db` becomes an encrypted one: a copy is encrypted, read back, compared and only then renamed over the
 * original. Throws with the original untouched and no copy left behind.
 */
export function encryptDatabase(file: string, key: string): void {
  const moving = `${file}.moving`
  try {
    const plain = openFile(file, null)
    let before: string
    try {
      const { busy } = plain.prepare('pragma wal_checkpoint(truncate)').get() as { busy: number }
      if (busy) throw new Error('otty.db is in use')
      if (!integrity(plain)) throw new Error('otty.db failed its integrity check')
      before = contents(plain)
    } finally {
      plain.close()
    }
    shredDatabase(moving)
    copyFileSync(file, moving)
    chmodSync(moving, 0o600)
    const copy = openFile(moving, null)
    try {
      wholeFile(copy)
      rekey(copy, key)
    } finally {
      copy.close()
    }
    if (fileKind(moving) !== 'other') throw new Error('The copy isn’t encrypted')
    const locked = openFile(moving, key)
    try {
      if (!integrity(locked) || contents(locked) !== before) throw new Error('The encrypted copy doesn’t match')
    } finally {
      locked.close()
    }
    sync(moving)
    // Held open across the rename, so the plain bytes can still be overwritten once the name is the copy's.
    const old = openSync(file, 'r+')
    try {
      // Empty since the checkpoint, and they must not sit beside the new file.
      rmSync(`${file}-wal`, { force: true })
      rmSync(`${file}-shm`, { force: true })
      renameSync(moving, file)
      try {
        zero(old)
      } catch (err) {
        console.error('Could not overwrite the old database', err)
      }
    } finally {
      closeSync(old)
    }
  } catch (err) {
    shredDatabase(moving)
    throw err
  }
}

/** Where a finished restore waits for the next launch. */
export const restoring = (file: string): string => `${file}.restoring`

/**
 * Swaps in a restore that's waiting, before anything opens the database. The one it replaces is kept beside it. Run
 * again after a crash part way, it finishes.
 */
export function applyRestore(file: string): void {
  if (!existsSync(restoring(file))) return
  const aside = `${file}.before-restore`
  if (existsSync(file)) {
    // An earlier restore's: kept under its own name, never written over.
    if (existsSync(aside)) {
      const older = `${aside}-${Date.now()}`
      if (existsSync(`${aside}-wal`)) renameSync(`${aside}-wal`, `${older}-wal`)
      renameSync(aside, older)
    }
    renameSync(file, aside)
    utimesSync(aside, new Date(), new Date())
  }
  if (existsSync(`${file}-wal`)) renameSync(`${file}-wal`, `${aside}-wal`)
  rmSync(`${file}-shm`, { force: true })
  renameSync(restoring(file), file)
}

const replaced = (file: string): string[] =>
  readdirSync(dirname(file))
    .filter((f) => f.startsWith(`${basename(file)}.before-restore`) && !/-(wal|shm|journal)$/.test(f))
    .map((f) => join(dirname(file), f))

/**
 * Deletes what restores replaced: all of it (the user is forgetting), or what's over a week old and opens with this key.
 * One that doesn't open may be the only copy of chats the Keychain kept shut, so age never deletes it.
 */
export function dropReplaced(file: string, old?: { key: string | null; now: number }): void {
  for (const f of replaced(file)) {
    if (old && (old.now - statSync(f).mtimeMs < KEPT_FOR || !canOpen(f, old.key))) continue
    shredDatabase(f)
  }
}

/** Temporary files a crash left behind. Some may be plain text. */
export function sweep(dir: string): void {
  if (!existsSync(dir)) return
  const database = existsSync(join(dir, 'otty.db'))
  for (const f of readdirSync(dir)) {
    const leftover = /^backup-.*\.tmp/.test(f) || f.startsWith('otty.db.restoring.tmp') || (database && f.startsWith('otty.db.moving'))
    if (leftover) shred(join(dir, f))
  }
}
