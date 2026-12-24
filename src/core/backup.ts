import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scrypt } from 'crypto'
import { chmodSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { inflateRawSync } from 'zlib'
import { t } from '../shared/i18n'
import { zip } from './files/zipWrite'
import { backupSettings, databaseKey, isDatabaseFailed, restoreKey, restoreSettings, settingsStored } from './settings'
import { dataFolder, database } from './store'
import { openDatabase, SCHEMA_VERSION } from './store/db'
import { fileKind, rekey, restoring, shredDatabase, wholeFile } from './store/files'
import { openFile, type Db } from './store/sqlite'

// Backup and restore (D-101): one file, a zip of the database, the settings without their secrets and a manifest, all
// encrypted with a passphrase the user types. Nothing recovers it. No electron here: the shell picks the paths.

const MAGIC = Buffer.from('OTTYBK1\n')
const SALT = 16
const IV = 12
const TAG = 16
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }
/** A backup holds text only, so anything past this isn't one. */
const MAX_BYTES = 2 * 1024 ** 3

export const PASSPHRASE_MIN = 8

/** Said to the user as it is. */
export class BackupError extends Error {
  override name = 'BackupError'
}
const damaged = () => new BackupError(t('That file isn’t an Otty backup, or it’s damaged.'))

const derive = (passphrase: string, salt: Buffer): Promise<Buffer> =>
  new Promise((done, fail) => scrypt(passphrase.normalize('NFC'), salt, 32, SCRYPT, (err, key) => (err ? fail(err) : done(key))))

export async function seal(plain: Uint8Array, passphrase: string): Promise<Buffer> {
  const salt = randomBytes(SALT)
  const iv = randomBytes(IV)
  const cipher = createCipheriv('aes-256-gcm', await derive(passphrase, salt), iv)
  cipher.setAAD(MAGIC)
  return Buffer.concat([MAGIC, salt, iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()])
}

export async function unseal(sealed: Buffer, passphrase: string): Promise<Buffer> {
  const start = MAGIC.length + SALT + IV
  if (sealed.length < start + TAG || !sealed.subarray(0, MAGIC.length).equals(MAGIC)) throw damaged()
  const key = await derive(passphrase, sealed.subarray(MAGIC.length, MAGIC.length + SALT))
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(MAGIC.length + SALT, start))
  decipher.setAAD(MAGIC)
  decipher.setAuthTag(sealed.subarray(-TAG))
  try {
    return Buffer.concat([decipher.update(sealed.subarray(start, -TAG)), decipher.final()])
  } catch {
    throw new BackupError(t('That passphrase doesn’t open it.'))
  }
}

/** Reads a zip that `zip` wrote. Sizes come from the file, so each is capped. */
function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>()
  for (let at = 0; at + 30 <= buf.length && buf.readUInt32LE(at) === 0x04034b50; ) {
    const packed = buf.readUInt32LE(at + 18)
    const size = buf.readUInt32LE(at + 22)
    const name = buf.readUInt16LE(at + 26)
    const data = at + 30 + name + buf.readUInt16LE(at + 28)
    if (size > MAX_BYTES || data + packed > buf.length) throw damaged()
    out.set(buf.toString('utf8', at + 30, at + 30 + name), inflateRawSync(buf.subarray(data, data + packed), { maxOutputLength: Math.max(size, 1) }))
    at = data + packed
  }
  return out
}

/** A new 0600 file of Otty's own for plain text on its way in or out. Always shredded by the caller. */
const temporary = () => join(dataFolder(), `backup-${randomUUID()}.tmp`)

/** The whole database, decrypted, as bytes. */
function plainCopy(db: Db): Buffer {
  const tmp = temporary()
  try {
    writeFileSync(tmp, '', { mode: 0o600 })
    db.exec(`vacuum into '${tmp.replace(/'/g, "''")}'`)
    // The copy is locked like the original, when the original is.
    if (fileKind(tmp) === 'other') {
      const key = databaseKey(false)
      if (!('key' in key)) throw new Error('No key for the copy')
      const copy = openFile(tmp, key.key)
      try {
        wholeFile(copy)
        rekey(copy, '')
      } finally {
        copy.close()
      }
    }
    if (fileKind(tmp) !== 'plain') throw new Error('The copy isn’t readable')
    return readFileSync(tmp)
  } finally {
    shredDatabase(tmp)
  }
}

