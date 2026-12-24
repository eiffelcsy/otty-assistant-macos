import { fileName } from '../exportAll'
import { fileType, textFile } from '../pouch'
import { docStore } from '../docs/hub'
import { toDocx } from '../docs/docx'
import { toPptx } from '../docs/pptx'
import { sheetToXlsx } from '../docs/sheetFile'
import { parseDeck } from '../../shared/docs/deck'
import { parseSheet } from '../../shared/docs/sheet'
import { pebbles } from './brain'

export interface Made {
  name: string
  ext: string
  bytes: Uint8Array | string
}

/** A kept thing as a file's bytes; `drawing` when the shell must draw it from what the window sent. */
export async function kept(id: string, index: number): Promise<(Made & { drawing?: undefined }) | { name: string; ext: 'png' | 'pdf'; drawing: true } | null> {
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
  if (ext === 'png' || ext === 'pdf') return { name: fileName(row.title), ext, drawing: true }
  const bytes = await textFile(row)
  return bytes === null ? null : { name: fileName(row.title), ext, bytes }
}
