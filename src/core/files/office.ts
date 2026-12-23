import type { Table } from '../../shared/table'
import { MAX_ROWS } from '../../shared/table'
import { maskSecrets } from '../../shared/secrets'
import { colName, readXlsx, type XCell, type XSheet } from './xlsx'
import { markdownTable, readPptx } from './pptx'
import { sheetFromBook } from '../docs/sheetFile'

// Workbooks and decks as the model sees them: a few labelled parts ("pages"), each with a title for the outline.
// Secrets are masked here, in the file reader.

/** Rows of a sheet in one part. */
const ROWS = 100

export interface Parts {
  pages: string[]
  titles: string[]
  hidden?: number
  hiddenLines?: string[]
}

function masker() {
  let hidden = 0
  const lines: string[] = []
  return {
    mask: (text: string): string => {
      const m = maskSecrets(text, { lines: true })
      hidden += m.hidden
      lines.push(...(m.lines ?? []))
      return m.text
    },
    found: (): { hidden?: number; hiddenLines?: string[] } => (hidden ? { hidden, hiddenLines: lines } : {})
  }
}

const shown = (c: XCell): string => (c.v === null ? '' : String(c.v))
const described = (c: XCell): string => (c.f ? `=${c.f}${c.v === null ? '' : ` → ${c.v}`}` : shown(c))

/** The sheet as a table for `make_chart`: its first filled row names the columns. */
function tableOf(rows: XCell[][], source: string): Table | null {
  const filled = rows.filter((r) => r.some((c) => c.v !== null))
  const width = Math.min(100, Math.max(0, ...filled.map((r) => r.length)))
  if (filled.length < 3 || !width) return null
  const line = (r: XCell[]) => Array.from({ length: width }, (_, i) => (r[i] ? shown(r[i]) : ''))
  return { source, columns: line(filled[0]).map((c, i) => c || `Column ${i + 1}`), rows: filled.slice(1, MAX_ROWS + 1).map(line) }
}

export function workbookParts(bytes: Uint8Array, file: string): Parts & { sheet: string | null; sheets: number; tables: Table[]; leftOut?: { sheets: number; cells: number } } {
  const book = readXlsx(bytes)
  const { mask, found } = masker()
  const pages: string[] = []
  const titles: string[] = []
  const tables: Table[] = []
  const visible = book.sheets.filter((s) => !s.hidden).length
  const add = (title: string, page: string) => {
    titles.push(title)
    pages.push(mask(page))
  }
  const clean = (c: XCell): XCell => ({ ...c, ...(typeof c.v === 'string' ? { v: maskSecrets(c.v).text } : {}), ...(c.f ? { f: maskSecrets(c.f).text } : {}) })
  const sheet = sheetFromBook({ ...book, sheets: book.sheets.map((s) => ({ ...s, name: maskSecrets(s.name).text, rows: s.rows.map((r) => r.map(clean)) })) })
  book.sheets.forEach((sheet: XSheet) => {
    const name = mask(sheet.name)
    if (sheet.hidden) return add(`Sheet "${name}" (hidden)`, `### Sheet "${name}" (hidden, not sent)`)
    const rows = sheet.rows.map((r) => r.map((c): XCell => ({ ...c, ...(typeof c.v === 'string' ? { v: mask(c.v) } : {}), ...(c.f ? { f: mask(c.f) } : {}) })))
    const width = rows.reduce((n, r) => Math.max(n, r.length), 0)
    if (!width) return add(`Sheet "${name}"`, `### Sheet "${name}" (empty)`)
    const table = tableOf(rows, visible > 1 ? `${file} (${name})` : file)
    if (table) tables.push(table)
    const header = ['', ...Array.from({ length: width }, (_, i) => colName(i))]
    for (let from = 0; from < rows.length; from += ROWS) {
      const body = rows.slice(from, from + ROWS).flatMap((r, i) => (r.some((c) => c.v !== null || c.f) ? [[String(from + i + 1), ...r.map(described)]] : []))
      const to = Math.min(rows.length, from + ROWS)
      add(`Sheet "${name}"`, `### Sheet "${name}" (rows ${from + 1}–${to} of ${rows.length}, columns A–${colName(width - 1)})\n${markdownTable([header, ...body])}`)
    }
  })
  return { pages, titles, sheet, sheets: book.sheets.length, tables: tables.slice(0, 5), ...found(), ...(book.leftOut ? { leftOut: book.leftOut } : {}) }
}

export function deckParts(bytes: Uint8Array): Parts {
  const { mask, found } = masker()
  const slides = readPptx(bytes)
  const titles: string[] = []
  const pages = slides.map((s, i) => {
    const title = mask(s.title)
    titles.push(title)
    const head = `## Slide ${i + 1}${title ? `: ${title}` : ''}`
    if (s.hidden) return `${head} (hidden, not sent)`
    return mask([head, ...s.body, ...(s.notes.trim() ? [`Notes: ${s.notes}`] : [])].join('\n'))
  })
  return { pages, titles, ...found() }
}
