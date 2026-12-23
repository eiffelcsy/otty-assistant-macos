import { createHash, randomUUID } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { copyFile, link, lstat, mkdir, open, readdir, readFile, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { t } from '../../shared/i18n'
import { maskSecrets } from '../../shared/secrets'
import { kindOf } from '../files/extract'
import type { Db } from '../store/sqlite'
import { dataless, fold, openSame, Refused, resolveIn, type Spot } from './guard'

// Changing files in a picked folder (D-109). A batch is planned (and shown on a card), then applied one at a time.
// Before anything, the row and the previous version are written, so whatever happened can be put back.

export const MAX_CHANGES = 200
const MAX_CONTENT = 1_000_000
const KEEP_MS = 30 * 86_400_000
const KEEP_BYTES = 2 * 1024 * 1024 * 1024

export interface ChangeRow {
  /** `<batch>:<n>`. */
  id: string
  at: number
  /** The folder's id. */
  folder: string
  kind: 'create' | 'change' | 'move' | 'trash'
  path: string
  from?: string
  /** The kept copy's name in `kept/`. */
  kept?: string
  /** The file as Otty leaves it; `dir` for a folder it made. */
  hash?: string
  undoneAt?: number
}

export interface FileChanges {
  add(row: ChangeRow): void
  remove(id: string): void
  markUndone(id: string): void
  /** Oldest first: every row, or one batch's. */
  list(batch?: string): ChangeRow[]
  clear(): void
}

const batchOf = (id: string) => id.slice(0, id.lastIndexOf(':'))
const order = (a: ChangeRow, b: ChangeRow) => a.at - b.at || batchOf(a.id).localeCompare(batchOf(b.id)) || Number(a.id.split(':').at(-1)) - Number(b.id.split(':').at(-1))

export class SqliteFileChanges implements FileChanges {
  constructor(private db: Db) {}

  add(r: ChangeRow): void {
    this.db
      .prepare('insert into file_changes(id, at, folder, kind, path, from_path, kept, hash) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(r.id, r.at, r.folder, r.kind, r.path, r.from ?? null, r.kept ?? null, r.hash ?? null)
  }

  remove(id: string): void {
    this.db.prepare('delete from file_changes where id = ?').run(id)
  }

  markUndone(id: string): void {
    this.db.prepare('update file_changes set undone_at = ? where id = ?').run(Date.now(), id)
  }

  list(batch?: string): ChangeRow[] {
    const select = 'select id, at, folder, kind, path, from_path, kept, hash, undone_at from file_changes'
    const rows = (batch === undefined ? this.db.prepare(select).all() : this.db.prepare(`${select} where id >= ? and id < ?`).all(`${batch}:`, `${batch};`)) as Record<string, never>[]
    return rows
      .map(({ from_path, undone_at, kept, hash, ...r }) => ({ ...(r as unknown as ChangeRow), ...(from_path ? { from: from_path } : {}), ...(kept ? { kept } : {}), ...(hash ? { hash } : {}), ...(undone_at ? { undoneAt: undone_at } : {}) }))
      .sort(order)
  }

  clear(): void {
    this.db.exec('delete from file_changes')
  }
}

export class MemoryFileChanges implements FileChanges {
  private rows: ChangeRow[] = []
  add(r: ChangeRow): void {
    this.rows.push({ ...r })
  }
  remove(id: string): void {
    this.rows = this.rows.filter((r) => r.id !== id)
  }
  markUndone(id: string): void {
    const row = this.rows.find((r) => r.id === id)
    if (row) row.undoneAt = Date.now()
  }
  list(batch?: string): ChangeRow[] {
    return this.rows.filter((r) => batch === undefined || batchOf(r.id) === batch).map((r) => ({ ...r })).sort(order)
  }
  clear(): void {
    this.rows = []
  }
}

async function hashOf(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { flags: constants.O_RDONLY | constants.O_NOFOLLOW } as unknown as Parameters<typeof createReadStream>[1])) hash.update(chunk as Buffer)
  return hash.digest('hex')
}
const hashBytes = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

