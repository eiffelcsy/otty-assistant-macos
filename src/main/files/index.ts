import { BrowserWindow, dialog, nativeImage, utilityProcess, type NativeImage, type UtilityProcess } from 'electron'
import { execFile } from 'child_process'
import { randomUUID } from 'crypto'
import { unlink } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { promisify } from 'util'
import { encodeImage } from '../capture'
import { uiLanguage, t } from '../../shared/i18n'
import type { ReadReply, ReadRequest } from '../../core/files/worker'

// The open panel, pictures, and the process that reads documents. What's inside stays with the brain (`core/brain/files.ts`).

const READ_TIMEOUT = 60_000

const run = promisify(execFile)

export async function pickFiles(win: BrowserWindow | null): Promise<string[]> {
  const options: Electron.OpenDialogOptions = {
    title: t('Attach files'),
    buttonLabel: t('Attach'),
    // No filters: macOS turns each of ~70 extensions into a file type before the panel shows, which made the paperclip
    // feel slow. A file Otty can't read gets a friendly line on its chip (`readFile`) instead of being greyed out.
    properties: ['openFile', 'multiSelections']
  }
  const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options))
  return canceled ? [] : filePaths
}

/** A picture file as the model gets it, with its chip's thumbnail. Null if it can't be opened. */
export async function picture(path: string) {
  const img = await loadImage(path)
  if (!img) return null
  const thumb = img.resize({ height: 72, quality: 'good' })
  return { image: encodeImage(img), thumb: `data:image/jpeg;base64,${thumb.toJPEG(70).toString('base64')}` }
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

export function readInWorker(path: string, name: string, kind: ReadRequest['kind']): Promise<ReadReply> {
  return new Promise((resolve) => {
    const reqId = nextReq++
    const timer = setTimeout(() => {
      waiting.delete(reqId)
      worker?.kill() // a stuck read; the next file starts a fresh reader
      resolve({ reqId, ok: false, message: t('This file is taking too long to read. Try a smaller one.') })
    }, READ_TIMEOUT)
    waiting.set(reqId, (r) => {
      clearTimeout(timer)
      resolve(r)
    })
    reader().postMessage({ reqId, path, name, kind, ui: uiLanguage() } satisfies ReadRequest)
  })
}
