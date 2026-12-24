import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync, lstatSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../../store/db'
import { apply, MemoryFileChanges, plan, prune, SqliteFileChanges, undoBatch, type Disk, type FileChanges } from '../changes'
import { grantable, hidden, openSame, resolveIn } from '../guard'
import { findFiles, listFolder, readFolderFile } from '../look'

let home: string
let root: string
let outside: string
let disk: Disk
let trashed: string[]

const put = (rel: string, text: string, base = root) => {
  mkdirSync(join(base, rel, '..'), { recursive: true })
  writeFileSync(join(base, rel), text)
}
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'otty-folders-')))
  root = join(home, 'Notes')
  outside = join(home, 'elsewhere')
  mkdirSync(root)
  mkdirSync(outside)
  put('private.txt', 'outside words', outside)
  trashed = []
  disk = {
    changes: new MemoryFileChanges(),
    kept: join(home, 'kept'),
    trash: async (path) => {
      renameSync(path, join(outside, `trashed-${trashed.push(path)}`))
    }
  }
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

describe('which folders may be picked', () => {
  it('refuses roots, the home, the Library, hidden ones, Otty’s own and anything holding them', async () => {
    const data = join(home, 'Library', 'Application Support', 'Otty')
    mkdirSync(data, { recursive: true })
    mkdirSync(join(home, '.ssh'))
    mkdirSync(join(home, 'A.app'))
    mkdirSync(join(home, 'stuff', 'otty-data'), { recursive: true })
    symlinkSync(home, join(home, 'homelink'))
    for (const path of ['/', join(home, '..'), home, join(home, 'Library'), data, join(home, '.ssh'), join(home, 'A.app'), join(home, 'homelink'), '/System', '/Applications']) {
      await expect(grantable(path, home, [data]), path).rejects.toThrow()
    }
    await expect(grantable(join(home, 'stuff'), home, [join(home, 'stuff', 'otty-data')])).rejects.toThrow()
    await expect(grantable(root, home, [data])).resolves.toBe(root)
  })
})

describe('paths inside a folder', () => {
  it('refuses stepping out, absolute paths, NUL and secret files', async () => {
    put('.env', 'KEY=1')
    put('id_rsa', 'x')
    put('server.pem', 'x')
    for (const rel of ['../elsewhere/private.txt', 'a/../../elsewhere', '/etc/passwd', 'a\0b', '.env', 'ID_RSA', 'server.PEM', 'vault.kdbx', '.git/config']) {
      await expect(resolveIn(root, rel), rel).rejects.toThrow()
    }
    expect(hidden('Id_Ed25519')).toBe(true)
    // Not decoded: it's just an odd name that isn't there.
    expect((await resolveIn(root, '%2e%2e%2felsewhere')).stat).toBeUndefined()
  })

  it('never follows a link, at the end or on the way', async () => {
    symlinkSync(join(outside, 'private.txt'), join(root, 'link.txt'))
    symlinkSync(outside, join(root, 'door'))
    await expect(resolveIn(root, 'link.txt')).rejects.toThrow('link')
    await expect(resolveIn(root, 'door/private.txt')).rejects.toThrow('link')
    await expect(resolveIn(root, 'door/new.txt')).rejects.toThrow('link')
    await expect(readFolderFile(root, 'link.txt', '')).rejects.toThrow('link')
    expect(await listFolder(root, '')).toContain('link.txt · link (not opened)')
    expect(await findFiles([{ name: 'Notes', path: root }], { words: 'outside', kind: '', newerDays: 0 })).toBe('Nothing found.')
  })

  it('refuses a folder that became a link after it was picked', async () => {
    rmSync(root, { recursive: true })
    symlinkSync(outside, root)
    await expect(resolveIn(root, 'private.txt')).rejects.toThrow('moved or changed')
  })

  it('refuses a file swapped between looking and opening', async () => {
    put('a.txt', 'mine')
    // Made while the first is still there: Linux gives a deleted file's number to the next one.
    put('b.txt', 'another')
    const spot = await resolveIn(root, 'a.txt')
    rmSync(spot.path)
    symlinkSync(join(outside, 'private.txt'), spot.path)
    await expect(openSame(spot.path, spot.stat!)).rejects.toThrow('changed')
    rmSync(spot.path)
    renameSync(join(root, 'b.txt'), spot.path)
    await expect(openSame(spot.path, spot.stat!)).rejects.toThrow('changed')
  })

  it('refuses a new file that got the old one’s number', async () => {
    put('a.txt', 'mine')
    const spot = await resolveIn(root, 'a.txt')
    await expect(openSame(spot.path, Object.assign(Object.create(Object.getPrototypeOf(spot.stat!)), spot.stat, { birthtimeMs: 1 }))).rejects.toThrow('changed')
  })

  it('says so for a cloud file that isn’t here', async () => {
    put('.essay.txt.icloud', 'x')
    await expect(resolveIn(root, 'essay.txt')).rejects.toThrow('isn’t downloaded')
    expect(await listFolder(root, '')).toContain('essay.txt · not downloaded')
  })
})

