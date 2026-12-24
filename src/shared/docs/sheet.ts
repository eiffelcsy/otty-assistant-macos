// Otty sheets (D-118c): the one string a sheet document is, what its formulas come to, and every edit made to it.
// Pure, so main and the window agree. `parseSheet` never throws: whatever it's given becomes a sheet.
import type { Change } from './blocks'
import {
  CellError,
  colName,
  evaluateFormula,
  formatNumber,
  fromSerial,
  literalsIn,
  MAX_COL,
  MAX_ROW,
  moveRefs,
  parseRef,
  refName,
  renameSheetIn,
  shiftFormula,
  supported,
  textNumber,
  type Grid,
  type Value
} from './formula'

export const FORMATS = ['general', 'int', 'num2', 'percent', 'money', 'date', 'text'] as const
export type Format = (typeof FORMATS)[number]

export interface Cell {
  /** The value, or for a formula Otty can't work out, the last one it had. */
  v?: string | number | boolean
  f?: string
  fmt?: Format
  b?: true
  /** A number that isn't from the user's data: only code sets it, and editing the cell drops it. */
  x?: true
}
export interface Sheet {
  name: string
  cells: Record<string, Cell>
  /** Pixels, by column letter. */
  widths: Record<string, number>
  frozen?: 1
}
export interface SheetContent {
  sheets: Sheet[]
}

export const MAX_SHEETS = 10
export const MAX_CELLS = 20_000
const MAX_TEXT = 5000

const emptySheet = (name = 'Sheet1'): Sheet => ({ name, cells: {}, widths: {} })
export const emptyContent = (): SheetContent => ({ sheets: [emptySheet()] })

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

export function sheetName(raw: unknown, taken: string[]): string {
  const base = (typeof raw === 'string' ? raw : '').replace(/[[\]:*?/\\|!]/g, ' ').replace(/^'+|'+$/g, '').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet1'
  const used = new Set(taken.map((n) => n.toLowerCase()))
  let name = base
  for (let n = 2; used.has(name.toLowerCase()); n++) name = base === 'Sheet1' ? `Sheet${n}` : `${base.slice(0, 27)} (${n})`
  return name
}

function cleanCell(raw: unknown): Cell | null {
  const x = record(raw)
  const cell: Cell = {}
  const { v, f } = x
  if (typeof f === 'string' && f.trim()) cell.f = `=${f.trim().replace(/^=/, '')}`.slice(0, 2001)
  if (FORMATS.includes(x.fmt as Format) && x.fmt !== 'general') cell.fmt = x.fmt as Format
  if (typeof v === 'number' && Number.isFinite(v)) cell.v = v
  else if (typeof v === 'boolean') cell.v = v
  else if (typeof v === 'string' && v !== '') cell.v = v.slice(0, MAX_TEXT)
  if (x.b === true) cell.b = true
  if (x.x === true) cell.x = true
  return cell.v !== undefined || cell.f || cell.fmt || cell.b ? cell : null
}

/** Cells in reading order, so the same sheet is always the same string. */
const ordered = (cells: Record<string, Cell>): Record<string, Cell> =>
  Object.fromEntries(
    Object.entries(cells)
      .map(([ref, cell]) => ({ ref, cell, at: parseRef(ref)! }))
      .sort((a, b) => a.at.row - b.at.row || a.at.col - b.at.col)
      .map(({ ref, cell }) => [ref, cell])
  )

export function parseSheet(raw: string): SheetContent {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return emptyContent()
  }
  const list = record(data).sheets
  let count = 0
  const sheets: Sheet[] = []
  for (const item of Array.isArray(list) ? list.slice(0, MAX_SHEETS) : []) {
    const s = record(item)
    const sheet = emptySheet(sheetName(s.name, sheets.map((x) => x.name)))
    for (const [ref, value] of Object.entries(record(s.cells))) {
      const cell = parseRef(ref) && count < MAX_CELLS ? cleanCell(value) : null
      if (!cell) continue
      sheet.cells[ref] = cell
      count++
    }
    sheet.cells = ordered(sheet.cells)
    for (const [col, px] of Object.entries(record(s.widths))) if (parseRef(`${col}1`) && typeof px === 'number' && px > 0) sheet.widths[col] = Math.round(Math.min(600, Math.max(32, px)))
    if (s.frozen) sheet.frozen = 1
    sheets.push(sheet)
  }
  return sheets.length ? { sheets } : emptyContent()
}

