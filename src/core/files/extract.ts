import { execFile } from 'child_process'
import { readFile } from 'fs/promises'
import { basename, extname } from 'path'
import { promisify } from 'util'
import type { FileKind } from '../../shared/types'
import { FileError } from './errors'
import { codeLanguage } from './languages'
import { readNotebook, type NotebookCell } from './notebook'
import { maskSecrets } from '../../shared/secrets'
import { unzip, unzippedSize, type ZipEntry } from './zip'
import { deckParts, workbookParts, type Parts } from './office'
import { isOle, olderFormat } from './ooxml'
import { encodePng, type Raster } from './png'
import { t } from '../../shared/i18n'
import type { Table } from '../../shared/table'

export { FileError }

// Turns a document into plain text. Runs inside the file-reader utility process (see worker.ts),
// so a big PDF never freezes the app. Pictures are read in main instead (image.ts), because
// nativeImage isn't available here. No Electron imports: this runs in tests too.

/** `hidden` counts what `maskSecrets` replaced, for the chip ("Otty hid 2 things…"). */
/** `hiddenLines` are their lines, with each value cut to a hint (D-40): main keeps them in memory, never sends them. */
type Hidden = { hidden?: number; hiddenLines?: string[] }
export type Extracted =
  | ({ kind: 'pdf'; pages: string[]; ocr?: Scan[]; scansLeft?: number; onlyFirst?: boolean } & Hidden)
  | ({ kind: 'pptx' } & Parts)
  | ({ kind: 'xlsx'; sheet: string | null; sheets: number; tables: Table[]; leftOut?: { sheets: number; cells: number } } & Parts)
  | ({ kind: 'docx' | 'doc'; text: string } & Hidden)
  | ({ kind: 'text'; text: string } & Hidden)
  | ({ kind: 'code'; lang: string; text: string } & Hidden)
  | ({ kind: 'notebook'; lang: string; cells: NotebookCell[] } & Hidden)

/** A scanned page's picture, for main to read on the Mac (`scan.ts`). `page` counts from 0. */
export interface Scan {
  page: number
  image: Uint8Array
}

/** Apple's own formats: the app that made them, and what to export instead. */
const IWORK = {
  pages: { app: 'Pages', other: 'Word' },
  numbers: { app: 'Numbers', other: 'Excel' },
  keynote: { app: 'Keynote', other: 'PowerPoint' }
} as const

export const isIwork = (kind: FileKind): kind is keyof typeof IWORK => Object.hasOwn(IWORK, kind)

export const exportLine = (kind: keyof typeof IWORK): string => t('Export it from {app} as a PDF or {other} file, then try again.', IWORK[kind])

/** Plain text: no line numbers. Code is matched by `codeLanguage` first. */
const TEXT_EXT = new Set('txt text md markdown csv tsv log srt vtt'.split(' '))
/** Read by macOS `textutil`, which turns them into plain text. */
const DOC_EXT = new Set(['doc', 'rtf', 'odt', 'wordml'])
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'heif', 'tif', 'tiff', 'bmp'])

/** What kind of file this is, from its name, or null when Otty can't read it. */
export function kindOf(name: string): FileKind | null {
  const ext = extname(name).slice(1).toLowerCase()
  if (ext === 'pdf') return 'pdf'
  if (ext === 'docx') return 'docx'
  // The old `.xls` and `.ppt` are taken so the reader can say what to save them as.
  if (ext === 'xlsx' || ext === 'xls') return 'xlsx'
  if (ext === 'pptx' || ext === 'ppt') return 'pptx'
  if (ext === 'pages' || ext === 'numbers') return ext
  if (ext === 'key') return 'keynote'
  if (ext === 'ipynb') return 'notebook'
  if (DOC_EXT.has(ext)) return 'doc'
  if (IMAGE_EXT.has(ext)) return 'image'
  if (TEXT_EXT.has(ext)) return 'text'
  if (codeLanguage(name)) return 'code'
  return null
}

