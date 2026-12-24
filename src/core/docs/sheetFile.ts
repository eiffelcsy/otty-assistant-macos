import { colName, MAX_COL, MAX_ROW, parseRef, refName, supported, CellError, toSerial } from '../../shared/docs/formula'
import { calculate, extent, MAX_CELLS, MAX_SHEETS, sheetName, writeSheet, type Cell, type Format, type Sheet, type SheetContent } from '../../shared/docs/sheet'
import { writeXlsx, type XBook, type XCell } from '../files/xlsx'

// Sheets in and out of .xlsx (D-118c).

/** Excel's newer functions, which a file has to name in full. */
const NEWER = /\b(XLOOKUP|IFS|CONCAT|TEXTJOIN)\(/gi

const CODES: Partial<Record<Format, string>> = { int: '#,##0', num2: '#,##0.00', percent: '0%', money: '"$"#,##0.00', date: 'yyyy-mm-dd', text: '@' }

function formatOf(code: string): Format | undefined {
  const plain = code.replace(/^b:/, '')
  if (!plain) return undefined
  if (plain === '@') return 'text'
  if (plain.includes('%')) return 'percent'
  if (/[$€£¥]/.test(plain)) return 'money'
  if (/0\.0/.test(plain)) return 'num2'
  if (/[#0]/.test(plain)) return 'int'
  return undefined
}

function cellFrom(c: XCell): Cell | null {
  const out: Cell = {}
  if (c.f && c.f.length < 2000) out.f = `=${c.f.replace(/^=/, '')}`
  if (c.fmt?.startsWith('b:')) out.b = true
  const fmt = formatOf(c.fmt ?? '')
  if (fmt) out.fmt = fmt
  if (c.type === 'date' && typeof c.v === 'string') {
    const at = /^(\d{4})-(\d\d)-(\d\d)/.exec(c.v)
    if (at) [out.v, out.fmt] = [toSerial(+at[1], +at[2], +at[3]), 'date']
    else out.v = c.v
  } else if (c.v !== null && c.v !== '') out.v = typeof c.v === 'string' ? c.v.slice(0, 5000) : c.v
  // Kept only where Otty can't work the formula out.
  if (out.f && supported(out.f)) delete out.v
  return out.v !== undefined || out.f || out.b || out.fmt ? out : null
}

/** A workbook's visible sheets as one of Otty's, or null when it's past what a sheet can hold. */
export function sheetFromBook(book: XBook): string | null {
  const shown = book.sheets.filter((s) => !s.hidden)
  if (!shown.length || shown.length > MAX_SHEETS || book.leftOut?.cells) return null
  let count = 0
  const sheets: Sheet[] = []
  for (const s of shown) {
    const sheet: Sheet = { name: sheetName(s.name, sheets.map((x) => x.name)), cells: {}, widths: {} }
    for (const [r, row] of s.rows.entries())
      for (const [c, value] of row.entries()) {
        const cell = cellFrom(value)
        if (!cell) continue
        if (r >= MAX_ROW || c >= MAX_COL || ++count > MAX_CELLS) return null
        sheet.cells[refName(r, c)] = cell
      }
    s.widths.slice(0, MAX_COL).forEach((w, i) => w && (sheet.widths[colName(i)] = Math.round(Math.min(600, Math.max(32, w * 7 + 5)))))
    if (s.frozen?.rows) sheet.frozen = 1
    sheets.push(sheet)
  }
  return writeSheet({ sheets })
}

export function sheetToXlsx(content: SheetContent): Uint8Array {
  const calc = calculate(content)
  return writeXlsx({
    dates1904: false,
    sheets: content.sheets.map((s, i) => {
      const { rows, cols } = extent(s)
      const out: XCell[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, (): XCell => ({ v: null, type: 'empty' })))
      for (const [ref, cell] of Object.entries(s.cells)) {
        const at = parseRef(ref)!
        const v = calc.value(i, at.row, at.col)
        const code = (cell.fmt && CODES[cell.fmt]) || ''
        const fmt = cell.b ? `b:${code}` : code
        // Only formulas Otty knows go out live: anything else could reach outside when Excel opens it.
        const f = cell.f && supported(cell.f) ? cell.f.slice(1).replace(NEWER, '_xlfn.$1(') : undefined
        out[at.row][at.col] = {
          ...(v instanceof CellError ? { v: v.code, type: 'error' } : { v, type: v === null ? 'empty' : typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'bool' : 'text' }),
          ...(f ? { f } : {}),
          ...(fmt ? { fmt } : {})
        }
      }
      const widths = Array.from({ length: MAX_COL }, (_, c) => (s.widths[colName(c)] ? Math.round((s.widths[colName(c)] / 7) * 100) / 100 : null))
      while (widths.length && widths.at(-1) === null) widths.pop()
      return { name: s.name, hidden: false, rows: out, merges: [], widths, ...(s.frozen ? { frozen: { rows: 1, cols: 0 } } : {}) }
    })
  })
}