export const writeSheet = (content: SheetContent): string => JSON.stringify({ sheets: content.sheets.map((s) => ({ ...s, cells: ordered(s.cells) })) })

// --- CSV and TSV

/** Rows of a CSV or TSV, blank ones kept. The separator is the one the first line has most of. */
export function csvRows(text: string, sep?: string): string[][] {
  const source = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '')
  if (!source) return []
  const first = source.split('\n', 1)[0].replace(/"[^"]*"/g, '')
  const by = sep ?? ['\t', ',', ';'].reduce((best, s) => (first.split(s).length > first.split(best).length ? s : best), ',')
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (source[i + 1] === '"') cell += source[++i]
      else quoted = false
    } else if (ch === '"' && !cell) quoted = true
    else if (ch === by || ch === '\n') {
      rows[rows.length - 1].push(cell)
      cell = ''
      if (ch === '\n') rows.push([])
    } else cell += ch
  }
  rows[rows.length - 1].push(cell)
  return rows
}

/** What a typed or imported string becomes. `old` keeps its format and bold. */
export function cellFromInput(input: string, old?: Cell): Cell | null {
  const keep: Cell = { ...(old?.fmt ? { fmt: old.fmt } : {}), ...(old?.b ? { b: true } : {}) }
  const bare = keep.fmt || keep.b ? keep : null
  if (input === '') return bare
  if (input.startsWith("'")) return { ...keep, v: input.slice(1, MAX_TEXT + 1) }
  if (keep.fmt === 'text') return { ...keep, v: input.slice(0, MAX_TEXT) }
  if (input.startsWith('=') && input.length > 1) return { ...keep, f: input.slice(0, 2001) }
  if (/^(true|false)$/i.test(input)) return { ...keep, v: /^true$/i.test(input) }
  // A leading zero is a code (a postcode, a phone number), not a number.
  const n = /^\s*[-+]?0\d/.test(input) && !/^\s*\d{4}-/.test(input) ? null : textNumber(input)
  if (n === null) return { ...keep, v: input.slice(0, MAX_TEXT) }
  const t = input.trim()
  const fmt: Format | undefined = keep.fmt ?? (t.endsWith('%') ? 'percent' : /^[-+]?(HK\$|US\$|[$€£¥])/.test(t) ? 'money' : /^\d{4}-\d/.test(t) ? 'date' : undefined)
  return { ...keep, v: n, ...(fmt ? { fmt } : {}) }
}

/** A sheet from CSV text. A formula Otty can't work out stays as the words it was. */
export function sheetFromCsv(text: string, name = 'Sheet1'): SheetContent | 'big' {
  const rows = csvRows(text)
  if (rows.length > MAX_ROW || rows.some((r) => r.length > MAX_COL)) return 'big'
  const sheet = emptySheet(sheetName(name, []))
  let count = 0
  rows.forEach((row, r) =>
    row.forEach((value, c) => {
      const cell = cellFromInput(value.startsWith('=') && !supported(value) ? `'${value}` : value)
      if (!cell) return
      sheet.cells[refName(r, c)] = cell
      count++
    })
  )
  return count > MAX_CELLS ? 'big' : { sheets: [sheet] }
}

