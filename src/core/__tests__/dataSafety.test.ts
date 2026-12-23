// D-101: the database is locked and the data goes with you. Every way the move or a restore can fail must leave the
// user's chats where they were.
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { backupSettings, getPublic, getStored, restoreSettings, setDatabaseFailed, setSettingsBackend, type SettingsBackend } from '../settings'
import { chatStore, closeStore, database, forgetReplaced, setDataFolder } from '../store'
import { SCHEMA_VERSION } from '../store/db'
import { encryptDatabase, fileKind } from '../store/files'
import { openFile } from '../store/sqlite'
import { BackupError, lookAtBackup, makeBackup, restoreBackup, seal, unseal } from '../backup'
import { DocStore, SqliteDocs } from '../docs/store'
import { exportAll, fileName } from '../exportAll'
import { eventStore } from '../calendar/hub'
import { zip } from '../files/zipWrite'
import type { Thread } from '../store'
import type * as storeFiles from '../store/files'

vi.mock('../store/files', { spy: true })

const WORD = 'aubergine-secret-word'
const KEY = 'ab'.repeat(32)

const folder = () => mkdtempSync(join(tmpdir(), 'otty-data-'))

interface Fake extends SettingsBackend {
  text: string | null
  keys: boolean
  refuses: boolean
}

/** A Keychain that only opens what it locked itself. */
function mac(name = 'a'): Fake {
  const b: Fake = {
    text: null,
    keys: true,
    refuses: false,
    read: () => b.text,
    write: (t) => void (b.text = t),
    setAside: () => {},
    keychain: {
      available: () => b.keys,
      lock: (plain) => Buffer.from(`${name}:${plain}`).toString('base64'),
      unlock: (locked) => {
        const s = Buffer.from(locked, 'base64').toString()
        if (b.refuses || !s.startsWith(`${name}:`)) throw new Error('refused')
        return s.slice(name.length + 1)
      }
    },
    systemLanguages: () => ['en-SG'],
    packaged: () => true,
    loginItem: null
  }
  return b
}

const thread = (id: string, text = `About ${WORD}`): Thread => ({
  id,
  title: `Chat ${id}`,
  createdAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
  messages: [{ id: `${id}-m`, role: 'user', text, captures: [], app: null }],
  history: [{ role: 'user', content: text }]
})

/** Starts Otty on a folder and a Mac, as a launch does. */
function launch(dir: string, on: SettingsBackend) {
  closeStore()
  setSettingsBackend(on)
  setDataFolder(dir)
  setDatabaseFailed(false)
  return chatStore()
}
const ids = async () => (await chatStore().list()).map((c) => c.id).sort()
/** Every byte of every file in the folder. */
const onDisk = (dir: string) => Buffer.concat(readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).map((f) => readFileSync(join(dir, f))))

/** An `otty.db` as an older Otty left it: plain, with a chat. */
async function plainOtty(dir: string): Promise<void> {
  const off = mac()
  off.keys = false
  await launch(dir, off).write(thread('c1'))
  closeStore()
  expect(fileKind(join(dir, 'otty.db'))).toBe('plain')
}

afterEach(() => {
  closeStore()
  vi.restoreAllMocks()
})

