import { t } from '../../shared/i18n'
import type { DocRef } from '../../shared/types'
import { CellError, parseRef, refName } from '../../shared/docs/formula'
import { calculate, display, extent, flagUnknown, parseSheet, proposedContent, writeSheet, type SheetContent } from '../../shared/docs/sheet'
import type { Table } from '../../shared/table'
import { MAX_ROWS } from '../../shared/table'
import type { DocStore } from '../docs/store'
import { text, type ToolOutcome } from '../tools'

// A chat and its sheets (D-118c): the model gives formulas and copied values, and code works everything out.

/** Every number the user's own words, tables and files hold in this chat. */
export type Known = () => Set<number>

const bad = (result: string): ToolOutcome => ({ result, status: 'error' })

/** The sheet as the model gets it: the same JSON it sends back, with what each formula comes to. */
export function sheetNote(content: string, long: boolean): string {
  const sheet = parseSheet(content)
  const calc = calculate(sheet)
  return JSON.stringify({
    sheets: sheet.sheets.map((s, i) => ({
      ...s,
      cells: Object.fromEntries(
        Object.entries(s.cells)
          .slice(0, long ? 200 : undefined)
          .map(([ref, { x: _x, ...cell }]) => {
            const at = parseRef(ref)!
            return [ref, cell.f ? { ...cell, value: shown(calc.value(i, at.row, at.col)) } : cell]
          })
      )
    }))
  })
}

const shown = (v: unknown) => (v instanceof CellError ? v.code : v)

/** Each sheet of a document as a table, so it can be charted and worked on like an attached one (D-35, D-119). */
export function sheetTables(title: string, content: string): Table[] {
  const sheet = parseSheet(content)
  const calc = calculate(sheet)
  return sheet.sheets.flatMap((s, i) => {
    const { rows, cols } = extent(s)
    const all = Array.from({ length: Math.min(rows, MAX_ROWS) }, (_, r) =>
      Array.from({ length: cols }, (_, c) => {
        const v = calc.value(i, r, c)
        return typeof v === 'number' && s.cells[refName(r, c)]?.fmt !== 'date' ? String(v) : display(v, s.cells[refName(r, c)]?.fmt)
      })
    ).filter((r) => r.some(Boolean))
    if (all.length < 2 || !cols) return []
    const source = sheet.sheets.length > 1 ? `${title || 'Sheet'} (${s.name})` : title || 'Sheet'
    return [{ source, columns: all[0].map((c, n) => c || `Column ${n + 1}`), rows: all.slice(1) }]
  })
}

/** What the changed cells come to, for the model to speak about. */
function results(next: SheetContent, before: SheetContent | null): string {
  const calc = calculate(next)
  const lines: string[] = []
  next.sheets.forEach((s, i) => {
    const old = before?.sheets.find((o) => o.name === s.name)
    for (const [ref, cell] of Object.entries(s.cells)) {
      const was = old?.cells[ref]
      if (!cell.f && (before === null || (was && was.v === cell.v && !was.f))) continue
      const at = parseRef(ref)!
      lines.push(`${next.sheets.length > 1 ? `${s.name}!` : ''}${ref} = ${display(calc.value(i, at.row, at.col), cell.fmt)}`)
    }
  })
  return lines.length ? `\nWorked out by Otty:\n${lines.slice(0, 60).join('\n')}` : ''
}

const flaggedLine = (refs: string[]): string =>
  refs.length ? `\nThese cells hold numbers that aren’t in the user’s data, and are marked for them: ${refs.slice(0, 30).join(', ')}. Say so in one line, or use a formula or the user’s own number.` : ''

export function proposeSheet(
  { store, chatId, say, known, seen }: { store: DocStore; chatId: string; say: (ref: DocRef) => void; known: Known; seen: { id: string; content: string; version: number } | null },
  args: Record<string, unknown>
): ToolOutcome {
  const next = proposedContent(text(args, 'content'))
  if (!next) return bad('That isn’t a sheet Otty can read, or it’s too big: at most 10 sheets, 1,000 rows and 52 columns. Send JSON or CSV.')
  const id = text(args, 'id')
  const doc = id ? store.doc(id) : undefined
  if (id && (!doc || doc.chatId !== chatId || doc.kind !== 'sheet')) return bad('That sheet isn’t open in this chat.')
  const before = id ? parseSheet(seen?.id === id ? seen.content : (store.get(id)?.body ?? '')) : null
  // CSV is one sheet with no name, formats or bold: it stands for the first sheet, and the others stay.
  if (before && !text(args, 'content').trim().replace(/^```\w*\n/, '').startsWith('{')) {
    const [first, ...rest] = before.sheets
    const cells = next.sheets[0].cells
    for (const [ref, cell] of Object.entries(cells)) {
      const was = first.cells[ref]
      if (was?.fmt) cell.fmt ??= was.fmt
      if (was?.b) cell.b = true
    }
    next.sheets = [{ ...first, cells }, ...rest]
  }
  // What the model didn't say about columns and the frozen row stays as it was.
  for (const s of next.sheets) {
    const old = before?.sheets.find((o) => o.name === s.name)
    if (!old) continue
    s.widths = { ...old.widths, ...s.widths }
    if (old.frozen) s.frozen = 1
    for (const [ref, cell] of Object.entries(s.cells)) {
      const was = old.cells[ref]
      // A formula Otty can't work out keeps the last value it had.
      if (cell.f && cell.f === was?.f && cell.v === undefined && was.v !== undefined) cell.v = was.v
    }
  }
  const flagged = flagUnknown(next, before, known())
  const content = writeSheet(next)
  if (!doc) {
    const title = text(args, 'title').trim() || 'Sheet'
    const made = store.create({ kind: 'sheet', title, content, madeBy: 'otty', chatId })
    if (!made) return bad('That sheet is too big to keep.')
    say({ id: made.id, title: made.title, kind: 'sheet' })
    return { result: `Made “${made.title}”.${results(next, null)}${flaggedLine(flagged)}`, status: 'done', undo: { ref: made.id, label: t('Remove “{title}”', { title: made.title }) } }
  }
  const n = store.propose(doc.id, content, text(args, 'note'), seen?.id === doc.id ? seen.version : undefined)
  if (n === undefined) return bad('Nothing is different from the sheet as it is.')
  say({ id: doc.id, title: doc.title, kind: 'sheet', proposal: n })
  return {
    result: `Changes to “${doc.title}” shown to the user as changes to accept.${results(next, before)}${flaggedLine(flagged)}`,
    status: 'done',
    undo: { ref: `${doc.id}:${n}`, label: t('Leave out the changes to “{title}”', { title: doc.title }) }
  }
}