/** A .docx is a zip; refuse one that would unpack to something enormous. */
const MAX_UNZIPPED = 200 * 1024 * 1024
/** A page with fewer characters than this and a picture on it is a scan. */
const SCAN_CHARS = 20
const MAX_SCANS = 60
const MAX_PIXELS = 20_000_000

/** Masks a document's parts and adds up what was hidden. */
function masked(parts: string[]): { parts: string[] } & Hidden {
  let hidden = 0
  const hiddenLines: string[] = []
  const out = parts.map((p) => {
    const m = maskSecrets(p, { lines: true })
    hidden += m.hidden
    hiddenLines.push(...(m.lines ?? []))
    return m.text
  })
  return { parts: out, ...(hidden ? { hidden, hiddenLines } : {}) }
}

export async function extract(path: string, kind: Exclude<FileKind, 'image'>, name = path): Promise<Extracted> {
  if (kind === 'doc') return wordText(kind, await textutil(path))
  const buf = await readFile(path)
  if (kind === 'pdf') return pdfDoc(buf)
  if (kind === 'docx') return wordText(kind, await docxText(buf))
  if (kind === 'xlsx' || kind === 'pptx') {
    const ext = extname(name).toLowerCase()
    if ((ext === '.xls' || ext === '.ppt') && isOle(buf)) throw olderFormat(`${ext}x`)
    return kind === 'xlsx' ? { kind, ...workbookParts(buf, basename(name)) } : { kind, ...deckParts(buf) }
  }
  if (isIwork(kind)) return iwork(buf, kind)
  if (kind === 'notebook') {
    const nb = readNotebook(decodeText(buf))
    const { parts, ...found } = masked(nb.cells.map((c) => c.text))
    return { kind, lang: nb.lang, cells: nb.cells.map((c, i) => ({ ...c, text: parts[i] })), ...found }
  }
  const { text, hidden, lines } = maskSecrets(decodeText(buf), { lines: true })
  const found = hidden ? { hidden, hiddenLines: lines } : {}
  if (kind === 'code') return { kind, lang: codeLanguage(name) ?? 'Code', text, ...found }
  return { kind: 'text', text, ...found }
}

function wordText(kind: 'doc' | 'docx', text: string): Extracted {
  const { parts, ...found } = masked([text])
  return { kind, text: parts[0], ...found }
}

/** Pages, Numbers and Keynote files carry a preview: a PDF of everything, or else a picture of the first page. */
async function iwork(buf: Buffer, kind: keyof typeof IWORK): Promise<Extracted> {
  let files: Map<string, ZipEntry>
  try {
    files = unzip(buf)
  } catch {
    // A `.key` that isn't a zip is some other kind of key file.
    throw new FileError(kind === 'keynote' ? t('Otty can’t read this kind of file.') : exportLine(kind))
  }
  const pdf = files.get('QuickLook/Preview.pdf')
  if (pdf) return pdfDoc(pdf.read())
  const picture = files.get('preview.jpg') ?? files.get('QuickLook/Preview.jpg')
  if (picture) return { kind: 'pdf', pages: [''], ocr: [{ page: 0, image: picture.read() }], onlyFirst: true }
  throw new FileError(exportLine(kind))
}

const run = promisify(execFile)

/** `.doc`, `.rtf` and `.odt` through macOS's own converter, which never touches the network. */
async function textutil(path: string): Promise<string> {
  if (process.platform !== 'darwin') throw new FileError(t('Otty can only read this kind of document on a Mac.'))
  let out: string
  try {
    ;({ stdout: out } = await run('/usr/bin/textutil', ['-convert', 'txt', '-stdout', '-encoding', 'UTF-8', path], { maxBuffer: 64 * 1024 * 1024 }))
  } catch {
    throw new FileError(t('Otty couldn’t open this document. It may be damaged.'))
  }
  const text = out.replace(/\n{3,}/g, '\n\n').trim()
  if (!text) throw new FileError(t('This document looks empty.'))
  return text
}