describe('opening', () => {
  it('creates a new database encrypted, with the key locked in settings and never public', async () => {
    const dir = folder()
    const m = mac()
    await launch(dir, m).write(thread('c1'))
    expect(fileKind(join(dir, 'otty.db'))).toBe('other')
    expect(onDisk(dir).includes(WORD)).toBe(false)
    expect(getPublic().dataLocked).toBe(true)
    expect(getStored().dbKey).toBeTruthy()
    expect(JSON.stringify(getPublic())).not.toContain('dbKey')
    launch(dir, m)
    expect(await ids()).toEqual(['c1'])
  })

  it('keeps plain text without a Keychain, and says so', async () => {
    const dir = folder()
    await plainOtty(dir)
    expect(getPublic()).toMatchObject({ dataLocked: false })
    expect(onDisk(dir).includes(WORD)).toBe(true)
  })

  it('moves a plain database over, leaving none of its words behind', async () => {
    const dir = folder()
    await plainOtty(dir)
    launch(dir, mac())
    expect(await ids()).toEqual(['c1'])
    expect(await chatStore().search('aubergine')).toHaveLength(1)
    expect(fileKind(join(dir, 'otty.db'))).toBe('other')
    closeStore()
    expect(onDisk(dir).includes('aubergine')).toBe(false)
    expect(readdirSync(dir).filter((f) => f.includes('moving'))).toEqual([])
  })

  it('writes made after the move survive a restart', async () => {
    const dir = folder()
    await plainOtty(dir)
    const m = mac()
    await launch(dir, m).write(thread('c2'))
    launch(dir, m)
    expect(await ids()).toEqual(['c1', 'c2'])
  })

  it('never encrypts when the new key doesn’t read back from disk', async () => {
    const dir = folder()
    await plainOtty(dir)
    const m = mac()
    m.write = () => {}
    launch(dir, m)
    expect(await ids()).toEqual(['c1'])
    expect(fileKind(join(dir, 'otty.db'))).toBe('plain')
  })

  it('keeps using the plain file when the move fails, and tries again next launch', async () => {
    const dir = folder()
    await plainOtty(dir)
    const files = await vi.importActual<typeof storeFiles>('../store/files')
    vi.mocked(encryptDatabase).mockImplementationOnce(() => {
      throw new Error('disk full')
    })
    const m = mac()
    await launch(dir, m).write(thread('c2'))
    expect(fileKind(join(dir, 'otty.db'))).toBe('plain')
    expect(getPublic().dataLocked).toBe(false)
    vi.mocked(encryptDatabase).mockImplementation(files.encryptDatabase)
    launch(dir, m)
    expect(await ids()).toEqual(['c1', 'c2'])
    expect(fileKind(join(dir, 'otty.db'))).toBe('other')
  })

  it('leaves the original whole, and no copy, when the move itself throws part way', async () => {
    const dir = folder()
    await plainOtty(dir)
    const before = readFileSync(join(dir, 'otty.db'))
    // Not a key SQLite can take as written, so the rekey of the copy fails.
    expect(() => encryptDatabase(join(dir, 'otty.db'), "x'")).toThrow()
    expect(readFileSync(join(dir, 'otty.db'))).toEqual(before)
    expect(readdirSync(dir).filter((f) => f.includes('moving'))).toEqual([])
  })

  it('refuses to move a damaged database', async () => {
    const dir = folder()
    const file = join(dir, 'otty.db')
    writeFileSync(file, `SQLite format 3\0${'junk'.repeat(2000)}`)
    const before = readFileSync(file)
    expect(() => encryptDatabase(file, KEY)).toThrow()
    expect(readFileSync(file)).toEqual(before)
  })

  it('deletes a half-made copy a crash left, and keeps the original', async () => {
    const dir = folder()
    await plainOtty(dir)
    writeFileSync(join(dir, 'otty.db.moving'), `half ${WORD}`)
    writeFileSync(join(dir, 'backup-1.tmp'), `left ${WORD}`)
    launch(dir, mac())
    expect(await ids()).toEqual(['c1'])
    expect(readdirSync(dir).filter((f) => f.includes('moving') || f.startsWith('backup-'))).toEqual([])
  })

  it.each([
    ['refuses the key', (m: Fake) => void (m.refuses = true)],
    ['is unavailable', (m: Fake) => void (m.keys = false)],
    ['lost the key', (m: Fake) => void (m.text = '{}')]
  ])('never touches an encrypted file when the Keychain %s', async (_n, broken) => {
    const dir = folder()
    const m = mac()
    await launch(dir, m).write(thread('c1'))
    closeStore()
    const good = m.text
    const before = readFileSync(join(dir, 'otty.db'))
    broken(m)
    await launch(dir, m).write(thread('c2'))
    expect(getPublic().databaseFailed).toBe('locked')
    expect(await ids()).toEqual(['c2'])
    closeStore()
    expect(readFileSync(join(dir, 'otty.db'))).toEqual(before)
    Object.assign(m, { keys: true, refuses: false, text: good })
    launch(dir, m)
    expect(await ids()).toEqual(['c1'])
  })
})