export interface Step {
  kind: ChangeRow['kind']
  path: string
  from?: string
  /** create and change: the new bytes. */
  data?: Buffer
  /** change: the words before and after, for the card. */
  diff?: { before: string; after: string }
}

export interface Plan {
  steps: Step[]
  /** Folders the steps will make. */
  folders: string[]
  /** What was left out, for the model. */
  errors: string[]
}

const TEXT_NEW = /\.(txt|text|md|markdown|csv|tsv)$/i
/** Makes the bytes for `create` from an Otty document, by id or title. */
export type FromDocument = (document: string, path: string) => Promise<Buffer>

/** A file that is safe to change: there, a real file, not shared by a hard link, and downloaded. */
function changeable(spot: Spot): NonNullable<Spot['stat']> {
  const s = spot.stat
  if (!s) throw new Refused('There is no file there.')
  if (!s.isFile()) throw new Refused('Only files can be moved, changed or put in the Trash, not folders.')
  if (s.nlink > 1) throw new Refused('This file has a second name somewhere else, so Otty only reads it.')
  if (dataless(s)) throw new Refused('This one isn’t downloaded.')
  return s
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

async function currentText(spot: Spot): Promise<string> {
  const stat = changeable(spot)
  const kind = kindOf(spot.path)
  if (kind !== 'text' && kind !== 'code') throw new Refused('Only plain text and code files can be rewritten.')
  if (stat.size > MAX_CONTENT) throw new Refused('That file is too big to rewrite.')
  const handle = await openSame(spot.path, stat)
  try {
    const bytes = await handle.readFile()
    const text = bytes.toString('utf8')
    if (bytes.includes(0) || !Buffer.from(text).equals(bytes)) throw new Refused('That file isn’t plain text.')
    // What the model read had keys masked, so writing its words back would destroy the real ones.
    if (maskSecrets(text).hidden) throw new Refused('This file holds something that looks like a password or key, so Otty won’t rewrite it.')
    return text
  } finally {
    await handle.close()
  }
}

/** Checks every change against the disk and against each other, before anything is shown or done. */
export async function plan(root: string, raw: unknown, fromDocument: FromDocument): Promise<Plan> {
  const out: Plan = { steps: [], folders: [], errors: [] }
  if (!Array.isArray(raw) || !raw.length) return { ...out, errors: ['Give at least one change.'] }
  if (raw.length > MAX_CHANGES) return { ...out, errors: [`At most ${MAX_CHANGES} changes at once.`] }
  const added = new Set<string>()
  const gone = new Set<string>()
  const free = (spot: Spot) => !added.has(fold(spot.rel)) && (!spot.stat || gone.has(fold(spot.rel)))
  const folders = new Map<string, string>()
  const needParents = async (rel: string) => {
    const parts = rel.split('/').slice(0, -1)
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/')
      const at = await resolveIn(root, dir)
      if (at.stat && !at.stat.isDirectory()) throw new Refused('That path goes through a file.')
      if (!at.stat) folders.set(fold(dir), dir)
    }
  }
  for (const [i, c] of (raw as Record<string, unknown>[]).entries()) {
    const kind = str(c?.kind)
    try {
      if (kind === 'move') {
        const from = await resolveIn(root, str(c.from))
        const to = await resolveIn(root, str(c.to))
        changeable(from)
        const renaming = fold(from.rel) === fold(to.rel) && from.rel !== to.rel
        if (!to.rel || (!renaming && !free(to)) || gone.has(fold(from.rel))) throw new Refused(`Something is already at ${to.rel || 'that path'}.`)
        await needParents(to.rel)
        gone.add(fold(from.rel))
        added.add(fold(to.rel))
        out.steps.push({ kind: 'move', path: to.rel, from: from.rel })
        continue
      }
      const spot = await resolveIn(root, str(c?.path))
      if (!spot.rel) throw new Refused('Give a file, not the folder itself.')
      if (kind === 'trash') {
        changeable(spot)
        if (gone.has(fold(spot.rel))) throw new Refused('It is already being moved.')
        gone.add(fold(spot.rel))
        out.steps.push({ kind: 'trash', path: spot.rel })
      } else if (kind === 'create') {
        if (!free(spot)) throw new Refused(`Something is already at ${spot.rel}.`)
        const document = str(c.document)
        if (!document && !TEXT_NEW.test(spot.rel)) throw new Refused('New files made from text end in .txt, .md or .csv. For Word, Excel, PowerPoint or PDF, give `document`.')
        const data = document ? await fromDocument(document, spot.rel) : Buffer.from(str(c.content), 'utf8')
        if (!document && data.length > MAX_CONTENT) throw new Refused('That is too long for one file.')
        await needParents(spot.rel)
        added.add(fold(spot.rel))
        out.steps.push({ kind: 'create', path: spot.rel, data })
      } else if (kind === 'write') {
        if (typeof c.content !== 'string' || c.content.length > MAX_CONTENT) throw new Refused('Give the whole new text of the file.')
        if (added.has(fold(spot.rel)) || gone.has(fold(spot.rel))) throw new Refused('It is already being changed.')
        const before = await currentText(spot)
        if (before === c.content) throw new Refused('Nothing is different.')
        added.add(fold(spot.rel))
        out.steps.push({ kind: 'change', path: spot.rel, data: Buffer.from(c.content, 'utf8'), diff: { before, after: c.content } })
      } else throw new Refused('The kind is create, write, move or trash.')
    } catch (err) {
      const why = err instanceof Refused ? err.message : 'That didn’t work.'
      if (!(err instanceof Refused)) console.error('Could not plan a file change', err)
      out.errors.push(`Change ${i + 1}: ${why}`)
    }
  }
  out.folders = [...folders.values()]
  return out
}