const loadPdfjs = () => import('pdfjs-dist/legacy/build/pdf.mjs')
type Pdfjs = Awaited<ReturnType<typeof loadPdfjs>>
type PdfPage = Awaited<ReturnType<Awaited<ReturnType<Pdfjs['getDocument']>['promise']>['getPage']>>

/** The biggest picture on a page as a PNG: a scan is usually one picture per page. */
async function pagePicture(page: PdfPage, OPS: Pdfjs['OPS']): Promise<Buffer | null> {
  const ops = await page.getOperatorList()
  let best: Raster | null = null
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i]
    let image: unknown
    if (fn === OPS.paintInlineImageXObject) image = ops.argsArray[i][0]
    else if (fn === OPS.paintImageXObject) {
      const id = ops.argsArray[i][0] as string
      const store = id.startsWith('g_') ? page.commonObjs : page.objs
      image = await new Promise((done) => store.get(id, done))
    } else continue
    // shortcut: stencil masks (some black-and-white scans) and page rotation are ignored; handle them if scans come up empty.
    const r = image as Raster | null
    if (r?.data && (!best || r.width * r.height > best.width * best.height)) best = r
  }
  return best && encodePng(best)
}

async function pdfDoc(buf: Buffer): Promise<Extracted> {
  const pdfjs = await loadPdfjs()
  // A utility process doesn't look like plain Node to pdfjs, so it would try a Web Worker.
  // Loading the worker module here makes it parse on this thread instead.
  ;(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker ??= await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  // No canvas in Node, so pictures come back as plain pixels.
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0, maxImageSize: MAX_PIXELS, isOffscreenCanvasSupported: false, isImageDecoderSupported: false })
  let doc
  try {
    doc = await task.promise
  } catch (err) {
    if ((err as Error).name === 'PasswordException') throw new FileError(t('This PDF is locked with a password, so Otty can’t open it.'))
    throw new FileError(t('Otty couldn’t open this PDF. It may be damaged.'))
  }
  try {
    const pages: string[] = []
    const ocr: Scan[] = []
    let scansLeft = 0
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      let text = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str + (item.hasEOL ? '\n' : '')
      }
      text = text.replace(/[ \t]+\n/g, '\n').trim()
      pages.push(text)
      if (text.length < SCAN_CHARS) {
        const image = await pagePicture(page, pdfjs.OPS)
        if (image && ocr.length < MAX_SCANS) ocr.push({ page: i - 1, image })
        else if (image) scansLeft++
      }
      page.cleanup()
    }
    if (!ocr.length && !pages.some(Boolean)) throw new FileError(t('Otty couldn’t find words in these pages.'))
    const { parts, ...found } = masked(pages)
    return { kind: 'pdf', pages: parts, ...found, ...(ocr.length ? { ocr } : {}), ...(scansLeft ? { scansLeft } : {}) }
  } finally {
    await task.destroy()
  }
}

async function docxText(buf: Buffer): Promise<string> {
  if (isOle(buf)) throw new FileError(t('This Word document has a password, so Otty can’t open it.'))
  let size: number
  try {
    size = unzippedSize(buf)
  } catch {
    throw new FileError(t('Otty couldn’t open this Word document. It may be damaged.'))
  }
  if (size > MAX_UNZIPPED) throw new FileError(t('This Word document is too big for Otty to read.'))
  const mammoth = (await import('mammoth')).default
  try {
    const { value } = await mammoth.extractRawText({ buffer: buf })
    const text = value.replace(/\n{3,}/g, '\n\n').trim()
    if (!text) throw new FileError(t('This Word document looks empty.'))
    return text
  } catch (err) {
    if (err instanceof FileError) throw err
    throw new FileError(t('Otty couldn’t open this Word document. It may be damaged.'))
  }
}

/** UTF-8 (with or without a BOM). A file with NUL bytes near the start isn't text. */
export function decodeText(buf: Buffer): string {
  if (buf.subarray(0, 8000).includes(0)) throw new FileError(t('This doesn’t look like a text file, so Otty can’t read it.'))
  const text = new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '').trim()
  if (!text) throw new FileError(t('This file looks empty.'))
  return text
}