/** Writes a backup to `dest`. An older file there is only replaced by a whole new one. */
export async function makeBackup(dest: string, passphrase: string, version: string, now = Date.now()): Promise<void> {
  if (passphrase.length < PASSPHRASE_MIN) throw new BackupError(t('At least 8 characters. Nobody can recover it.'))
  const db = database()
  // A session with the database shut has next to nothing in it: a backup of that would pose as a real one.
  if (isDatabaseFailed()) throw new BackupError(t('Otty couldn’t open its saved data, so there’s nothing to back up.'))
  const json = (x: unknown) => Buffer.from(JSON.stringify(x))
  const sealed = await seal(
    zip([
      { name: 'manifest.json', data: json({ app: 'otty', format: 1, schema: SCHEMA_VERSION, version, made: now }) },
      { name: 'otty.db', data: plainCopy(db) },
      { name: 'settings.json', data: json(backupSettings()) }
    ]),
    passphrase
  )
  const part = `${dest}.part`
  try {
    writeFileSync(part, sealed, { flush: true, mode: 0o600 })
    renameSync(part, dest)
  } finally {
    rmSync(part, { force: true })
  }
}

export interface BackupContents {
  made: number
  chats: number
  notes: number
}

/** Unlocks a backup, checks everything in it, and hands its database to `then` as a temporary plain file. */
async function opened<T>(path: string, passphrase: string, then: (db: string, found: BackupContents, settings: unknown) => T | Promise<T>): Promise<T> {
  if (statSync(path).size > MAX_BYTES) throw damaged()
  const plain = await unseal(readFileSync(path), passphrase)
  const tmp = temporary()
  try {
    let settings: unknown
    let made: number
    try {
      const files = unzip(plain)
      const manifest = JSON.parse(files.get('manifest.json')!.toString('utf8')) as Record<string, unknown>
      if (manifest.app !== 'otty' || manifest.format !== 1 || typeof manifest.schema !== 'number' || typeof manifest.made !== 'number') throw damaged()
      if (manifest.schema > SCHEMA_VERSION) throw newer()
      made = manifest.made
      settings = JSON.parse(files.get('settings.json')!.toString('utf8'))
      writeFileSync(tmp, files.get('otty.db')!, { mode: 0o600 })
      chmodSync(tmp, 0o600)
      if (fileKind(tmp) !== 'plain') throw damaged()
      return await then(tmp, { made, ...counted(tmp) }, settings)
    } catch (err) {
      if (err instanceof BackupError) throw err
      console.error('Could not read a backup', err)
      throw damaged()
    }
  } finally {
    shredDatabase(tmp)
  }
}

const newer = () => new BackupError(t('This backup is from a newer Otty.'))

function counted(file: string): { chats: number; notes: number } {
  const db = openFile(file, null)
  try {
    const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n
    if ((db.prepare('pragma user_version').get() as { user_version: number }).user_version > SCHEMA_VERSION) throw newer()
    if ((db.prepare('pragma integrity_check').get() as { integrity_check: string }).integrity_check !== 'ok') throw damaged()
    return { chats: n('select count(*) as n from chats'), notes: n('select count(*) as n from memories') }
  } finally {
    db.close()
  }
}

export const lookAtBackup = (path: string, passphrase: string): Promise<BackupContents> => opened(path, passphrase, (_db, found) => found)

/**
 * Gets a restore ready: migrated, locked with this Mac's key and waiting beside `otty.db`, with the settings merged.
 * The swap happens at the next launch, before anything opens the database, so the caller restarts Otty now.
 */
export function restoreBackup(path: string, passphrase: string): Promise<void> {
  return opened(path, passphrase, async (tmp, _found, settings) => {
    const file = join(dataFolder(), 'otty.db')
    const staged = `${restoring(file)}.tmp`
    try {
      const { key, commit } = restoreKey()
      shredDatabase(staged)
      const db = openDatabase(tmp)
      try {
        wholeFile(db)
        if (key) rekey(db, key)
      } finally {
        db.close()
      }
      if (key) {
        const check = openFile(tmp, key)
        try {
          if ((check.prepare('pragma integrity_check').get() as { integrity_check: string }).integrity_check !== 'ok') throw damaged()
        } finally {
          check.close()
        }
      }
      renameSync(tmp, staged)
      commit()
      // A new key must be on disk before anything locked with it is swapped in.
      await settingsStored()
      restoreSettings(settings)
      // Named last: only a finished restore is ever swapped in.
      renameSync(staged, restoring(file))
    } finally {
      shredDatabase(staged)
    }
  })
}