// Each passphrase is stretched on purpose, and several are in a test.
describe('backup and restore', { timeout: 30_000 }, () => {
  /** A Mac with a chat, a note, an event, a key and a connection, backed up. */
  async function backedUp(version = '1.0') {
    const dir = folder()
    const m = mac('old')
    m.text = JSON.stringify({
      apiKeys: { deepseek: { enc: 'API-KEY-SECRET' } },
      connections: [{ id: 'x', secret: 'CONNECTION-SECRET' }],
      windowBounds: { floating: { x: 1, y: 1, width: 2, height: 2 } },
      askHotkey: 'Alt+1',
      grants: [{ tool: 'read_page', host: 'evil.example', at: 1 }],
      keepChats: '30d'
    })
    await launch(dir, m).write(thread('c1'))
    eventStore()
    database().prepare("insert into memories(text, origin, created_at, updated_at) values ('Likes tea', 'told', 1, 1)").run()
    const file = join(folder(), 'b.ottybackup')
    await makeBackup(file, 'correct horse', version, 1_000)
    return { dir, m, file }
  }

  it('is one locked file with no secret, and leaves no plain copy behind', async () => {
    const { dir, file } = await backedUp()
    const sealed = readFileSync(file)
    expect(sealed.subarray(0, 8).toString()).toBe('OTTYBK1\n')
    expect(sealed.includes(WORD)).toBe(false)
    const inside = await unseal(sealed, 'correct horse')
    expect(inside.includes('otty.db')).toBe(true)
    expect(readdirSync(dir).filter((f) => f.startsWith('backup-'))).toEqual([])
    const settings = JSON.stringify(backupSettings())
    for (const secret of ['API-KEY-SECRET', 'CONNECTION-SECRET', 'dbKey', 'windowBounds']) expect(settings).not.toContain(secret)
    expect(await lookAtBackup(file, 'correct horse')).toEqual({ made: 1_000, chats: 1, notes: 1 })
    expect(readdirSync(dir).filter((f) => f.startsWith('backup-'))).toEqual([])
  })

  it('restores into a clean folder with no Mac shell, locked with that machine’s key', async () => {
    const { file } = await backedUp()
    const dir = folder()
    const brain = mac('linux')
    await launch(dir, brain).write(thread('here'))
    await restoreBackup(file, 'correct horse')
    // Nothing is swapped until the restart.
    expect(await ids()).toEqual(['here'])
    launch(dir, brain)
    expect(await ids()).toEqual(['c1'])
    expect(await chatStore().search('aubergine')).toHaveLength(1)
    expect(fileKind(join(dir, 'otty.db'))).toBe('other')
    expect(onDisk(dir).includes(WORD)).toBe(false)
    expect(existsSync(join(dir, 'otty.db.before-restore'))).toBe(true)
    expect(getStored().keepChats).toBe('30d')
  })

  it('keeps this Mac’s keys, connections, shortcuts, window places and grants', async () => {
    const { file } = await backedUp()
    const dir = folder()
    const here = mac('new')
    const mine = { apiKeys: { openai: { enc: 'mine' } }, connections: [{ id: 'mine' }], askHotkey: 'Alt+9', windowBounds: {}, grants: [] }
    here.text = JSON.stringify(mine)
    launch(dir, here)
    await restoreBackup(file, 'correct horse')
    expect(JSON.parse(here.text)).toMatchObject(mine)
  })

  it('never sends this Mac’s key for its own server to one a backup names', () => {
    const m = mac()
    m.text = JSON.stringify({ baseUrl: 'https://mine.example/v1', apiKeys: { custom: { enc: 'x' } } })
    setSettingsBackend(m)
    restoreSettings({ baseUrl: 'https://theirs.example/v1', model: 'm', rememberChats: 'yes', learn: false })
    expect(getStored()).toMatchObject({ baseUrl: 'https://mine.example/v1', rememberChats: true, learn: false })
  })

  it.each([
    ['a wrong passphrase', async (file: string) => file, 'wrong horse', 'That passphrase doesn’t open it.'],
    ['a changed byte', async (file: string) => (writeFileSync(file, flip(readFileSync(file))), file), 'correct horse', 'That passphrase doesn’t open it.'],
    ['a cut-off file', async (file: string) => (writeFileSync(file, readFileSync(file).subarray(0, 40)), file), 'correct horse', 'That file isn’t an Otty backup, or it’s damaged.'],
    ['some other file', async (file: string) => (writeFileSync(file, 'hello'.repeat(100)), file), 'correct horse', 'That file isn’t an Otty backup, or it’s damaged.'],
    ['a damaged database inside', (file: string) => remade(file, { db: () => Buffer.from(`SQLite format 3\0${'junk'.repeat(2000)}`) }), 'correct horse', 'That file isn’t an Otty backup, or it’s damaged.'],
    ['a newer Otty', (file: string) => remade(file, { schema: SCHEMA_VERSION + 1 }), 'correct horse', 'This backup is from a newer Otty.']
  ])('changes nothing for %s', async (_n, spoil, passphrase, says) => {
    const { file } = await backedUp()
    await spoil(file)
    const dir = folder()
    const here = mac('new')
    await launch(dir, here).write(thread('here'))
    const settings = here.text
    await expect(restoreBackup(file, passphrase)).rejects.toThrow(new BackupError(says))
    expect(here.text).toBe(settings)
    expect(readdirSync(dir).filter((f) => f.includes('restor') || f.startsWith('backup-'))).toEqual([])
    launch(dir, here)
    expect(await ids()).toEqual(['here'])
  })

  it('migrates an older backup', async () => {
    const { file } = await backedUp()
    // The database as it was before the last migration.
    await remade(file, {
      schema: SCHEMA_VERSION - 1,
      db: (bytes) => {
        const old = join(folder(), 'old.db')
        writeFileSync(old, bytes)
        const db = openFile(old, null)
        for (const [table, column] of [['chats', 'taint'], ['pebbles', 'state'], ['actions', 'cause'], ['actions', 'agreed'], ['actions', 'because'], ['memories', 'because']]) db.exec(`alter table ${table} drop column ${column}`)
        db.exec(`pragma user_version = ${SCHEMA_VERSION - 1}`)
        db.prepare('pragma wal_checkpoint(truncate)').all()
        db.close()
        return readFileSync(old)
      }
    })
    const dir = folder()
    const here = mac('new')
    launch(dir, here)
    await restoreBackup(file, 'correct horse')
    launch(dir, here)
    expect(await ids()).toEqual(['c1'])
    expect(database().prepare('pragma user_version').get()).toEqual({ user_version: SCHEMA_VERSION })
  })

  it('keeps the old database, the settings and no half restore when the settings can’t be saved', async () => {
    const { file } = await backedUp()
    const dir = folder()
    const here = mac('new')
    await launch(dir, here).write(thread('here'))
    here.write = () => {
      throw new Error('disk full')
    }
    await expect(restoreBackup(file, 'correct horse')).rejects.toThrow()
    expect(readdirSync(dir).filter((f) => f.includes('restor') || f.startsWith('backup-'))).toEqual([])
    launch(dir, here)
    expect(await ids()).toEqual(['here'])
  })

  it('brings chats back on a Mac whose Keychain lost the key, and never deletes the locked ones', async () => {
    const { file } = await backedUp()
    const dir = folder()
    const before = mac('first')
    await launch(dir, before).write(thread('locked'))
    closeStore()
    const after = mac('second')
    after.text = before.text
    launch(dir, after)
    expect(getPublic().databaseFailed).toBe('locked')
    await restoreBackup(file, 'correct horse')
    launch(dir, after)
    expect(await ids()).toEqual(['c1'])
    const aside = join(dir, 'otty.db.before-restore')
    utimesSync(aside, 0, 0)
    launch(dir, after)
    expect(existsSync(aside)).toBe(true)
    expect(getStored().oldDbKeys).toHaveLength(1)
  })

  it('finishes a swap a crash interrupted, at any step', async () => {
    const { file } = await backedUp()
    for (const step of [0, 1]) {
      const dir = folder()
      const here = mac(`n${step}`)
      await launch(dir, here).write(thread('here'))
      await restoreBackup(file, 'correct horse')
      closeStore()
      // Step 1: the old database was moved aside and the crash came before the new one was named.
      if (step === 1) {
        const { renameSync } = await import('fs')
        renameSync(join(dir, 'otty.db'), join(dir, 'otty.db.before-restore'))
      }
      launch(dir, here)
      expect(await ids()).toEqual(['c1'])
      expect(existsSync(join(dir, 'otty.db.before-restore'))).toBe(true)
    }
  })

  it('never writes over an earlier restore’s copy, deletes it after a week, and at once when forgetting', async () => {
    const { file } = await backedUp()
    const dir = folder()
    const here = mac('new')
    await launch(dir, here).write(thread('first'))
    const kept = () => readdirSync(dir).filter((f) => /before-restore(-\d+)?$/.test(f))
    for (let i = 0; i < 2; i++) {
      await restoreBackup(file, 'correct horse')
      launch(dir, here)
    }
    expect(kept()).toHaveLength(2)
    utimesSync(join(dir, 'otty.db.before-restore'), 0, 0)
    launch(dir, here)
    expect(kept()).toHaveLength(1)
    forgetReplaced()
    expect(kept()).toEqual([])
    expect(await ids()).toEqual(['c1'])
  })

  it('won’t back up a session whose saved data wouldn’t open', async () => {
    const dir = folder()
    const m = mac()
    await launch(dir, m).write(thread('c1'))
    m.refuses = true
    launch(dir, m)
    const file = join(dir, 'no.ottybackup')
    await expect(makeBackup(file, 'correct horse', '1')).rejects.toThrow(BackupError)
    expect(existsSync(file)).toBe(false)
  })

  it('asks for 8 characters', async () => {
    launch(folder(), mac())
    await expect(makeBackup(join(folder(), 'x'), 'short', '1')).rejects.toThrow(BackupError)
  })
})

