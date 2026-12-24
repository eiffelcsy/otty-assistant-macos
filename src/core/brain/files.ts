import { stat } from 'fs/promises'
import type { AttachResult, FileAttachment } from '../../shared/types'
import { exportLine, isIwork, kindOf, type Extracted } from '../files/extract'
import { readScans } from '../files/scan'
import { FileError } from '../files/errors'
import { t } from '../../shared/i18n'
import { keepHidden } from '../hiddenLines'
import { entries } from '../files/registry'
import { shell } from './shell'

// Reading what the user attached. The brain keeps what's inside; the shell opens the panel and runs the reader.

const MAX_BYTES = 25 * 1024 * 1024

const fail = (message: string): AttachResult => ({ ok: false, message })

/** `onPage` hears how far a slow read of scanned pages has got. */
export async function readFile(id: string, onPage: (page: number, total: number) => void = () => {}): Promise<AttachResult> {
  const e = entries.get(id)
  if (!e) return fail(t('Otty lost track of this file. Add it again.'))
  if (e.meta) return { ok: true, file: e.meta }

  const kind = kindOf(e.name)
  if (!kind) return fail(t('Otty can’t read this kind of file yet. Try a PDF, a Word document, a picture, a text file or code.'))
  let size: number
  try {
    const s = await stat(e.path)
    if (!s.isFile() && isIwork(kind)) return fail(exportLine(kind))
    if (!s.isFile()) return fail(t('That’s a folder. Pick the files inside it instead.'))
    size = s.size
  } catch {
    return fail(t('Otty couldn’t find this file. It may have been moved.'))
  }
  if (size > MAX_BYTES) return fail(t('That file is too big for Otty. Try one under 25 MB.'))
  if (size === 0) return fail(t('This file looks empty.'))

  if (kind === 'image') {
    const picture = await shell().files.picture(e.path)
    if (!picture) return fail(t('Otty couldn’t open this picture.'))
    e.image = picture.image
    e.meta = { id, name: e.name, kind, thumb: picture.thumb }
    return { ok: true, file: e.meta }
  }

  const reply = await shell().files.read(e.path, e.name, kind)
  if (!reply.ok) return fail(reply.message ?? t('Otty couldn’t read this file. It may be damaged.'))
  if (!entries.has(id)) return fail('Removed.') // ✕ was pressed while it was being read
  let doc = reply.result
  if (doc.kind === 'pdf' && doc.ocr) {
    const from = Date.now()
    try {
      doc = await readScans(
        doc,
        shell().info.platform === 'darwin' ? (bytes) => shell().files.ocr(bytes) : null,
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