describe('looking', () => {
  it('finds by name and by words inside, with keys hidden', async () => {
    put('sub/trip.md', `Book the ferry to Cheung Chau. password = hunter2hunter2`)
    put('ferry.csv', 'a,b')
    const out = await findFiles([{ name: 'Notes', path: root }], { words: 'ferry', kind: '', newerDays: 0 })
    expect(out).toContain('ferry.csv')
    expect(out).toContain('sub/trip.md')
    expect(out).not.toContain('hunter2hunter2')
    expect(await readFolderFile(root, 'sub/trip.md', '')).not.toContain('hunter2hunter2')
  })
})

const none = async (): Promise<Buffer> => Buffer.from('doc')
const run = async (changes: unknown, batch = 'a.1') => {
  const planned = await plan(root, changes, none)
  return { planned, done: await apply(disk, { id: 'f', path: root }, planned.steps, batch) }
}
const undo = (batch = 'a.1') => undoBatch(disk, batch, () => root)

describe('changing', () => {
  it('moves, creates, rewrites and trashes, and Undo puts it all back', async () => {
    put('a.txt', 'A')
    put('b.txt', 'B')
    put('c.txt', 'C')
    const { done } = await run([
      { kind: 'move', from: 'a.txt', to: 'Old/2026/a.txt' },
      { kind: 'create', path: 'new.md', content: 'hello' },
      { kind: 'write', path: 'b.txt', content: 'B2' },
      { kind: 'trash', path: 'c.txt' }
    ])
    expect(done.failed).toBeUndefined()
    expect([read('Old/2026/a.txt'), read('new.md'), read('b.txt'), existsSync(join(root, 'c.txt'))]).toEqual(['A', 'hello', 'B2', false])
    expect(await undo()).toEqual({ back: 4, left: [], tooOld: false })
    expect(readdirSync(root).sort()).toEqual(['a.txt', 'b.txt', 'c.txt'])
    expect([read('a.txt'), read('b.txt'), read('c.txt')]).toEqual(['A', 'B', 'C'])
  })

  it('leaves what the user changed since', async () => {
    put('a.txt', 'A')
    await run([{ kind: 'write', path: 'a.txt', content: 'A2' }])
    writeFileSync(join(root, 'a.txt'), 'mine now')
    expect(await undo()).toMatchObject({ back: 0, left: ['a.txt'] })
    expect(read('a.txt')).toBe('mine now')
  })

  it('never writes over something with create or move', async () => {
    put('a.txt', 'A')
    put('b.txt', 'B')
    const { planned } = await run([
      { kind: 'create', path: 'a.txt', content: 'x' },
      { kind: 'move', from: 'a.txt', to: 'b.txt' },
      { kind: 'create', path: 'c.txt', content: '1' },
      { kind: 'create', path: 'C.txt', content: '2' }
    ])
    expect(planned.errors).toHaveLength(3)
    expect([read('a.txt'), read('b.txt'), read('c.txt')]).toEqual(['A', 'B', '1'])
  })

  it('lets one change take the place another leaves, and renames by case', async () => {
    put('a.txt', 'A')
    put('b.txt', 'B')
    await run([
      { kind: 'move', from: 'a.txt', to: 'z.txt' },
      { kind: 'move', from: 'b.txt', to: 'a.txt' },
      { kind: 'move', from: 'a.txt', to: 'A.txt' }
    ])
    expect([read('z.txt'), read('a.txt')]).toEqual(['A', 'B'])
  })

  it('refuses what a path may not reach', async () => {
    symlinkSync(outside, join(root, 'door'))
    put('twice.txt', 'x')
    linkSync(join(root, 'twice.txt'), join(outside, 'twin.txt'))
    put('pass.txt', 'password = hunter2hunter2')
    mkdirSync(join(root, 'dir'))
    const { planned } = await run([
      { kind: 'create', path: 'door/x.txt', content: 'x' },
      { kind: 'move', from: 'twice.txt', to: 'door/y.txt' },
      { kind: 'write', path: 'twice.txt', content: 'x' },
      { kind: 'write', path: 'pass.txt', content: 'password = [hidden]' },
      { kind: 'trash', path: 'dir' },
      { kind: 'create', path: '../x.txt', content: 'x' },
      { kind: 'create', path: 'run.sh', content: 'x' }
    ])
    expect(planned.errors).toHaveLength(7)
    expect(planned.steps).toEqual([])
    expect(readdirSync(outside).sort()).toEqual(['private.txt', 'twin.txt'])
  })

  it('stops at a failure and keeps what it did undoable', async () => {
    put('a.txt', 'A')
    put('b.txt', 'B')
    const planned = await plan(root, [{ kind: 'trash', path: 'a.txt' }, { kind: 'trash', path: 'b.txt' }], none)
    rmSync(join(root, 'b.txt'))
    const done = await apply(disk, { id: 'f', path: root }, planned.steps, 'a.1')
    expect(done.done).toHaveLength(1)
    expect(done.failed).toContain('b.txt')
    expect((await undo()).back).toBe(1)
    expect(read('a.txt')).toBe('A')
  })

  it('rewrites all or nothing, and puts a file back with its permissions', async () => {
    put('run.sh.txt', 'one')
    chmodSync(join(root, 'run.sh.txt'), 0o754)
    const batchOf = async (changes: unknown) => (await plan(root, changes, none)).steps
    // A folder nothing can be written in stands in for a full disk.
    const steps = await batchOf([{ kind: 'write', path: 'run.sh.txt', content: 'two' }])
    chmodSync(root, 0o555)
    const failed = await apply(disk, { id: 'f', path: root }, steps, 'full')
    chmodSync(root, 0o755)
    expect(failed.done).toEqual([])
    expect(read('run.sh.txt')).toBe('one')
    await apply(disk, { id: 'f', path: root }, steps, 'a')
    await apply(disk, { id: 'f', path: root }, await batchOf([{ kind: 'trash', path: 'run.sh.txt' }]), 'b')
    await undoBatch(disk, 'b', () => root)
    expect(read('run.sh.txt')).toBe('two')
    expect(lstatSync(join(root, 'run.sh.txt')).mode & 0o777).toBe(0o754)
    expect(readdirSync(root)).toEqual(['run.sh.txt'])
  })

  it('keeps the copy private and works without a Trash', async () => {
    put('a.txt', 'A')
    disk.trash = undefined
    await run([{ kind: 'trash', path: 'a.txt' }])
    expect(readdirSync(disk.kept)).toHaveLength(1)
    expect(lstatSync(disk.kept).mode & 0o777).toBe(0o700)
    await undo()
    expect(read('a.txt')).toBe('A')
  })

  it('lets old and oversized batches go, and says too old', async () => {
    put('a.txt', 'AAAA')
    put('b.txt', 'BBBB')
    await run([{ kind: 'trash', path: 'a.txt' }], 'a.1')
    await new Promise((r) => setTimeout(r, 5))
    await run([{ kind: 'trash', path: 'b.txt' }], 'b.1')
    await prune(disk, Date.now(), 5)
    expect((await undo('a.1')).tooOld).toBe(true)
    expect(disk.changes.list('b.1')).toHaveLength(1)
    await prune(disk, Date.now() + 31 * 86_400_000)
    expect((await undo('b.1')).tooOld).toBe(true)
    expect(readdirSync(disk.kept)).toEqual([])
  })
})