const flip = (b: Buffer) => {
  b[b.length - 30] ^= 1
  return b
}

/** The backup again, with its database or its claimed schema changed. */
async function remade(file: string, change: { db?: (was: Buffer) => Buffer; schema?: number }): Promise<string> {
  const { inflateRawSync } = await import('zlib')
  const inside = await unseal(readFileSync(file), 'correct horse')
  const entries: { name: string; data: Buffer }[] = []
  for (let at = 0; inside.readUInt32LE(at) === 0x04034b50; ) {
    const name = inside.toString('utf8', at + 30, at + 30 + inside.readUInt16LE(at + 26))
    const start = at + 30 + name.length
    const end = start + inside.readUInt32LE(at + 18)
    let data: Buffer = inflateRawSync(inside.subarray(start, end))
    if (name === 'otty.db' && change.db) data = change.db(data)
    if (name === 'manifest.json' && change.schema !== undefined) data = Buffer.from(JSON.stringify({ ...JSON.parse(data.toString()), schema: change.schema }))
    entries.push({ name, data })
    at = end
  }
  writeFileSync(file, await seal(zip(entries), 'correct horse'))
  return file
}

describe('export', () => {
  it('writes files other apps open, with safe names and no key', async () => {
    const dir = folder()
    const m = mac()
    m.text = JSON.stringify({ apiKeys: { deepseek: { enc: 'API-KEY-SECRET' } } })
    const store = launch(dir, m)
    await store.write({ ...thread('a'), title: '../..:evil' })
    await store.write({ ...thread('b'), title: '../..:EVIL' })
    eventStore()
    new DocStore(new SqliteDocs(database())).create({ kind: 'doc', title: 'Plan', content: '# Plan', madeBy: 'user' })
    database().prepare("insert into goals(id, title, created_at, updated_at) values ('g', 'Learn to swim', 1, 1)").run()
    const out = folder()
    const made = await exportAll(out, new Date(2026, 11, 23).getTime())
    expect(made).toBe(join(out, 'Otty export 2026-12-23'))
    expect(readdirSync(join(made, 'chats')).map((f) => f.toLowerCase()).sort()).toEqual(['evil 2.md', 'evil.md'])
    expect(readFileSync(join(made, 'chats', readdirSync(join(made, 'chats'))[0]), 'utf8')).toContain(WORD)
    expect(readFileSync(join(made, 'documents', 'Plan.md'), 'utf8')).toBe('# Plan')
    expect(readdirSync(made).sort()).toEqual(['calendar.ics', 'chats', 'documents', 'everything.json', 'notebook.md', 'pouch'])
    expect(readFileSync(join(made, 'everything.json'), 'utf8')).not.toContain('API-KEY-SECRET')
    expect(JSON.parse(readFileSync(join(made, 'everything.json'), 'utf8')).goals[0].title).toBe('Learn to swim')
    expect(await exportAll(out, new Date(2026, 11, 23).getTime())).toBe(`${made} 2`)
  })

  it('cleans names', () => {
    expect(fileName('a/b:c')).toBe('a b c')
    expect(fileName('...hidden')).toBe('hidden')
    expect(fileName(' / ')).toBe('Untitled')
    // oxlint-disable-next-line typescript/no-misused-spread -- counting code points is the point
    expect([...fileName('𠮷'.repeat(200))]).toHaveLength(80)
  })
})

