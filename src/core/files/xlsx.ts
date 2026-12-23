import { FileError } from './errors'
import { isOle, openPackage } from './ooxml'
import { all, child, children, local, relId, scan, textOf, type XmlNode } from './xml'
import { zip } from './zipWrite'
import { t } from '../../shared/i18n'

// Excel workbooks, read and written. No dependency, and no Electron imports.

export interface XCell {
  /** A date is ISO text: `2026-03-01`, `2026-03-01T14:30:00`, or `14:30:00` for a time alone. */
  v: string | number | boolean | null
  f?: string
  type: 'text' | 'number' | 'bool' | 'date' | 'error' | 'empty'
  /** An Excel number format; `b:` in front means bold. */
  fmt?: string
}
export interface XSheet {
  name: string
  hidden: boolean
  rows: XCell[][]
  merges: string[]
  widths: (number | null)[]
  frozen?: { rows: number; cols: number }
}
export interface XBook {
  sheets: XSheet[]
  dates1904: boolean
  /** What didn't fit the caps. */
  leftOut?: { sheets: number; cells: number }
}

const MAX_SHEETS = 50
const MAX_CELLS = 200_000
const MAX_COLUMNS = 1000
/** Places in the grid, blanks included, so a few far-flung cells can't fill memory. */
const MAX_SLOTS = 2_000_000
const EMPTY: XCell = Object.freeze({ v: null, type: 'empty' })

export function colName(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
/** `A` → 0. Only ever given capital letters. */
const colIndex = (name: string): number => name.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

/** `_x000D_` is how Excel writes characters XML can't hold. */
const unescapeX = (s: string) => (s.includes('_x') ? s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : s)

/** Moves a shared formula's relative references by `rows` and `cols`. Quoted text and sheet names are left alone. */
function shift(f: string, rows: number, cols: number): string {
  const col = (dollar: string, c: string) => (dollar ? dollar + c : colName(Math.max(0, colIndex(c) + cols)))
  const row = (dollar: string, r: string) => (dollar ? dollar + r : String(Math.max(1, Number(r) + rows)))
  return f.replace(
    /("(?:[^"]|"")*"|'(?:[^']|'')*')|(?<![A-Za-z0-9_.])(?:(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(!])|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![A-Za-z0-9_(!])|(\$?)(\d+):(\$?)(\d+)(?![A-Za-z0-9_.]))/g,
    (whole, quoted, d1, c, d2, r, d3, c1, d4, c2, d5, r1, d6, r2) => {
      if (quoted) return whole
      if (c) return col(d1, c) + row(d2, r)
      if (c1) return `${col(d3, c1)}:${col(d4, c2)}`
      return `${row(d5, r1)}:${row(d6, r2)}`
    }
  )
}

const BUILTIN: Record<number, string> = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00',
  14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss',
  22: 'yyyy-mm-dd h:mm', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 49: '@'
}
/** East Asian built-in date ids, which carry no code in the file. */
const isAsianDate = (id: number) => (id >= 27 && id <= 36) || (id >= 50 && id <= 58)

const isDateCode = (code: string) => /[ymdhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, ''))

const DAY = 86_400_000
const epoch = (dates1904: boolean) => (dates1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30))

function isoDate(serial: number, dates1904: boolean): string {
  // Excel's 1900 calendar has a 29 February that never was, so its first two months are one day out.
  const days = !dates1904 && serial >= 1 && serial < 60 ? serial + 1 : serial
  const d = new Date(epoch(dates1904) + Math.round(days * 86_400) * 1000)
  if (Number.isNaN(d.getTime())) return String(serial)
  const iso = d.toISOString()
  if (serial >= 0 && serial < 1) return iso.slice(11, 19)
  return iso.slice(11, 19) === '00:00:00' ? iso.slice(0, 10) : iso.slice(0, 19)
}

function serialOf(iso: string, dates1904: boolean): number | null {
  const time = /^(\d\d):(\d\d):(\d\d)$/.exec(iso)
  if (time) return (+time[1] * 3600 + +time[2] * 60 + +time[3]) / 86_400
  const at = Date.parse(iso.includes('T') ? `${iso}Z` : `${iso}T00:00:00Z`)
  if (Number.isNaN(at)) return null
  const days = (at - epoch(dates1904)) / DAY
  return !dates1904 && days < 61 ? days - 1 : days
}

