import type { Stats } from 'node:fs'
import { lstat, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { findRanges, parseQuery } from '../../shared/match'
import { maskSecrets } from '../../shared/secrets'
import type { FileKind } from '../../shared/types'
import { kindOf, type Extracted } from '../files/extract'
import { pagesOf } from '../files/library'
import { folderShell } from '.'
import { dataless, hidden, isPackage, openSame, Refused, resolveIn } from './guard'

// Looking in a picked folder: list, find and read. Text comes out the same way attachments do, so keys are masked.

const MAX_FILE = 25 * 1024 * 1024
const MAX_LIST = 200
const MAX_WALK = 5_000
const MAX_READ = 200
const MAX_MS = 8_000
const MAX_FOUND = 30
const PAGE = 8_000
const WHOLE = 24_000

const size = (n: number): string => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
const date = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

interface Entry {
  name: string
  rel: string
  stat: Stats
}

/** One directory's entries that Otty may name. A cloud placeholder shows under its real name. */
async function entries(dir: string, rel: string): Promise<(Entry & { away?: boolean })[]> {
  const names = (await readdir(dir)).sort((a, b) => a.localeCompare(b))
  const out: (Entry & { away?: boolean })[] = []
  for (const raw of names) {
    const cloud = /^\.(.+)\.icloud$/.exec(raw)
    const name = cloud?.[1] ?? raw
    if (hidden(name)) continue
    const stat = await lstat(join(dir, raw)).catch(() => null)
    if (stat) out.push({ name, rel: rel ? `${rel}/${name}` : name, stat, ...(cloud || dataless(stat) ? { away: true } : {}) })
  }
  return out
}

const line = (e: Entry & { away?: boolean }): string => {
  if (e.stat.isSymbolicLink()) return `${e.rel} · link (not opened)`
  if (e.stat.isDirectory()) return isPackage(e.name) ? `${e.rel} · app or library (not opened)` : `${e.rel}/ · folder`
  if (e.away) return `${e.rel} · not downloaded`
  return `${e.rel} · ${size(e.stat.size)} · ${date(e.stat.mtimeMs)}`
}

export async function listFolder(root: string, path: string): Promise<string> {
  const spot = await resolveIn(root, path)
  if (!spot.stat?.isDirectory()) throw new Refused('There is no folder there.')
  const all = await entries(spot.path, spot.rel)
  const dirs = all.filter((e) => e.stat.isDirectory()).length
  const more = all.length > MAX_LIST ? `\n(${all.length - MAX_LIST} more not shown.)` : ''
  return `${dirs} folders, ${all.length - dirs} files.\n${all.slice(0, MAX_LIST).map(line).join('\n')}${more}`
}

/**
 * A file's text in pages. It's copied out of the very file that was checked, into Otty's own temporary folder, because
 * the reader takes a path.
 */
export async function pagesIn(root: string, path: string): Promise<string[]> {
  const spot = await resolveIn(root, path)
  if (!spot.stat?.isFile()) throw new Refused('There is no file there.')
  if (dataless(spot.stat)) throw new Refused('This one isn’t downloaded.')
  if (spot.stat.size > MAX_FILE) throw new Refused('That file is too big to read.')
  const kind: FileKind | null = kindOf(spot.path)
  if (!kind || kind === 'image') throw new Refused('Otty can’t read this kind of file.')
  const handle = await openSame(spot.path, spot.stat)
  const dir = await mkdtemp(join(tmpdir(), 'otty-read-'))
  const copy = join(dir, `file${extname(spot.path)}`)
  try {
    await writeFile(copy, await handle.readFile(), { mode: 0o600 })
    return pages(await folderShell().read(copy, spot.rel.split('/').at(-1)!, kind))
  } catch (err) {
    throw err instanceof Refused ? err : new Refused(`Otty couldn’t read it. ${(err as Error).message}`)
  } finally {
    await handle.close()
    await rm(dir, { recursive: true, force: true })
  }
}

/** Long text is cut into pieces that can be asked for, like a PDF's pages. */
function pages(doc: Extracted): string[] {
  if ('pages' in doc) return doc.pages
  const text = 'cells' in doc ? doc.cells.map((c) => c.text).join('\n\n') : doc.text
  return Array.from({ length: Math.ceil(text.length / PAGE) || 1 }, (_, i) => text.slice(i * PAGE, (i + 1) * PAGE))
}

export async function readFolderFile(root: string, path: string, wanted: string): Promise<string> {
  const all = await pagesIn(root, path)
  if (!all.some((p) => p.trim())) return 'There are no words in this file.'
  if (wanted.trim()) return pagesOf({ name: path, messageId: '', pages: all }, wanted)
  const whole = all.length === 1 ? all[0] : all.join('')
  if (whole.length <= WHOLE) return whole
  return `${pagesOf({ name: path, messageId: '', pages: all }, '1-3')}\n(It has ${all.length} pages. Ask for others with \`pages\`.)`
}

const KINDS: Record<string, (kind: FileKind | null) => boolean> = {
  pdf: (k) => k === 'pdf',
  document: (k) => k === 'docx' || k === 'doc' || k === 'pages',
  sheet: (k) => k === 'xlsx' || k === 'numbers',
  slides: (k) => k === 'pptx' || k === 'keynote',
  image: (k) => k === 'image',
  text: (k) => k === 'text' || k === 'notebook',
  code: (k) => k === 'code'
}

export interface Where {
  name: string
  path: string
}

export interface FindAsk {
  words: string
  kind: string
  newerDays: number
}

/** Names first, then the words inside. Capped, and it says when it stopped early. */
export async function findFiles(where: Where[], ask: FindAsk, now = Date.now()): Promise<string> {
  const started = Date.now()
  const terms = parseQuery(ask.words.slice(0, 200))
  const has = (text: string) => terms.every((term) => findRanges(text, [term]).length > 0)
  const newer = ask.newerDays > 0 ? now - ask.newerDays * 86_400_000 : 0
  const files: (Entry & { root: Where; away?: boolean })[] = []
  let walked = 0
  let early = false
  for (const root of where) {
    const queue = ['']
    while (queue.length && !early) {
      const rel = queue.shift()!
      // Each directory is checked on the way in, so one swapped for a link is never walked.
      const spot = await resolveIn(root.path, rel).catch(() => null)
      if (!spot?.stat?.isDirectory()) continue
      for (const e of await entries(spot.path, spot.rel).catch(() => [])) {
        if (++walked > MAX_WALK || Date.now() - started > MAX_MS) {
          early = true
          break
        }
        if (e.stat.isDirectory() && !isPackage(e.name)) queue.push(e.rel)
        if (e.stat.isFile() && e.stat.mtimeMs >= newer && (!Object.hasOwn(KINDS, ask.kind) || KINDS[ask.kind](kindOf(e.name)))) files.push({ ...e, root })
      }
    }
  }
  const found: string[] = []
  const rest: typeof files = []
  const say = (f: (typeof files)[number], snippet = '') => found.push(`${where.length > 1 ? `${f.root.name}: ` : ''}${line(f)}${snippet ? `\n  “${snippet}”` : ''}`)
  for (const f of files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)) {
    if (found.length >= MAX_FOUND) break
    if (!terms.length || has(f.rel)) say(f)
    else rest.push(f)
  }
  let read = 0
  for (const f of terms.length ? rest : []) {
    if (found.length >= MAX_FOUND) break
    const kind = kindOf(f.name)
    if (!kind || kind === 'image' || f.away || f.stat.size > MAX_FILE) continue
    if (read >= MAX_READ || Date.now() - started > MAX_MS) {
      early = true
      break
    }
    read++
    const text = await pagesIn(f.root.path, f.rel).then((p) => p.join('\n').replace(/\s+/g, ' '), () => '')
    if (!has(text)) continue
    const at = findRanges(text, terms)[0][0]
    say(f, maskSecrets(text.slice(Math.max(0, at - 60), at + 140)).text.trim())
  }
  const stopped = early ? '\n(Stopped early, so there may be more. Narrow it down by folder, kind or words.)' : ''
  return found.length ? `${found.join('\n')}${stopped}` : `Nothing found.${stopped}`
}
