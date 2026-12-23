import { BrowserWindow, dialog, nativeImage, utilityProcess, type NativeImage, type UtilityProcess } from 'electron'
import { execFile } from 'child_process'
import { randomUUID } from 'crypto'
import { stat, unlink } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { promisify } from 'util'
import type { AttachResult, FileAttachment, PendingFile } from '../../shared/types'
import { encodeImage } from '../capture'
import { exportLine, isIwork, kindOf, type Extracted } from '../../core/files/extract'
import { readScans } from '../../core/files/scan'
import { FileError } from '../../core/files/errors'
import { readText } from '../ocr'
import { t, uiLanguage } from '../../shared/i18n'
import { keepHidden } from '../../core/hiddenLines'
import type { ReadReply, ReadRequest } from '../../core/files/worker'
import { entries, remember } from '../../core/files/registry'

export { discardFile, pendingFiles, registerFiles } from '../../core/files/registry'

// Files the user attached: picked, dropped or pasted. Main keeps the path and what's inside;
// the renderer only gets an id, the name and (for pictures) a thumbnail. Originals are never copied.

const MAX_BYTES = 25 * 1024 * 1024
const READ_TIMEOUT = 60_000

const run = promisify(execFile)






export async function pickFiles(win: BrowserWindow | null): Promise<PendingFile[]> {
  const options: Electron.OpenDialogOptions = {
    title: 'Attach files',
    buttonLabel: 'Attach',
    // No filters: macOS turns each of ~70 extensions into a file type before the panel shows, which made the paperclip
    // feel slow. A file Otty can't read gets a friendly line on its chip (`readFile`) instead of being greyed out.
    properties: ['openFile', 'multiSelections']
  }
  const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options))
  return canceled ? [] : filePaths.map(remember)
}



const fail = (message: string): AttachResult => ({ ok: false, message })

/** `onPage` hears how far a slow read of scanned pages has got. */
export async function readFile(id: string, onPage: (page: number, total: number) => void = () => {}): Promise<AttachResult> {
  const e = entries.get(id)
  if (!e) return fail('Otty lost track of this file. Please add it again.')
  if (e.meta) return { ok: true, file: e.meta }

  const kind = kindOf(e.name)
  if (!kind) return fail('Otty can’t read this kind of file yet. Try a PDF, a Word document, a picture, a text file or code.')
  let size: number
  try {
    const s = await stat(e.path)
    if (!s.isFile() && isIwork(kind)) return fail(exportLine(kind))
    if (!s.isFile()) return fail('That’s a folder. Please pick the files inside it instead.')
    size = s.size
  } catch {
    return fail('Otty couldn’t find this file. It may have been moved.')
  }
  if (size > MAX_BYTES) return fail('That file is too big for Otty. Try one under 25 MB.')
  if (size === 0) return fail('This file looks empty.')

  if (kind === 'image') {
    const img = await loadImage(e.path)
    if (!img) return fail('Otty couldn’t open this picture.')
    e.image = encodeImage(img)
    const thumb = img.resize({ height: 72, quality: 'good' })
    e.meta = { id, name: e.name, kind, thumb: `data:image/jpeg;base64,${thumb.toJPEG(70).toString('base64')}` }
    return { ok: true, file: e.meta }
  }

  const reply = await readInWorker(e.path, e.name, kind)
  if (!reply.ok) return fail(reply.message ?? 'Otty couldn’t read this file. It may be damaged.')
  if (!entries.has(id)) return fail('Removed.') // ✕ was pressed while it was being read
  let doc = reply.result
  if (doc.kind === 'pdf' && doc.ocr) {
    const from = Date.now()
    try {
      doc = await readScans(
        doc,
        process.platform === 'darwin' ? readText : null,
        (done, total) => {
          if (Date.now() - from > 1000) onPage(Math.min(total, done + 1), total)
        },
        () => entries.has(id)
      )
    } catch (err) {
      if (!(err instanceof FileError)) console.error('Could not read scanned pages', err)
      return fail(err instanceof FileError ? err.message : t('Otty couldn’t find words in these pages.'))
    }
    if (!entries.has(id)) return fail('Removed.')
  }
  e.doc = doc
  if ('hiddenLines' in doc) keepHidden(id, doc.hiddenLines)
  e.meta = { id, name: e.name, kind, ...describe(doc) }
  return { ok: true, file: e.meta }
}

/** PNG and JPEG load directly; HEIC, WebP, GIF and TIFF go through macOS `sips` first. */
async function loadImage(path: string): Promise<NativeImage | null> {
  const img = nativeImage.createFromPath(path)
  if (!img.isEmpty()) return img
  if (process.platform !== 'darwin') return null
  const out = join(tmpdir(), `otty-file-${randomUUID()}.jpg`)
  try {
    await run('sips', ['-s', 'format', 'jpeg', path, '--out', out])
    const converted = nativeImage.createFromPath(out)
    return converted.isEmpty() ? null : converted
  } catch {
    return null
  } finally {
    unlink(out).catch(() => {})
  }
}

// --- The file-reader utility process, started on first use.

let worker: UtilityProcess | null = null
const waiting = new Map<number, (r: ReadReply) => void>()
let nextReq = 1

function reader(): UtilityProcess {
  if (worker) return worker
  const w = utilityProcess.fork(join(__dirname, 'fileWorker.js'), [], { serviceName: 'Otty file reader' })
  w.on('message', (r: ReadReply) => {
    waiting.get(r.reqId)?.(r)
    waiting.delete(r.reqId)
  })
  w.on('exit', () => {
    if (worker === w) worker = null
    for (const [reqId, done] of waiting) done({ reqId, ok: false })
    waiting.clear()
  })
  return (worker = w)
}

/** What the chip says about a document: its pages, its language and lines, or its cells. */
export function describe(doc: Extracted): Pick<FileAttachment, 'pages' | 'slides' | 'sheets' | 'lang' | 'lines' | 'cells' | 'hidden'> {
  switch (doc.kind) {
    case 'pdf':
      return { pages: doc.pages.length, ...(doc.hidden ? { hidden: doc.hidden } : {}) }
    case 'pptx':
      return { slides: doc.pages.length, ...(doc.hidden ? { hidden: doc.hidden } : {}) }
    case 'xlsx':
      return { sheets: doc.sheets, ...(doc.hidden ? { hidden: doc.hidden } : {}) }
    case 'code':
      return { lang: doc.lang, lines: doc.text.split('\n').length, ...(doc.hidden ? { hidden: doc.hidden } : {}) }
    case 'notebook':
      return { lang: doc.lang, cells: doc.cells.length, ...(doc.hidden ? { hidden: doc.hidden } : {}) }
    case 'text':
    case 'docx':
    case 'doc':
      return doc.hidden ? { hidden: doc.hidden } : {}
  }
}

export function readInWorker(path: string, name: string, kind: ReadRequest['kind']): Promise<ReadReply> {
  return new Promise((resolve) => {
    const reqId = nextReq++
    const timer = setTimeout(() => {
      waiting.delete(reqId)
      worker?.kill() // a stuck read; the next file starts a fresh reader
      resolve({ reqId, ok: false, message: 'This file is taking too long to read. Try a smaller one.' })
    }, READ_TIMEOUT)
    waiting.set(reqId, (r) => {
      clearTimeout(timer)
      resolve(r)
    })
    reader().postMessage({ reqId, path, name, kind, ui: uiLanguage() } satisfies ReadRequest)
  })
}