export interface Disk {
  changes: FileChanges
  /** Otty's own folder of previous versions. */
  kept: string
  /** The Mac's Trash. Without it, the kept copy is what's left. */
  trash?: (path: string) => Promise<void>
}

/** A copy of the file as it is now (an APFS clone where it can be), permissions and all, so it goes back the same. It's checked to be of the file that was looked at. */
async function keep(disk: Disk, spot: Spot): Promise<{ kept: string; hash: string }> {
  const handle = await openSame(spot.path, changeable(spot))
  const hash = createHash('sha256')
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk as Buffer)
  } finally {
    await handle.close()
  }
  const expected = hash.digest('hex')
  const kept = randomUUID()
  const to = join(disk.kept, kept)
  await mkdir(disk.kept, { recursive: true, mode: 0o700 })
  await copyFile(spot.path, to, constants.COPYFILE_FICLONE)
  if ((await hashOf(to)) !== expected) {
    await unlink(to)
    throw new Refused('That file changed while Otty was copying it.')
  }
  return { kept, hash: expected }
}

async function trash(disk: Disk, path: string): Promise<void> {
  if (disk.trash) await disk.trash(path)
  else await unlink(path)
}

/** Never over something: a hard link fails if the name is taken, where a rename would replace it. */
async function moveFile(from: Spot, to: Spot): Promise<void> {
  if (to.stat && !(fold(from.rel) === fold(to.rel) && to.stat.ino === from.stat!.ino)) throw new Refused(`Something is already at ${to.rel}.`)
  if (to.stat) return rename(from.path, to.path)
  try {
    await link(from.path, to.path)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new Refused(`Something is already at ${to.rel}.`)
    return rename(from.path, to.path) // a disk without hard links
  }
  await unlink(from.path)
}

/**
 * New words for a file, all or nothing: they're written to a copy beside it (which keeps its tags, dates and
 * permissions), and the copy takes its place. A full disk or a quit in the middle leaves the file as it was.
 */
