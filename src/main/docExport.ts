import { t } from '../shared/i18n'
import { app, clipboard, ClipboardItem, dialog, type BrowserWindow } from 'electron'
import { writeFile } from 'fs/promises'
import { join } from 'path'
import type { DocExportKind, DocExtras, DocView, DrawingResult } from '../shared/types'
import { richFormats } from '../core/copyFormats'
import { toDocx, type Picture } from '../core/docs/docx'
import { toPptx } from '../core/docs/pptx'
import { parseDeck } from '../shared/docs/deck'
import { sheetToXlsx } from '../core/docs/sheetFile'
import { parseSheet, shownRows, toCsv } from '../shared/docs/sheet'
import { exportDrawing, png, validExport } from './draw'

// A document leaving Otty (D-118): Word, PDF, Markdown or the clipboard. The user's click and the save panel are the OK.

async function pictures(raw: DocExtras['pictures']): Promise<(Picture | null)[]> {
  const out: (Picture | null)[] = []
  for (const p of Array.isArray(raw) ? raw.slice(0, 50) : []) {
    const d = validExport(p)
    out.push(d?.kind === 'picture' ? { png: await png(d), width: d.width, height: d.height } : null)
  }
  return out
}

export async function save(parent: BrowserWindow | null, name: string, ext: string, kind: string, bytes: () => Promise<Uint8Array | string>, saved: (path: string) => void): Promise<DrawingResult> {
  const options: Electron.SaveDialogOptions = { defaultPath: join(app.getPath('downloads'), `${name}.${ext}`), filters: [{ name: kind, extensions: [ext] }] }
  const { canceled, filePath } = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  if (canceled || !filePath) return 'cancelled'
  await writeFile(filePath, await bytes())
  saved(filePath)
  return 'saved'
}

export async function exportDoc({ doc, body }: DocView, how: DocExportKind, extras: DocExtras, parent: BrowserWindow | null, saved: (path: string) => void): Promise<DrawingResult> {
  const name = doc.title.replace(/[/\\:]/g, ' ').replace(/^\.+/, '').slice(0, 80).trim() || t('Document')
  try {
    if (doc.kind === 'sheet' && how !== 'pdf') {
      const content = parseSheet(body)
      const at = Math.min(Math.max(0, Math.trunc(Number(extras.sheet) || 0)), content.sheets.length - 1)
      if (how === 'xlsx') return await save(parent, name, 'xlsx', 'Excel', async () => sheetToXlsx(content), saved)
      if (how === 'csv') return await save(parent, name, 'csv', 'CSV', async () => `\uFEFF${toCsv(content, at)}\n`, saved)
      // Copy: as a spreadsheet takes it, the sheet on show.
      const text = shownRows(content, at)
        .map((r) => r.map((c) => (/^[=+@]|^-(?![\d$.])/.test(c) ? `'${c}` : c).replace(/[\t\n]+/g, ' ')).join('\t'))
        .join('\n')
      await clipboard.write([new ClipboardItem({ 'text/plain': text })])
      return 'copied'
    }
    if (how === 'copy') {
      const { text, html } = richFormats(body)
      await clipboard.write([new ClipboardItem({ 'text/plain': text, 'text/html': html })])
      return 'copied'
    }
    if (how === 'pptx') return await save(parent, name, 'pptx', 'PowerPoint', async () => toPptx(parseDeck(body), await pictures(extras.pictures)), saved)
    if (how === 'pdf') return await exportDrawing({ kind: doc.kind === 'slides' ? 'slides' : 'doc', html: extras.html ?? '', name }, 'pdf', parent, saved)
    if (how === 'md') return await save(parent, name, 'md', 'Markdown', async () => `${body}\n`, saved)
    return await save(parent, name, 'docx', 'Word', async () => toDocx(body, await pictures(extras.pictures)), saved)
  } catch (err) {
    console.error('Could not save a document', err)
    return 'failed'
  }
}