/** What the model's edit_document may give: the JSON, or CSV. Its `x` marks are never taken. */
export function proposedContent(raw: string): SheetContent | null {
  const text = raw.trim().replace(/^```\w*\n([^]*?)\n```$/, '$1')
  if (!text.startsWith('{')) {
    const made = sheetFromCsv(text)
    return made === 'big' ? null : made
  }
  const content = parseSheet(text)
  for (const s of content.sheets)
    for (const c of Object.values(s.cells)) {
      delete c.x
      // The model often writes a formula or a date as a plain value.
      if (typeof c.v !== 'string' || c.f || c.fmt === 'text') continue
      if (c.v.startsWith('=') && c.v.length > 1) [c.f, c.v] = [c.v.slice(0, 2001), undefined]
      else if (/^\d{4}-\d\d-\d\d$/.test(c.v)) [c.v, c.fmt] = [textNumber(c.v) ?? c.v, 'date']
    }
  return content.sheets.some((s) => Object.keys(s.cells).length) ? content : null
}

// --- Working it out

export interface Calc {
  value(sheet: number, row: number, col: number): Value
}

class Wanted {
  constructor(public key: number) {}
}

const SPAN = MAX_ROW * MAX_COL

export function calculate(content: SheetContent, now = Date.now()): Calc {
  const cells = new Map<number, Cell>()
  const size = content.sheets.map((s, i) => {
    let rows = 0
    let cols = 0
    for (const [ref, cell] of Object.entries(s.cells)) {
      const at = parseRef(ref)!
      cells.set(i * SPAN + at.row * MAX_COL + at.col, cell)
      rows = Math.max(rows, at.row + 1)
      cols = Math.max(cols, at.col + 1)
    }
    return { rows, cols }
  })
  const done = new Map<number, Value>()
  const busy = new Set<number>()
  const grid: Grid = {
    names: content.sheets.map((s) => s.name),
    size,
    value: (sheet, row, col) => read(sheet * SPAN + row * MAX_COL + col)
  }
  function read(key: number): Value {
    const cell = cells.get(key)
    if (!cell?.f) return cell?.v ?? null
    const known = done.get(key)
    if (known !== undefined) return known
    if (busy.has(key)) return new CellError('#CIRC!')
    // A long chain is worked from its far end, so it can't run the stack out.
    if (busy.size > 200) throw new Wanted(key)
    busy.add(key)
    try {
      const value = cell.v !== undefined && !supported(cell.f) ? cell.v : evaluateFormula(cell.f, grid, Math.floor(key / SPAN), now)
      done.set(key, value)
      return value
    } finally {
      busy.delete(key)
    }
  }
  for (const [first, cell] of cells) {
    if (!cell.f) continue
    const stack = [first]
    const waiting = new Set(stack)
    while (stack.length) {
      try {
        read(stack[stack.length - 1])
        waiting.delete(stack.pop()!)
      } catch (err) {
        if (!(err instanceof Wanted)) throw err
        if (waiting.has(err.key)) done.set(err.key, new CellError('#CIRC!'))
        else {
          stack.push(err.key)
          waiting.add(err.key)
        }
      }
    }
  }
  return { value: (sheet, row, col) => grid.value(sheet, row, col) }
}

export function display(value: Value, fmt: Format = 'general'): string {
  if (value === null) return ''
  if (value instanceof CellError) return value.code
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'string') return value
  if (fmt === 'int') return formatNumber(value, '#,##0')
  if (fmt === 'num2') return formatNumber(value, '#,##0.00')
  if (fmt === 'money') return formatNumber(value, '$#,##0.00')
  if (fmt === 'percent') return `${Number((value * 100).toFixed(2))}%`
  if (fmt === 'date' && value >= 0 && value <= 2_958_465) return formatNumber(value, 'yyyy-mm-dd')
  return String(Number(value.toPrecision(15)))
}

