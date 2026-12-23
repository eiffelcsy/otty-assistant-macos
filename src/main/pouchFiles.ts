import { app, nativeImage, type BrowserWindow, type NativeImage, type WebContents } from 'electron'
import { mkdir, mkdtemp, writeFile } from 'fs/promises'
import { rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { DrawingResult, PouchExtras } from '../shared/types'
import { fileName } from '../core/exportAll'
import { fileType, textFile } from '../core/pouch'
import { docStore } from '../core/docs/hub'
import { alarm } from '../core/runs/scheduler'
import { toDocx } from '../core/docs/docx'
import { toPptx } from '../core/docs/pptx'
import { sheetToXlsx } from '../core/docs/sheetFile'
import { parseDeck } from '../shared/docs/deck'
import { parseSheet } from '../shared/docs/sheet'
import { pebbles, scheduler } from './core'
import { drawingBytes } from './draw'
import { save } from './docExport'

// D-121: a kept thing as a real file, to drag out or save. Drag files sit in a private temp folder, made before the
// drag starts, and go after ten minutes or on quit. The window sends ids and, for drawings, what it drew.

const KEEP_MS = 10 * 60_000
const GHOST = 96

interface Made {
  name: string
  ext: string
  bytes: Uint8Array | string
}

async function make(id: string, index: number, extras: PouchExtras): Promise<Made | null> {
  if (index < 0) {
    // shortcut: a document's embedded drawings are left out here; its own Share out draws them.
    const view = docStore().get(id)
    if (!view) return null
    const name = fileName(view.doc.title)
    if (view.doc.kind === 'slides') return { name, ext: 'pptx', bytes: await toPptx(parseDeck(view.body)) }
    if (view.doc.kind === 'sheet') return { name, ext: 'xlsx', bytes: sheetToXlsx(parseSheet(view.body)) }
    return { name, ext: 'docx', bytes: await toDocx(view.body) }
  }
  const row = pebbles().get(id, index)
  if (!row) return null
  const ext = fileType(row)
  const bytes = ext === 'png' || ext === 'pdf' ? await drawingBytes(extras.drawing, ext) : await textFile(row)
  return bytes === null ? null : { name: fileName(row.title), ext, bytes }
}

const ready = new Map<string, { file: string; dir: string; icon: NativeImage; at: number }>()
let root: Promise<string> | null = null
let rootPath = ''
let sweep: ((at: number | null) => void) | null = null

function expire(): void {
  for (const [key, f] of ready) {
    if (f.at + KEEP_MS > Date.now()) continue
    rmSync(f.dir, { recursive: true, force: true })
    ready.delete(key)
  }
  next()
}

const next = (): void => sweep?.(ready.size ? Math.min(...[...ready.values()].map((f) => f.at)) + KEEP_MS : null)

function folder(): Promise<string> {
  if (!root) {
    // mkdtemp makes it 0700.
    root = mkdtemp(join(tmpdir(), 'otty-drag-')).then((dir) => (rootPath = dir))
    sweep = alarm(scheduler, 'drag-files', expire)
    app.once('will-quit', () => rmSync(rootPath, { recursive: true, force: true }))
  }
  return root
}

async function ghost(file: Made, extras: PouchExtras, sender: WebContents, path: string): Promise<NativeImage> {
  let image = file.ext === 'png' ? nativeImage.createFromBuffer(Buffer.from(file.bytes)) : null
  const r = extras.rect
  if (r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0) {
    const zoom = sender.getZoomFactor()
    const shot = await sender.capturePage({ x: Math.round(r.x * zoom), y: Math.round(r.y * zoom), width: Math.round(r.width * zoom), height: Math.round(r.height * zoom) })
    if (!shot.isEmpty()) image = shot
  }
  if (!image || image.isEmpty()) return app.getFileIcon(path)
  const { width, height } = image.getSize()
  return image.resize(width >= height ? { width: GHOST } : { height: GHOST })
}

/** Made on pointer-down or a resting pointer, so the drag starts at once. */
export async function prepareDrag(id: string, index: number, extras: unknown, sender: WebContents): Promise<boolean> {
  try {
    const x = (extras ?? {}) as PouchExtras
    const file = await make(id, index, x)
    if (!file) return false
    const key = `${id}:${index}`
    const old = ready.get(key)
    // One folder each, so two things with one title keep their names.
    const dir = old?.dir ?? (await mkdtemp(join(await folder(), 'f-')))
    await mkdir(dir, { recursive: true })
    const path = join(dir, `${file.name}.${file.ext}`)
    await writeFile(path, file.bytes, { mode: 0o600 })
    ready.set(key, { file: path, dir, icon: await ghost(file, x, sender, path), at: Date.now() })
    next()
    return true
  } catch (err) {
    console.error('Could not make a file to drag', err)
    return false
  }
}

/** Only what's ready: macOS needs the drag to start while the button is still down. */
export function startDrag(id: string, index: number, sender: WebContents): void {
  const f = ready.get(`${id}:${index}`)
  if (f) sender.startDrag({ file: f.file, icon: f.icon })
}

export async function saveKept(id: string, index: number, extras: unknown, parent: BrowserWindow | null): Promise<DrawingResult> {
  try {
    const file = await make(id, index, extras ?? {})
    if (!file) return 'failed'
    return await save(parent, file.name, file.ext, file.ext.toUpperCase(), async () => file.bytes, () => {})
  } catch (err) {
    console.error('Could not save a kept thing', err)
    return 'failed'
  }
}