async function overwrite(spot: Spot, data: Buffer): Promise<void> {
  const seen = changeable(spot)
  const beside = join(dirname(spot.path), `.otty-${randomUUID()}`)
  try {
    await copyFile(spot.path, beside, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
    await writeFile(beside, data)
    await (await openSame(spot.path, seen)).close()
    await rename(beside, spot.path)
  } catch (err) {
    await unlink(beside).catch(() => {})
    throw err
  }
}

/** A new file, never over another, and never half of one. */
async function create(path: string, data: Buffer): Promise<void> {
  const handle = await open(path, 'wx')
  try {
    await handle.writeFile(data)
  } catch (err) {
    await unlink(path).catch(() => {})
    throw err
  } finally {
    await handle.close()
  }
}

export interface Applied {
  batch: string
  done: Step[]
  /** Folders made on the way. */
  folders: number
  /** Why it stopped, when it did. */
  failed?: string
}

/** Applies a plan in order. A failure stops it; what was done stays done, and can be undone. */
export async function apply(disk: Disk, folder: { id: string; path: string }, steps: Step[], batch: string): Promise<Applied> {
  const out: Applied = { batch, done: [], folders: 0 }
  let n = 0
  const at = Date.now()
  /** Writes the row first, then does the thing; a failure takes the row back. */
  const record = async (row: Omit<ChangeRow, 'id' | 'at' | 'folder'>, act: () => Promise<unknown>) => {
    const id = `${batch}:${n++}`
    disk.changes.add({ id, at, folder: folder.id, ...row })
    try {
      await act()
    } catch (err) {
      disk.changes.remove(id)
      throw err
    }
  }
  const parents = async (rel: string) => {
    const parts = rel.split('/').slice(0, -1)
    for (let i = 1; i <= parts.length; i++) {
      const dir = await resolveIn(folder.path, parts.slice(0, i).join('/'))
      if (dir.stat) continue
      await record({ kind: 'create', path: dir.rel, hash: 'dir' }, () => mkdir(dir.path))
      out.folders++
    }
  }
  for (const step of steps) {
    try {
      if (step.kind === 'create') {
        await parents(step.path)
        const spot = await resolveIn(folder.path, step.path)
        if (spot.stat) throw new Refused(`Something is already at ${spot.rel}.`)
        await record({ kind: 'create', path: spot.rel, hash: hashBytes(step.data!) }, () => create(spot.path, step.data!))
      } else if (step.kind === 'change') {
        const spot = await resolveIn(folder.path, step.path)
        // The card showed the words before. If they've changed since, the user's edit wins.
        if ((await currentText(spot)) !== step.diff!.before) throw new Refused(`${spot.rel} changed while the card was waiting.`)
        const { kept } = await keep(disk, spot)
        await record({ kind: 'change', path: spot.rel, kept, hash: hashBytes(step.data!) }, () => overwrite(spot, step.data!))
      } else if (step.kind === 'move') {
        await parents(step.path)
        const from = await resolveIn(folder.path, step.from!)
        const { kept, hash } = await keep(disk, from)
        const to = await resolveIn(folder.path, step.path)
        await record({ kind: 'move', path: to.rel, from: from.rel, kept, hash }, () => moveFile(from, to))
      } else {
        const spot = await resolveIn(folder.path, step.path)
        const { kept, hash } = await keep(disk, spot)
        await record({ kind: 'trash', path: spot.rel, kept, hash }, () => trash(disk, spot.path))
      }
      out.done.push(step)
    } catch (err) {
      if (!(err instanceof Refused)) console.error('Could not change a file', err)
      out.failed = `${step.from ?? step.path}: ${err instanceof Refused ? err.message : 'it couldn’t be changed.'}`
      break
    }
  }
  return out
}

export interface Undone {
  /** How many went back. */
  back: number
  /** Left as they are, because they changed since. */
  left: string[]
  tooOld: boolean
}

/** Puts one row back. False when the file isn't as Otty left it. */
async function putBack(disk: Disk, root: string, row: ChangeRow): Promise<boolean> {
  const spot = await resolveIn(root, row.path)
  if (row.hash === 'dir') {
    // Only an empty folder goes; one the user has put something in stays.
    if (spot.stat) await rmdir(spot.path).catch(() => {})
    return true
  }
  if (row.kind === 'trash') {
    if (spot.stat) return false
    await copyFile(join(disk.kept, row.kept!), spot.path, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
    return true
  }
  if (!spot.stat?.isFile() || (await hashOf(spot.path)) !== row.hash) return false
  if (row.kind === 'create') await trash(disk, spot.path)
  else if (row.kind === 'change') await overwrite(spot, await readFile(join(disk.kept, row.kept!)))
  else {
    const from = await resolveIn(root, row.from!)
    for (let i = 1, parts = from.rel.split('/'); i < parts.length; i++) {
      const dir = await resolveIn(root, parts.slice(0, i).join('/'))
      if (!dir.stat) await mkdir(dir.path)
    }
    await moveFile(spot, await resolveIn(root, row.from!))
  }
  return true
}

/** Undoes a batch, newest first. `rootOf` is the folder's path if the user still lets Otty have it. */
export async function undoBatch(disk: Disk, batch: string, rootOf: (folderId: string) => string | undefined): Promise<Undone> {
  const rows = disk.changes.list(batch)
  const out: Undone = { back: 0, left: [], tooOld: !rows.length }
  for (const row of rows.filter((r) => !r.undoneAt).reverse()) {
    const root = rootOf(row.folder)
    let ok = false
    try {
      ok = Boolean(root) && (await putBack(disk, root!, row))
    } catch (err) {
      console.error('Could not undo a file change', err)
    }
    if (ok) {
      disk.changes.markUndone(row.id)
      if (row.hash !== 'dir') out.back++
    } else out.left.push(row.from ?? row.path)
  }
  return out
}

/** What Undo says about what it couldn't do. */
export function undoneLine(u: Undone): string {
  if (u.tooOld) return t('Too old to undo')
  return u.left.length ? t('Left {n} as it is, because it’s changed since: {names}', { n: u.left.length, names: u.left.slice(0, 3).join(', ') }) : ''
}

/** Lets go of batches past 30 days, then the oldest until the copies fit. A batch goes whole, so none is half undoable. */
export async function prune(disk: Disk, now = Date.now(), limit = KEEP_BYTES): Promise<void> {
  const files = await readdir(disk.kept).catch(() => [] as string[])
  const sizes = new Map<string, number>()
  for (const f of files) sizes.set(f, (await lstat(join(disk.kept, f))).size)
  let total = [...sizes.values()].reduce((a, b) => a + b, 0)
  const rows = disk.changes.list()
  const used = new Set<string>()
  const batches = new Map<string, ChangeRow[]>()
  for (const r of rows) batches.set(batchOf(r.id), [...(batches.get(batchOf(r.id)) ?? []), r])
  const newest = [...batches.values()].at(-1)
  for (const batch of batches.values()) {
    // The one just made stays whatever its size, so its Undo never vanishes as it's offered.
    if (batch[0].at >= now - KEEP_MS && (total <= limit || batch === newest)) {
      for (const r of batch) if (r.kept) used.add(r.kept)
      continue
    }
    for (const r of batch) {
      total -= sizes.get(r.kept ?? '') ?? 0
      disk.changes.remove(r.id)
    }
  }
  for (const f of files) {
    if (used.has(f)) continue
    // A copy with no row yet may be one being made right now.
    const made = (await stat(join(disk.kept, f)).catch(() => null))?.ctimeMs ?? now
    if (rows.some((r) => r.kept === f) || made < now - 3_600_000) await unlink(join(disk.kept, f)).catch(() => {})
  }
}