/** The words to start editing a cell with. */
export function editText(cell: Cell | undefined): string {
  if (!cell) return ''
  if (cell.f) return cell.f
  if (typeof cell.v === 'number') {
    if (cell.fmt === 'percent') return `${Number((cell.v * 100).toPrecision(15))}%`
    if (cell.fmt === 'date') {
      const d = fromSerial(cell.v)
      return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`
    }
  }
  if (typeof cell.v === 'boolean') return cell.v ? 'TRUE' : 'FALSE'
  const s = String(cell.v ?? '')
  // A word that reads as a number or a formula keeps its quote mark, so editing doesn't change what it is.
  return typeof cell.v === 'string' && cell.fmt !== 'text' && (s.startsWith('=') || s.startsWith("'") || textNumber(s) !== null) ? `'${s}` : s
}

/** How far a sheet's cells go. */
export function extent(sheet: Sheet): { rows: number; cols: number } {
  let rows = 0
  let cols = 0
  for (const ref of Object.keys(sheet.cells)) {
    const at = parseRef(ref)!
    rows = Math.max(rows, at.row + 1)
    cols = Math.max(cols, at.col + 1)
  }
  return { rows, cols }
}

/** A sheet's cells as words, row by row, out to its last filled one. */
export function shownRows(content: SheetContent, index: number, calc = calculate(content)): string[][] {
  const sheet = content.sheets[index]
  const { rows, cols } = extent(sheet)
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => display(calc.value(index, r, c), sheet.cells[refName(r, c)]?.fmt)))
}