describe.each<[string, () => FileChanges]>([
  ['memory', () => new MemoryFileChanges()],
  [
    'sqlite',
    () => {
      const db = openDatabase(':memory:')
      return new SqliteFileChanges(db)
    }
  ]
])('%s file changes', (_name, make) => {
  it('keeps a batch in order, marks and forgets', () => {
    const store = make()
    store.add({ id: 'x.1:10', at: 1, folder: 'f', kind: 'move', path: 'b', from: 'a', kept: 'k', hash: 'h' })
    store.add({ id: 'x.1:2', at: 1, folder: 'f', kind: 'create', path: 'c', hash: 'dir' })
    store.add({ id: 'x.10:0', at: 1, folder: 'f', kind: 'trash', path: 'd' })
    expect(store.list('x.1').map((r) => r.id)).toEqual(['x.1:2', 'x.1:10'])
    store.markUndone('x.1:2')
    expect(store.list('x.1')[0].undoneAt).toBeGreaterThan(0)
    expect(store.list('x.1')[1]).toEqual({ id: 'x.1:10', at: 1, folder: 'f', kind: 'move', path: 'b', from: 'a', kept: 'k', hash: 'h' })
    store.remove('x.1:2')
    expect(store.list()).toHaveLength(2)
    store.clear()
    expect(store.list()).toEqual([])
  })
})