/** Each cell style's format code and whether it's bold. */
function readStyles(styles: XmlNode | null): { fmt?: string; date: boolean }[] {
  if (!styles) return []
  const root = child(styles, 'styleSheet')
  const codes = new Map(all(child(root, 'numFmts'), 'numFmt').map((n) => [Number(n.attrs.numFmtId), n.attrs.formatCode ?? '']))
  const bold = children(child(root, 'fonts'), 'font').map((f) => Boolean(child(f, 'b')))
  return children(child(root, 'cellXfs'), 'xf').map((x) => {
    const id = Number(x.attrs.numFmtId ?? 0)
    const code = codes.get(id) ?? BUILTIN[id] ?? ''
    const plain = code === 'General' ? '' : code
    const fmt = (bold[Number(x.attrs.fontId ?? 0)] ? 'b:' : '') + plain
    return { fmt: fmt || undefined, date: isAsianDate(id) || (plain !== '' && plain !== '@' && isDateCode(plain)) }
  })
}

interface Raw {
  ref: string
  s: number
  t: string
  v: string | null
  f: string | null
  si?: string
  inline: string
}

export function readXlsx(bytes: Uint8Array): XBook {
  if (isOle(bytes)) throw new FileError(t('This workbook has a password, so Otty can’t open it.'))
  try {
    return read(bytes)
  } catch (err) {
    if (err instanceof FileError) throw err
    throw new FileError(t('Otty couldn’t open this workbook. It may be damaged.'))
  }
}

function read(bytes: Uint8Array): XBook {
  const pkg = openPackage(bytes)
  const workbook = child(pkg.xml('xl/workbook.xml') ?? undefined, 'workbook')
  if (!workbook) throw new Error('no workbook')
  const rels = pkg.rels('xl/workbook.xml')
  const dates1904 = /^(1|true)$/.test(child(workbook, 'workbookPr')?.attrs.date1904 ?? '')
  const shared = children(child(pkg.xml('xl/sharedStrings.xml') ?? undefined, 'sst'), 'si').map((si) =>
    // Rich text is several runs; `rPh` holds the phonetic reading, which isn't part of the words.
    unescapeX([...children(si, 't'), ...children(si, 'r').flatMap((r) => children(r, 't'))].map(textOf).join(''))
  )
  const styles = readStyles(pkg.xml('xl/styles.xml'))
  const listed = children(child(workbook, 'sheets'), 'sheet')
  const leftOut = { sheets: Math.max(0, listed.length - MAX_SHEETS), cells: 0 }
  let cells = 0
  let slots = 0

  const value = (c: Raw): XCell => {
    const style = styles[c.s]
    const extra = { ...(c.f ? { f: c.f } : {}), ...(style?.fmt ? { fmt: style.fmt } : {}) }
    if (c.t === 's') return { v: shared[Number(c.v)] ?? '', type: 'text', ...extra }
    if (c.t === 'inlineStr') return { v: unescapeX(c.inline), type: 'text', ...extra }
    if (c.v === null) return { v: null, type: 'empty', ...extra }
    if (c.t === 'str') return { v: unescapeX(c.v), type: 'text', ...extra }
    if (c.t === 'b') return { v: c.v === '1', type: 'bool', ...extra }
    if (c.t === 'e') return { v: c.v, type: 'error', ...extra }
    if (c.t === 'd') return { v: c.v, type: 'date', ...extra }
    const n = Number(c.v)
    if (!Number.isFinite(n)) return { v: c.v, type: 'text', ...extra }
    return style?.date ? { v: isoDate(n, dates1904), type: 'date', ...extra } : { v: n, type: 'number', ...extra }
  }

  const sheets = listed.slice(0, MAX_SHEETS).map((s): XSheet => {
    const sheet: XSheet = { name: s.attrs.name ?? '', hidden: /hidden/i.test(s.attrs.state ?? ''), rows: [], merges: [], widths: [] }
    const path = rels.get(relId(s.attrs) ?? '')?.target
    const xml = path ? pkg.text(path) : null
    if (xml === null) return sheet
    const masters = new Map<string, { f: string; row: number; col: number }>()
    let row = -1
    let col = -1
    let cell: Raw | null = null
    let inside: 'v' | 'f' | 't' | null = null
    let phonetic = false

    const place = (c: Raw) => {
      const at = /^([A-Z]+)(\d+)$/.exec(c.ref)
      if (at) {
        row = Number(at[2]) - 1
        col = colIndex(at[1])
      } else col++
      if (c.si !== undefined) {
        const master = masters.get(c.si)
        if (c.f) masters.set(c.si, { f: c.f, row, col })
        else if (master) c.f = shift(master.f, row - master.row, col - master.col)
      }
      const out = value(c)
      if (out.type === 'empty' && !out.f) return
      const grow = Math.max(0, row + 1 - sheet.rows.length) + Math.max(0, col + 1 - (sheet.rows[row]?.length ?? 0))
      if (col >= MAX_COLUMNS || cells >= MAX_CELLS || slots + grow > MAX_SLOTS || row < 0 || col < 0) {
        leftOut.cells++
        return
      }
      cells++
      slots += grow
      while (sheet.rows.length <= row) sheet.rows.push([])
      const line = sheet.rows[row]
      while (line.length <= col) line.push(EMPTY)
      line[col] = out
    }

    for (const tok of scan(xml)) {
      if (tok.type === 'text') {
        if (!cell || !inside || phonetic) continue
        if (inside === 'v') cell.v = (cell.v ?? '') + tok.text
        else if (inside === 'f') cell.f = (cell.f ?? '') + tok.text
        else cell.inline += tok.text
        continue
      }
      const tag = local(tok.name)
      if (tok.type === 'close') {
        if (tag === 'c' && cell) {
          place(cell)
          cell = null
        } else if (tag === 'v' || tag === 'f' || tag === 't') inside = null
        else if (tag === 'rPh') phonetic = false
        continue
      }
      const a = tok.attrs
      if (tag === 'row') {
        row = a.r ? Number(a.r) - 1 : row + 1
        col = -1
      } else if (tag === 'c') {
        cell = { ref: a.r ?? '', s: Number(a.s ?? 0), t: a.t ?? 'n', v: null, f: null, inline: '' }
        if (tok.selfClosing) {
          place(cell)
          cell = null
        }
      } else if (cell && (tag === 'v' || tag === 'f' || tag === 't')) {
        if (tag === 'f' && a.t === 'shared') cell.si = a.si
        if (!tok.selfClosing) inside = tag
      } else if (tag === 'rPh') phonetic = !tok.selfClosing
      else if (tag === 'mergeCell' && a.ref) sheet.merges.push(a.ref)
      else if (tag === 'col') {
        const to = Math.min(Number(a.max), MAX_COLUMNS)
        for (let i = Number(a.min) - 1; i >= 0 && i < to; i++) {
          while (sheet.widths.length <= i) sheet.widths.push(null)
          sheet.widths[i] = Number(a.width) || null
        }
      } else if (tag === 'pane' && a.state === 'frozen') sheet.frozen = { rows: Number(a.ySplit ?? 0), cols: Number(a.xSplit ?? 0) }
    }
    return sheet
  })

  return { sheets, dates1904, ...(leftOut.sheets || leftOut.cells ? { leftOut } : {}) }
}