/** A text cell a spreadsheet would run as a formula gets a quote mark first. */
export function toCsv(content: SheetContent, index: number): string {
  const calc = calculate(content)
  return shownRows(content, index, calc)
    .map((row, r) =>
      row
        .map((shown, c) => {
          const raw = calc.value(index, r, c)
          // Numbers go out unformatted, so the next spreadsheet reads them as numbers.
          let s = typeof raw === 'number' && content.sheets[index].cells[refName(r, c)]?.fmt !== 'date' ? String(raw) : shown
          if (typeof raw === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(',')
    )
    .join('\n')
}

export function sheetPreview(raw: string): string {
  const content = parseSheet(raw)
  return shownRows(content, 0)
    .slice(0, 5)
    .map((r) => r.slice(0, 3).join(' · '))
    .join('\n')
}

// --- Editing. Each returns a new content; the old one is what Undo keeps.

export interface Rect {
  top: number
  left: number
  bottom: number
  right: number
}

const onSheet = (content: SheetContent, index: number, sheet: Sheet): SheetContent => ({ sheets: content.sheets.map((s, i) => (i === index ? sheet : s)) })

export function setCells(content: SheetContent, index: number, changes: Record<string, Cell | null>): SheetContent {
  const cells = { ...content.sheets[index].cells }
  for (const [ref, cell] of Object.entries(changes)) {
    if (!parseRef(ref)) continue
    if (cell) cells[ref] = cell
    else delete cells[ref]
  }
  if (content.sheets.reduce((n, s, i) => n + Object.keys(i === index ? cells : s.cells).length, 0) > MAX_CELLS) return content
  return onSheet(content, index, { ...content.sheets[index], cells: ordered(cells) })
}

/** Puts in (`count` > 0) or takes out rows or columns at `at`, and puts every formula right. */
export function restructure(content: SheetContent, index: number, axis: 'row' | 'col', at: number, count: number): SheetContent {
  const edited = content.sheets[index].name
  const move = (n: number): number | null => (n < at ? n : count < 0 && n < at - count ? null : n + count)
  return {
    sheets: content.sheets.map((sheet, i) => {
      const cells: Record<string, Cell> = {}
      for (const [ref, cell] of Object.entries(sheet.cells)) {
        const moved = cell.f ? { ...cell, f: moveRefs(cell.f, sheet.name, edited, axis, at, count) } : cell
        if (i !== index) {
          cells[ref] = moved
          continue
        }
        const p = parseRef(ref)!
        const n = move(p[axis])
        const next = axis === 'row' ? { row: n, col: p.col } : { row: p.row, col: n }
        if (next.row !== null && next.col !== null && next.row < MAX_ROW && next.col < MAX_COL) cells[refName(next.row, next.col)] = moved
      }
      let widths = sheet.widths
      if (i === index && axis === 'col') {
        widths = {}
        for (const [col, px] of Object.entries(sheet.widths)) {
          const n = move(parseRef(`${col}1`)!.col)
          if (n !== null && n < MAX_COL) widths[colName(n)] = px
        }
      }
      return { ...sheet, cells: ordered(cells), widths }
    })
  }
}

/** A cell copied `rows` down and `cols` across. */
const moved = (cell: Cell, rows: number, cols: number): Cell => {
  const { x: _x, ...rest } = cell
  return rest.f ? { fmt: rest.fmt, b: rest.b, f: shiftFormula(rest.f, rows, cols) } : rest
}

export function pasteCells(content: SheetContent, index: number, at: { row: number; col: number }, block: (Cell | null)[][], from?: { row: number; col: number }): SheetContent {
  const changes: Record<string, Cell | null> = {}
  block.forEach((line, r) =>
    line.forEach((cell, c) => {
      const row = at.row + r
      const col = at.col + c
      if (row < MAX_ROW && col < MAX_COL) changes[refName(row, col)] = cell && (from ? moved(cell, at.row - from.row, at.col - from.col) : cell)
    })
  )
  return setCells(content, index, changes)
}

/** Drags `from` out over `to`: numbers and dates carry on their step, anything else repeats. */
export function fill(content: SheetContent, index: number, from: Rect, to: Rect): SheetContent {
  const sheet = content.sheets[index]
  const down = to.bottom > from.bottom
  const changes: Record<string, Cell | null> = {}
  const lines = down ? from.right - from.left + 1 : from.bottom - from.top + 1
  const length = down ? from.bottom - from.top + 1 : from.right - from.left + 1
  const end = down ? to.bottom - from.top + 1 : to.right - from.left + 1
  for (let line = 0; line < lines; line++) {
    const at = (i: number) => (down ? { row: from.top + i, col: from.left + line } : { row: from.top + line, col: from.left + i })
    const ref = (i: number) => refName(at(i).row, at(i).col)
    const source = Array.from({ length }, (_, i) => sheet.cells[ref(i)])
    const nums = source.flatMap((c) => (c && !c.f && typeof c.v === 'number' ? [c.v] : []))
    let step: number | null = null
    if (nums.length === length) {
      const gaps = nums.slice(1).map((n, i) => Number((n - nums[i]).toPrecision(12)))
      if (gaps.length && gaps.every((g) => g === gaps[0])) step = gaps[0]
      else if (!gaps.length && source[0].fmt === 'date') step = 1
    }
    for (let i = length; i < end; i++) {
      const base = source[i % length]
      const shift = i - (i % length)
      if (step !== null) changes[ref(i)] = { ...source[length - 1], v: Number((nums[length - 1] + step * (i - length + 1)).toPrecision(15)) }
      else changes[ref(i)] = base ? moved(base, down ? shift : 0, down ? 0 : shift) : null
    }
  }
  return setCells(content, index, changes)
}

/** Sorts the table around `row` by `col`, whole rows together. A header row of words stays on top. */
export function sortByColumn(content: SheetContent, index: number, row: number, col: number, dir: 1 | -1): SheetContent {
  const sheet = content.sheets[index]
  const filled = new Set(Object.keys(sheet.cells).map((ref) => parseRef(ref)!.row))
  if (!filled.has(row)) return content
  let top = row
  let bottom = row
  while (filled.has(top - 1)) top--
  while (filled.has(bottom + 1)) bottom++
  const { cols } = extent(sheet)
  const calc = calculate(content)
  const words = (r: number) => {
    const all = Array.from({ length: cols }, (_, c) => calc.value(index, r, c)).filter((v) => v !== null)
    return all.length > 0 && all.every((v) => typeof v === 'string')
  }
  // A column of names says nothing by itself, so a number anywhere in the row below also marks the header.
  if (top < bottom && words(top) && (!words(top + 1) || typeof calc.value(index, top + 1, col) !== 'string')) top++
  const key = (r: number) => calc.value(index, r, col)
  const said = (v: Value) => (v instanceof CellError ? v.code : String(v))
  const rank = (v: Value) => (v === null ? 3 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2)
  const order = Array.from({ length: bottom - top + 1 }, (_, i) => top + i).sort((a, b) => {
    const x = key(a)
    const y = key(b)
    // Empty cells go last either way.
    if (x === null || y === null) return rank(x) - rank(y)
    const d = rank(x) !== rank(y) ? rank(x) - rank(y) : typeof x === 'number' ? x - (y as number) : said(x).localeCompare(said(y))
    return d * dir
  })
  const changes: Record<string, Cell | null> = {}
  order.forEach((source, i) => {
    for (let c = 0; c < cols; c++) {
      const cell = sheet.cells[refName(source, c)]
      changes[refName(top + i, c)] = cell ? (cell.f ? { ...cell, f: shiftFormula(cell.f, top + i - source, 0) } : cell) : null
    }
  })
  return setCells(content, index, changes)
}

export function renameSheet(content: SheetContent, index: number, raw: string): SheetContent {
  const from = content.sheets[index].name
  const name = sheetName(raw, content.sheets.filter((_, i) => i !== index).map((s) => s.name))
  return {
    sheets: content.sheets.map((s, i) => ({
      ...s,
      ...(i === index ? { name } : {}),
      cells: Object.fromEntries(Object.entries(s.cells).map(([ref, c]) => [ref, c.f ? { ...c, f: renameSheetIn(c.f, from, name) } : c]))
    }))
  }
}

export const addSheet = (content: SheetContent): SheetContent =>
  content.sheets.length >= MAX_SHEETS ? content : { sheets: [...content.sheets, emptySheet(sheetName(`Sheet${content.sheets.length + 1}`, content.sheets.map((s) => s.name)))] }

export const removeSheet = (content: SheetContent, index: number): SheetContent => (content.sheets.length < 2 ? content : { sheets: content.sheets.filter((_, i) => i !== index) })

// --- Otty's changes, as `DocStore` takes and leaves them: one per touching area of cells, or per whole sheet.

type Area = Record<string, Cell | null>

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const meta = (s: Sheet) => ({ widths: s.widths, frozen: s.frozen ?? null })

/** Changed cells that touch, corners counted. */
function areas(refs: string[]): string[][] {
  const left = new Set(refs)
  const out: string[][] = []
  for (const start of refs) {
    if (!left.delete(start)) continue
    const area = [start]
    for (let i = 0; i < area.length; i++) {
      const { row, col } = parseRef(area[i])!
      for (let r = row - 1; r <= row + 1; r++) for (let c = col - 1; c <= col + 1; c++) if (r >= 0 && c >= 0 && left.delete(refName(r, c))) area.push(refName(r, c))
    }
    out.push(area)
  }
  return out
}

export function diffSheets(a: string, b: string): Change[] {
  const before = parseSheet(a)
  const after = parseSheet(b)
  const changes: Change[] = []
  before.sheets.forEach((old, at) => {
    const next = after.sheets.find((s) => s.name === old.name)
    if (!next) return void changes.push({ id: `s-|${old.name}`, kind: 'remove', at, before: JSON.stringify(old) })
    const refs = Object.keys({ ...old.cells, ...next.cells }).filter((ref) => !same(old.cells[ref], next.cells[ref]))
    const pick = (s: Sheet, list: string[]) => JSON.stringify(Object.fromEntries(list.map((r) => [r, s.cells[r] ?? null])))
    for (const area of areas(Object.keys(ordered(Object.fromEntries(refs.map((r) => [r, {}]))))))
      changes.push({ id: `c|${old.name}|${area[0]}`, kind: 'edit', at, before: pick(old, area), after: pick(next, area) })
    if (!same(meta(old), meta(next))) changes.push({ id: `m|${old.name}`, kind: 'edit', at, before: JSON.stringify(meta(old)), after: JSON.stringify(meta(next)) })
  })
  after.sheets.forEach((s, i) => {
    if (!before.sheets.some((o) => o.name === s.name)) changes.push({ id: `s+|${s.name}`, kind: 'add', at: i, after: JSON.stringify(s) })
  })
  return changes
}

export function applySheetChanges(a: string, changes: Change[], accepted: ReadonlySet<string>): string {
  const content = parseSheet(a)
  let sheets = content.sheets
  for (const c of changes) {
    if (!accepted.has(c.id)) continue
    const [kind, name] = c.id.split('|')
    if (kind === 's-') sheets = sheets.filter((s) => s.name !== name)
    else if (kind === 's+') sheets = [...sheets, JSON.parse(c.after!) as Sheet]
    else
      sheets = sheets.map((s) => {
        if (s.name !== name) return s
        if (kind === 'm') {
          const next = JSON.parse(c.after!) as { widths: Sheet['widths']; frozen: 1 | null }
          const { frozen: _frozen, ...rest } = s
          return { ...rest, widths: next.widths, ...(next.frozen ? { frozen: next.frozen } : {}) }
        }
        const cells = { ...s.cells }
        for (const [ref, cell] of Object.entries(JSON.parse(c.after!) as Area)) {
          if (cell) cells[ref] = cell
          else delete cells[ref]
        }
        return { ...s, cells }
      })
  }
  return writeSheet({ sheets: sheets.length ? sheets : emptyContent().sheets })
}

/** The cells (and sheets) a change touches, to tell when two edits meet. */
const touched = (c: Change): [string, string][] => {
  const [kind, name] = c.id.split('|')
  return kind === 'c' ? Object.entries(JSON.parse(c.after!) as Area).map(([ref, cell]) => [`${name}|${ref}`, JSON.stringify(cell)]) : [[`${kind[0]}|${name}`, c.after ?? '']]
}

/** Otty's version of `base` carried onto what the user has since made of it. Null when both changed one cell. */
export function rebaseSheets(base: string, mine: string, theirs: string): string | null {
  const ours = new Map(diffSheets(base, mine).flatMap(touched))
  const out = diffSheets(base, theirs)
  if (out.flatMap(touched).some(([key, value]) => ours.has(key) && ours.get(key) !== value)) return null
  return applySheetChanges(mine, out, new Set(out.map((c) => c.id)))
}

// --- Numbers that aren't from the user's data

const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, '萬': 1e4, '万': 1e4, '億': 1e8, '亿': 1e8 }

/** Every number in some words, as they might be written into a cell. */
export function numbersIn(text: string, into = new Set<number>()): Set<number> {
  for (const m of text.matchAll(/(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?(%|(?:k|m|thousand|million)(?![a-z])|[萬万億亿])?/gi)) {
    const n = Number(m[1].replace(/,/g, ''))
    into.add(n)
    if (m[2] === '%') into.add(Number((n / 100).toPrecision(12)))
    else if (m[2]) into.add(n * SCALE[m[2].toLowerCase()])
  }
  return into
}

/** Turning months, weeks and percents into each other isn't inventing anything. */
const UNITS = new Set([0, 1, 2, 7, 10, 12, 24, 30, 52, 60, 100, 365, 1000])

/** Marks each of `next`'s numbers that's neither in `known` nor already in `prior`, and returns where they are. */
export function flagUnknown(next: SheetContent, prior: SheetContent | null, known: Set<number>): string[] {
  const seen = new Set(known)
  for (const s of prior?.sheets ?? []) for (const c of Object.values(s.cells)) if (!c.x && typeof c.v === 'number') seen.add(c.v)
  const has = (n: number) => seen.has(n) || seen.has(Math.abs(n)) || seen.has(Number(n.toPrecision(12)))
  const out: string[] = []
  for (const sheet of next.sheets) {
    const old = prior?.sheets.find((s) => s.name === sheet.name)
    for (const [ref, cell] of Object.entries(sheet.cells)) {
      delete cell.x
      const was = old?.cells[ref]
      if (was && was.f === cell.f && was.v === cell.v) {
        if (was.x) cell.x = true
      } else if (cell.f) {
        if (literalsIn(cell.f).some((n) => !UNITS.has(n) && !has(n))) cell.x = true
      } else if (typeof cell.v === 'number' && cell.fmt !== 'date' && cell.v !== 0 && cell.v !== 1 && !has(cell.v) && !(cell.fmt === 'percent' && has(cell.v * 100))) cell.x = true
      if (cell.x) out.push(next.sheets.length > 1 ? `${sheet.name}!${ref}` : ref)
    }
  }
  return out
}