// --- Writing

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex -- characters XML can't hold
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r/g, '&#13;')

const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG = 'http://schemas.openxmlformats.org/package/2006'
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

const NUMBER_IDS: Record<string, number> = { '': 0, General: 0, '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10 }

/** Excel's rules for a tab's name: 31 characters, none of `[]:*?/\`, and no two alike. */
function sheetNames(sheets: XSheet[]): string[] {
  const taken = new Set<string>()
  return sheets.map((s, i) => {
    const base = s.name.replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').slice(0, 31).trim() || `Sheet${i + 1}`
    let name = base
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base.slice(0, 27)} (${n})`
    taken.add(name.toLowerCase())
    return name
  })
}

export function writeXlsx(book: XBook): Uint8Array {
  const sheets = book.sheets.length ? book.sheets : [{ name: 'Sheet1', hidden: false, rows: [], merges: [], widths: [] }]
  const names = sheetNames(sheets)
  const styles = ['']
  const styleOf = (c: XCell): number => {
    const fmt = c.fmt ?? ''
    const code = fmt.replace(/^b:/, '')
    const withDate = c.type === 'date' && (!code || !isDateCode(code))
    const key = (fmt.startsWith('b:') ? 'b:' : '') + (withDate ? (/^\d\d:/.test(String(c.v)) ? 'h:mm:ss' : String(c.v).includes('T') ? 'yyyy-mm-dd h:mm' : 'yyyy-mm-dd') : code === 'General' ? '' : code)
    const at = styles.indexOf(key)
    return at >= 0 ? at : styles.push(key) - 1
  }

  const cellXml = (c: XCell, ref: string): string => {
    const s = styleOf(c)
    if (c.v === null && !c.f && !s) return ''
    const open = (type: string) => `<c r="${ref}"${s ? ` s="${s}"` : ''}${type ? ` t="${type}"` : ''}>`
    const f = c.f ? `<f>${esc(c.f.replace(/^=/, ''))}</f>` : ''
    const done = (type: string, v: string) => `${open(type)}${f}<v>${v}</v></c>`
    if (c.v === null) return `${open('')}${f}</c>`
    if (typeof c.v === 'boolean') return done('b', c.v ? '1' : '0')
    if (c.type === 'date') {
      const serial = serialOf(String(c.v), book.dates1904)
      if (serial !== null) return done('', String(serial))
    }
    if (typeof c.v === 'number' && Number.isFinite(c.v)) return done('', String(c.v))
    if (c.type === 'error') return done('e', esc(String(c.v)))
    if (c.f) return done('str', esc(String(c.v)))
    // Text is only ever a string, so one starting with = + - @ can't become a formula.
    return `${open('inlineStr')}<is><t xml:space="preserve">${esc(String(c.v))}</t></is></c>`
  }

  const sheetXml = (s: XSheet): string => {
    const { rows = 0, cols = 0 } = s.frozen ?? {}
    const pane =
      rows || cols
        ? `<pane${cols ? ` xSplit="${cols}"` : ''}${rows ? ` ySplit="${rows}"` : ''} topLeftCell="${colName(cols)}${rows + 1}" activePane="${rows && cols ? 'bottomRight' : rows ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
        : ''
    const widths = s.widths.map((w, i) => (w ? `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>` : '')).join('')
    const data = s.rows.map((row, r) => `<row r="${r + 1}">${row.map((c, i) => cellXml(c, `${colName(i)}${r + 1}`)).join('')}</row>`).join('')
    const merges = s.merges.length ? `<mergeCells count="${s.merges.length}">${s.merges.map((m) => `<mergeCell ref="${esc(m)}"/>`).join('')}</mergeCells>` : ''
    return `${DECL}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${widths ? `<cols>${widths}</cols>` : ''}<sheetData>${data}</sheetData>${merges}</worksheet>`
  }

  const parts = sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) }))

  // Collected while the sheets were written.
  const custom: string[] = []
  const xfs = styles.map((key) => {
    const code = key.replace(/^b:/, '')
    let id = NUMBER_IDS[code]
    if (id === undefined) id = 164 + custom.push(code) - 1
    const font = key.startsWith('b:') ? 1 : 0
    return `<xf numFmtId="${id}" fontId="${font}" fillId="0" borderId="0" xfId="0"${id ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}/>`
  })
  const fmts = custom.length ? `<numFmts count="${custom.length}">${custom.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(c)}"/>`).join('')}</numFmts>` : ''
  const font = '<sz val="11"/><name val="Calibri"/>'
  const styleSheet = `${DECL}<styleSheet xmlns="${MAIN}">${fmts}<fonts count="2"><font>${font}</font><font><b/>${font}</font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

  const rel = (id: number, type: string, target: string) => `<Relationship Id="rId${id}" Type="${REL}/${type}" Target="${target}"/>`
  const override = (part: string, type: string) => `<Override PartName="/${part}" ContentType="${TYPE}.${type}+xml"/>`
  // Excel wants one tab showing, and it can't be a hidden one.
  const first = Math.max(0, sheets.findIndex((s) => !s.hidden))

  return zip([
    {
      name: '[Content_Types].xml',
      data: `${DECL}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${override('xl/workbook.xml', 'sheet.main')}${override('xl/styles.xml', 'styles')}${parts.map((p) => override(p.name, 'worksheet')).join('')}</Types>`
    },
    { name: '_rels/.rels', data: `${DECL}<Relationships xmlns="${PKG}/relationships">${rel(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>` },
    {
      name: 'xl/workbook.xml',
      data: `${DECL}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><workbookPr${book.dates1904 ? ' date1904="1"' : ''}/><bookViews><workbookView activeTab="${first}"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(names[i])}" sheetId="${i + 1}"${s.hidden && i !== first ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`
    },
    { name: 'xl/_rels/workbook.xml.rels', data: `${DECL}<Relationships xmlns="${PKG}/relationships">${parts.map((_, i) => rel(i + 1, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('')}${rel(parts.length + 1, 'styles', 'styles.xml')}</Relationships>` },
    { name: 'xl/styles.xml', data: styleSheet },
    ...parts
  ])
}
