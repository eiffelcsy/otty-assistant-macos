// Spreadsheet formulas, worked out here and nowhere else (D-118c): no eval, nothing outside the sheet, and every range
// is clamped to the grid. Pure, so main, the window and the tests share one answer. Excel's rules, not JavaScript's.

export const MAX_ROW = 1000
export const MAX_COL = 52

export type ErrCode = '#DIV/0!' | '#REF!' | '#NAME?' | '#VALUE!' | '#N/A' | '#NUM!' | '#CIRC!'
export class CellError {
  constructor(public code: ErrCode) {}
}
export type Value = number | string | boolean | CellError | null

export const colName = (c: number): string => (c < 26 ? '' : String.fromCharCode(64 + Math.floor(c / 26))) + String.fromCharCode(65 + (c % 26))
const colIndex = (name: string): number => name.toUpperCase().split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
export const refName = (row: number, col: number): string => colName(col) + (row + 1)

export function parseRef(ref: string): { row: number; col: number } | null {
  const m = /^([A-Z]{1,2})([1-9]\d{0,3})$/.exec(ref)
  if (!m) return null
  const col = colIndex(m[1])
  const row = Number(m[2]) - 1
  return row < MAX_ROW && col < MAX_COL ? { row, col } : null
}

// --- Tokens

/** One end of a reference. A whole column (`B:B`) has no row, a whole row (`2:2`) no column. */
interface End {
  col: number | null
  row: number | null
  absCol: boolean
  absRow: boolean
}
export interface RefToken {
  type: 'ref'
  start: number
  end: number
  sheet?: string
  a: End
  b?: End
}
type Token =
  | RefToken
  | { type: 'num'; start: number; end: number; value: number }
  | { type: 'str'; start: number; end: number; value: string }
  | { type: 'name' | 'op' | 'err'; start: number; end: number; value: string }

const END = String.raw`(\$?)([A-Za-z]{1,3})(\$?)(\d+)`
const SHEET = String.raw`(?:'((?:[^']|'')+)'!|([A-Za-z_\u0080-￿][\w.\u0080-￿]*)!)?`
const REF = new RegExp(`${SHEET}(?:${END}(?::${END})?|(\\$?)([A-Za-z]{1,2}):(\\$?)([A-Za-z]{1,2})|(\\$?)(\\d+):(\\$?)(\\d+))(?![\\w(!])`, 'y')

function tokens(src: string): Token[] | null {
  const out: Token[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    const at = (re: RegExp) => ((re.lastIndex = i), re.exec(src))
    let m = at(REF)
    if (m) {
      const [whole, quoted, bare, d1, c1, d2, r1, d3, c2, d4, r2, d5, k1, d6, k2, d7, n1, d8, n2] = m
      const end = (dc: string | undefined, c: string | undefined, dr: string | undefined, r: string | undefined): End => ({
        col: c === undefined ? null : colIndex(c),
        row: r === undefined ? null : Number(r) - 1,
        absCol: dc === '$',
        absRow: dr === '$'
      })
      const sheet = quoted !== undefined ? quoted.replace(/''/g, "'") : bare
      const a = c1 !== undefined ? end(d1, c1, d2, r1) : k1 !== undefined ? end(d5, k1, undefined, undefined) : end(undefined, undefined, d7, n1)
      const b = c2 !== undefined ? end(d3, c2, d4, r2) : k2 !== undefined ? end(d6, k2, undefined, undefined) : n2 !== undefined ? end(undefined, undefined, d8, n2) : undefined
      out.push({ type: 'ref', start: i, end: i + whole.length, a, ...(b ? { b } : {}), ...(sheet !== undefined ? { sheet } : {}) })
      i += whole.length
      continue
    }
    if ((m = at(/(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?/y))) out.push({ type: 'num', start: i, end: i + m[0].length, value: Number(m[0]) })
    else if ((m = at(/"((?:[^"]|"")*)"/y))) out.push({ type: 'str', start: i, end: i + m[0].length, value: m[1].replace(/""/g, '"') })
    else if ((m = at(/#(DIV\/0!|REF!|NAME\?|VALUE!|N\/A|NUM!|CIRC!)/y))) out.push({ type: 'err', start: i, end: i + m[0].length, value: m[0] })
    else if ((m = at(/(?:_xlfn\.)?([A-Za-z_][\w.]*)/y))) out.push({ type: 'name', start: i, end: i + m[0].length, value: m[1].toUpperCase() })
    else if ((m = at(/<>|<=|>=|[-+*/^&=<>%(),:]/y))) out.push({ type: 'op', start: i, end: i + m[0].length, value: m[0] })
    else return null
    i += m[0].length
  }
  return out
}

/** The references in a formula, for outlining them while it's typed. */
export const refsIn = (formula: string): RefToken[] => (tokens(formula.replace(/^=/, '')) ?? []).filter((t): t is RefToken => t.type === 'ref')
/** The numbers written into a formula. */
export const literalsIn = (formula: string): number[] => (tokens(formula.replace(/^=/, '')) ?? []).flatMap((t) => (t.type === 'num' ? [t.value] : []))

// --- Parsing (Pratt)

type Node =
  | { k: 'val'; v: Value }
  | { k: 'ref'; ref: RefToken }
  | { k: 'neg'; a: Node }
  | { k: 'pct'; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'call'; name: string; args: Node[] }

const BINDING: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 }
const MAX_DEPTH = 64

function parseTokens(list: Token[]): Node | null {
  let i = 0
  let depth = 0
  const op = (v: string): boolean => {
    const t = list[i]
    if (t?.type !== 'op' || t.value !== v) return false
    i++
    return true
  }
  const primary = (): Node | null => {
    const t = list[i++]
    if (!t) return null
    if (t.type === 'num' || t.type === 'str') return { k: 'val', v: t.value }
    if (t.type === 'err') return { k: 'val', v: new CellError(t.value as ErrCode) }
    if (t.type === 'ref') return { k: 'ref', ref: t }
    if (t.type === 'name') {
      if (op('(')) {
        const args: Node[] = []
        if (op(')')) return { k: 'call', name: t.value, args }
        do {
          // An empty argument, as in IF(A1,,2).
          const next = list[i]
          if (next?.type === 'op' && (next.value === ',' || next.value === ')')) args.push({ k: 'val', v: null })
          else {
            const a = expr(0)
            if (!a) return null
            args.push(a)
          }
        } while (op(','))
        return op(')') ? { k: 'call', name: t.value, args } : null
      }
      if (t.value === 'TRUE' || t.value === 'FALSE') return { k: 'val', v: t.value === 'TRUE' }
      return { k: 'val', v: new CellError('#NAME?') }
    }
    if (t.value === '(') {
      const inner = expr(0)
      return inner && op(')') ? inner : null
    }
    // Excel binds a leading minus tighter than ^, so -2^2 is 4.
    if (t.value === '-' || t.value === '+') {
      const a = unary()
      return a && (t.value === '-' ? { k: 'neg', a } : a)
    }
    return null
  }
  const unary = (): Node | null => {
    if (++depth > MAX_DEPTH) return null
    let a = primary()
    while (a && op('%')) a = { k: 'pct', a }
    depth--
    return a
  }
  const expr = (min: number): Node | null => {
    let a = unary()
    for (;;) {
      const t = list[i]
      const power = t?.type === 'op' ? BINDING[t.value] : undefined
      if (!a || t?.type !== 'op' || power === undefined || power <= min) return a
      i++
      const b = expr(power)
      a = b && { k: 'bin', op: t.value, a, b }
    }
  }
  const node = expr(0)
  return i === list.length ? node : null
}

const parsed = new Map<string, Node | null>()
function parse(formula: string): Node | null {
  let node = parsed.get(formula)
  if (node === undefined) {
    const list = formula.length <= 2000 ? tokens(formula.replace(/^=/, '')) : null
    node = list && parseTokens(list)
    if (parsed.size > 20_000) parsed.clear()
    parsed.set(formula, node)
  }
  return node
}

/** Whether Otty can work this formula out: it reads, and every function in it is one of ours. */
export function supported(formula: string): boolean {
  const ok = (n: Node): boolean =>
    n.k === 'val' || n.k === 'ref' ? true : n.k === 'neg' || n.k === 'pct' ? ok(n.a) : n.k === 'bin' ? ok(n.a) && ok(n.b) : Object.hasOwn(FUNCTIONS, n.name) && n.args.every(ok)
  const node = parse(formula)
  return node !== null && ok(node)
}

// --- Values

const EPOCH = Date.UTC(1899, 11, 30)
const DAY = 86_400_000
/** 1900 date serials. Before March 1900 Excel counts a 29 February that never was. */
export function toSerial(y: number, m: number, d: number): number {
  const days = (Date.UTC(y, m - 1, d) - EPOCH) / DAY
  return days < 61 ? days - 1 : days
}
export function fromSerial(serial: number): { y: number; m: number; d: number; weekday: number; hh: number; mm: number; ss: number } {
  const days = serial < 60 ? serial + 1 : serial
  const at = new Date(EPOCH + Math.round(days * 86_400) * 1000)
  return { y: at.getUTCFullYear(), m: at.getUTCMonth() + 1, d: at.getUTCDate(), weekday: at.getUTCDay(), hh: at.getUTCHours(), mm: at.getUTCMinutes(), ss: at.getUTCSeconds() }
}

/** Text as a number, the way Excel takes it in arithmetic: "1,200", "45%", "$3", "2026-03-01". */
export function textNumber(s: string): number | null {
  let v = s.trim()
  const date = /^(\d{4})-(\d\d?)-(\d\d?)$/.exec(v)
  if (date) return toSerial(+date[1], +date[2], +date[3])
  const pct = v.endsWith('%')
  v = v.replace(/%$/, '').replace(/^([-+]?)(?:HK\$|US\$|[$€£¥])/, '$1')
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(v)) v = v.replace(/,/g, '')
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v)) return null
  const n = Number(v) / (pct ? 100 : 1)
  return Number.isFinite(n) ? n : null
}

/** 15 significant digits, so 0.1+0.2 reads as 0.3. */
export const tidy = (n: number): number => Number(n.toPrecision(15))

function fail(code: ErrCode): never {
  throw new CellError(code)
}
const num = (v: Value): number => {
  if (v instanceof CellError) throw v
  if (v === null) return 0
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'number') return v
  return textNumber(v) ?? fail('#VALUE!')
}
const str = (v: Value): string => {
  if (v instanceof CellError) throw v
  return v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? String(tidy(v)) : v
}
const bool = (v: Value): boolean => {
  if (v instanceof CellError) throw v
  if (typeof v === 'string') {
    if (/^true$/i.test(v)) return true
    if (/^false$/i.test(v)) return false
    fail('#VALUE!')
  }
  return Boolean(v)
}
const finite = (n: number): number => (Number.isFinite(n) ? n : fail('#NUM!'))

/** Excel's order: numbers, then text, then true/false. An empty cell is whatever it's compared with. */
function compare(a: Value, b: Value): number {
  if (a instanceof CellError) throw a
  if (b instanceof CellError) throw b
  const empty = (other: Value): Value => (typeof other === 'string' ? '' : typeof other === 'boolean' ? false : 0)
  const x = a ?? empty(b)
  const y = b ?? empty(a)
  const rank = (v: Value) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2)
  if (rank(x) !== rank(y)) return rank(x) - rank(y)
  const l = typeof x === 'string' ? x.toLowerCase() : Number(x)
  const r = typeof y === 'string' ? y.toLowerCase() : Number(y)
  if (typeof l === 'number') return Math.sign(tidy(l) - tidy(r as number))
  return l < r ? -1 : l > r ? 1 : 0
}

/** `*` and `?` as in Excel; `~` before one means itself. */
function wildcard(pattern: string): RegExp {
  let re = ''
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]
    if (c === '~' && i + 1 < pattern.length) re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/, '\\$&')
    // Runs of * are one, so no pattern can be slow.
    else if (c === '*') re += re.endsWith('[^]*') ? '' : '[^]*'
    else if (c === '?') re += '[^]'
    else re += c.replace(/[.+^${}()|[\]\\]/, '\\$&')
  }
  return new RegExp(`^${re}$`, 'i')
}

/** COUNTIF's criteria: ">5", "<>x", "ap*", 12. */
function criterion(c: Value): (v: Value) => boolean {
  if (c instanceof CellError) throw c
  const m = typeof c === 'string' ? /^(<>|<=|>=|=|<|>)?([^]*)$/.exec(c)! : null
  const op = m?.[1] ?? '='
  const raw: Value = m ? m[2] : c
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? textNumber(raw) : null
  const re = typeof raw === 'string' && n === null ? wildcard(raw) : null
  const equals = (v: Value): boolean => {
    if (n !== null) return typeof v === 'number' ? tidy(v) === tidy(n) : typeof v === 'string' && textNumber(v) === n
    if (typeof raw === 'boolean') return v === raw
    if (raw === '' || raw === null) return v === null || v === ''
    return typeof v === 'string' && re!.test(v.slice(0, 1000))
  }
  if (op === '=') return equals
  if (op === '<>') return (v) => !equals(v)
  return (v) => {
    const same = n !== null ? typeof v === 'number' : typeof v === 'string'
    if (!same) return false
    const d = compare(v, n !== null ? n : raw)
    return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0
  }
}

// --- Evaluating

export interface Grid {
  names: string[]
  /** How far each sheet's cells go: a range never reads past it. */
  size: { rows: number; cols: number }[]
  value(sheet: number, row: number, col: number): Value
}
interface Area {
  area: Value[][]
  row: number
  col: number
}
type Arg = Value | Area

const isArea = (a: Arg): a is Area => typeof a === 'object' && a !== null && 'area' in a

interface Ctx {
  grid: Grid
  sheet: number
  now: number
}

function areaOf(ref: RefToken, ctx: Ctx): Area {
  const sheet = ref.sheet === undefined ? ctx.sheet : ctx.grid.names.findIndex((n) => n.toLowerCase() === ref.sheet!.toLowerCase())
  if (sheet < 0) fail('#REF!')
  const { a, b = a } = ref
  const size = ctx.grid.size[sheet]
  const rows = [a.row ?? 0, b.row ?? size.rows - 1]
  const cols = [a.col ?? 0, b.col ?? size.cols - 1]
  const r0 = Math.min(...rows)
  const c0 = Math.min(...cols)
  if (r0 < 0 || c0 < 0 || r0 >= MAX_ROW || c0 >= MAX_COL) fail('#REF!')
  const area: Value[][] = []
  // A single cell is read as it is; a range stops where the sheet does.
  const r1 = a === b ? r0 : Math.min(Math.max(...rows), Math.max(r0, size.rows - 1))
  const c1 = a === b ? c0 : Math.min(Math.max(...cols), Math.max(c0, size.cols - 1))
  for (let r = r0; r <= r1; r++) {
    const line: Value[] = []
    for (let c = c0; c <= c1; c++) line.push(ctx.grid.value(sheet, r, c))
    area.push(line)
  }
  return { area, row: r0, col: c0 }
}

function evaluate(node: Node, ctx: Ctx): Arg {
  switch (node.k) {
    case 'val':
      return node.v
    case 'ref':
      return areaOf(node.ref, ctx)
    case 'neg':
      return -num(scalar(node.a, ctx))
    case 'pct':
      return num(scalar(node.a, ctx)) / 100
    case 'bin': {
      const a = scalar(node.a, ctx)
      const b = scalar(node.b, ctx)
      switch (node.op) {
        case '+':
          return finite(num(a) + num(b))
        case '-':
          return finite(num(a) - num(b))
        case '*':
          return finite(num(a) * num(b))
        case '/': {
          const x = num(a)
          const y = num(b)
          return y === 0 ? fail('#DIV/0!') : finite(x / y)
        }
        case '^': {
          const x = num(a)
          const y = num(b)
          return x === 0 && y < 0 ? fail('#DIV/0!') : finite(x ** y)
        }
        case '&':
          return (str(a) + str(b)).slice(0, 32_767)
        case '=':
          return compare(a, b) === 0
        case '<>':
          return compare(a, b) !== 0
        case '<':
          return compare(a, b) < 0
        case '>':
          return compare(a, b) > 0
        case '<=':
          return compare(a, b) <= 0
        default:
          return compare(a, b) >= 0
      }
    }
    case 'call': {
      if (!Object.hasOwn(FUNCTIONS, node.name)) fail('#NAME?')
      return FUNCTIONS[node.name](node.args, ctx)
    }
  }
}

/** One value: a range given where one is wanted is only itself when it's one cell. */
function scalar(node: Node, ctx: Ctx): Value {
  const v = evaluate(node, ctx)
  if (!isArea(v)) return v
  if (v.area.length === 1 && v.area[0].length === 1) return v.area[0][0]
  return fail('#VALUE!')
}

/** What a formula comes to. `Grid.value` may throw to ask for a cell first; that is passed on. */
export function evaluateFormula(formula: string, grid: Grid, sheet: number, now = Date.now()): Value {
  const node = parse(formula)
  if (!node) return new CellError('#NAME?')
  try {
    const v = scalar(node, { grid, sheet, now })
    return typeof v === 'number' ? tidy(finite(v)) : v
  } catch (err) {
    if (err instanceof CellError) return err
    throw err
  }
}

// --- Functions

type Fn = (args: Node[], ctx: Ctx) => Arg

const need = (args: Node[], min: number, max = min) => {
  if (args.length < min || args.length > max) fail('#VALUE!')
}
const table = (node: Node, ctx: Ctx): Value[][] => {
  const v = evaluate(node, ctx)
  return isArea(v) ? v.area : [[v]]
}
const list = (node: Node, ctx: Ctx): Value[] => table(node, ctx).flat()

/** The numbers of SUM and friends: a range gives only its numbers, a value typed in is read as one. */
function numbers(args: Node[], ctx: Ctx): number[] {
  const out: number[] = []
  for (const a of args) {
    const v = evaluate(a, ctx)
    if (isArea(v)) {
      for (const line of v.area)
        for (const x of line) {
          if (x instanceof CellError) throw x
          if (typeof x === 'number') out.push(x)
        }
    } else if (v !== null) out.push(num(v))
  }
  return out
}
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0)
const mean = (ns: number[]) => (ns.length ? sum(ns) / ns.length : fail('#DIV/0!'))

/** Which places of one or more criteria ranges all match. */
function matching(pairs: Node[], ctx: Ctx): boolean[] {
  if (!pairs.length || pairs.length % 2) fail('#VALUE!')
  let out: boolean[] | null = null
  for (let i = 0; i < pairs.length; i += 2) {
    const cells = list(pairs[i], ctx)
    const test = criterion(scalar(pairs[i + 1], ctx))
    const hits: boolean[] = cells.map(test)
    if (out && out.length !== hits.length) fail('#VALUE!')
    out = out ? out.map((h, j) => h && hits[j]) : hits
  }
  return out!
}
const picked = (values: Value[], hits: boolean[]): number[] =>
  values.flatMap((v, i) => {
    if (!hits[i]) return []
    if (v instanceof CellError) throw v
    return typeof v === 'number' ? [v] : []
  })

const round = (x: number, digits: number, how: (n: number) => number): number => {
  const f = 10 ** Math.trunc(digits)
  return (Math.sign(x) * how(tidy(Math.abs(x) * f))) / f
}

/** Where `want` is in a line: 0 exactly (wildcards for text), 1 the last one not above it, -1 the last not below it. */
function find(line: Value[], want: Value, type: number): number {
  if (want instanceof CellError) throw want
  if (type === 0) {
    const re = typeof want === 'string' && /[*?~]/.test(want) ? wildcard(want) : null
    return line.findIndex((v) => (re ? typeof v === 'string' && re.test(v) : v !== null && !(v instanceof CellError) && typeof v === typeof want && compare(v, want) === 0))
  }
  let best = -1
  for (let i = 0; i < line.length; i++) {
    const v = line[i]
    if (v === null || v instanceof CellError || typeof v !== typeof want) continue
    if (compare(v, want) * type <= 0) best = i
    else break
  }
  return best
}

const date = (v: Value) => {
  const n = Math.floor(num(v))
  return n < 0 || n > 2_958_465 ? fail('#NUM!') : n
}
const today = (ctx: Ctx) => {
  const d = new Date(ctx.now)
  return toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate())
}
/** `months` after a date, keeping to the month's last day. */
function addMonths(serial: number, months: number, end: boolean): number {
  const { y, m, d } = fromSerial(serial)
  const total = y * 12 + m - 1 + Math.trunc(months)
  const year = Math.floor(total / 12)
  const month = total - year * 12 + 1
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return date(toSerial(year, month, end ? last : Math.min(d, last)))
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** TEXT's common formats: numbers, percents, money and dates. */
export function formatNumber(n: number, code: string): string {
  if (/[ymdhs]/i.test(code.replace(/"[^"]*"/g, ''))) {
    const t = fromSerial(n)
    const two = (x: number) => String(x).padStart(2, '0')
    let hours = false
    return code.replace(/"([^"]*)"|yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s/gi, (tok, quoted: string | undefined) => {
      if (quoted !== undefined) return quoted
      const k = tok.toLowerCase()
      // "mm" after an hour is minutes.
      if ((k === 'mm' || k === 'm') && hours) return k === 'mm' ? two(t.mm) : String(t.mm)
      hours = k[0] === 'h' || (hours && k[0] === 's')
      const map: Record<string, string> = {
        yyyy: String(t.y), yy: two(t.y % 100), mmmm: MONTHS[t.m - 1], mmm: MONTHS[t.m - 1].slice(0, 3), mm: two(t.m), m: String(t.m),
        dddd: DAYS[t.weekday], ddd: DAYS[t.weekday].slice(0, 3), dd: two(t.d), d: String(t.d), hh: two(t.hh), h: String(t.hh), ss: two(t.ss), s: String(t.ss)
      }
      return map[k]
    })
  }
  const m = /^([^#0]*)([#0,]*)(\.0+)?(%?)([^#0]*)$/.exec(code)
  if (!m || (!m[2] && !m[3])) return code.replace(/"/g, '')
  const [, before, whole, decimals = '', pct, after] = m
  const places = Math.max(0, decimals.length - 1)
  const value = Math.abs(pct ? n * 100 : n)
  const fixed = round(value, places, Math.round).toFixed(places)
  const [int, frac] = fixed.split('.')
  const padded = int.padStart((whole.match(/0/g) ?? []).length, '0')
  const grouped = whole.includes(',') ? padded.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : padded
  const sign = n < 0 && Number(fixed) !== 0 ? '-' : ''
  return `${sign}${before.replace(/"/g, '')}${grouped}${frac ? `.${frac}` : ''}${pct}${after.replace(/"/g, '')}`
}

const one =
  (f: (v: Value) => Value, args = 1): Fn =>
  (a, ctx) => (need(a, args), f(scalar(a[0], ctx)))
const values = (a: Node[], ctx: Ctx) => a.map((x) => scalar(x, ctx))
const opt = (a: Node[], i: number, ctx: Ctx, fallback: number): number => (a.length > i ? num(scalar(a[i], ctx)) : fallback)

function stdev(ns: number[]): number {
  if (ns.length < 2) fail('#DIV/0!')
  const avg = mean(ns)
  return Math.sqrt(sum(ns.map((n) => (n - avg) ** 2)) / (ns.length - 1))
}
const nth = (a: Node[], ctx: Ctx, largest: boolean): number => {
  need(a, 2)
  const ns = numbers([a[0]], ctx).sort((x, y) => (largest ? y - x : x - y))
  const k = num(scalar(a[1], ctx))
  return ns[Math.ceil(k) - 1] ?? fail('#NUM!')
}

const textFind =
  (insensitive: boolean): Fn =>
  (a, ctx) => {
    need(a, 2, 3)
    const needle = str(scalar(a[0], ctx))
    const hay = str(scalar(a[1], ctx))
    const from = opt(a, 2, ctx, 1)
    if (from < 1 || from > hay.length + 1) fail('#VALUE!')
    let at: number
    if (insensitive) {
      const re = new RegExp(wildcard(needle).source.slice(1, -1), 'i')
      const found = re.exec(hay.slice(from - 1))
      at = found ? found.index + from - 1 : -1
    } else at = hay.indexOf(needle, from - 1)
    return at < 0 ? fail('#VALUE!') : at + 1
  }

const concat: Fn = (a, ctx) => a.flatMap((x) => list(x, ctx)).map(str).join('').slice(0, 32_767)

const FUNCTIONS: Record<string, Fn> = {
  SUM: (a, ctx) => sum(numbers(a, ctx)),
  AVERAGE: (a, ctx) => mean(numbers(a, ctx)),
  MIN: (a, ctx) => numbers(a, ctx).reduce((m, n) => Math.min(m, n), Infinity) % Infinity || 0,
  MAX: (a, ctx) => numbers(a, ctx).reduce((m, n) => Math.max(m, n), -Infinity) % Infinity || 0,
  COUNT: (a, ctx) =>
    a.reduce((n, x) => {
      const v = evaluate(x, ctx)
      return n + (isArea(v) ? v.area.flat().filter((c) => typeof c === 'number').length : typeof v === 'number' || (typeof v === 'string' && textNumber(v) !== null) ? 1 : 0)
    }, 0),
  COUNTA: (a, ctx) => a.flatMap((x) => list(x, ctx)).filter((v) => v !== null).length,
  COUNTIF: (a, ctx) => (need(a, 2), matching(a, ctx).filter(Boolean).length),
  COUNTIFS: (a, ctx) => matching(a, ctx).filter(Boolean).length,
  SUMIF: (a, ctx) => {
    need(a, 2, 3)
    return sum(picked(list(a[2] ?? a[0], ctx), matching(a.slice(0, 2), ctx)))
  },
  SUMIFS: (a, ctx) => sum(picked(list(a[0], ctx), matching(a.slice(1), ctx))),
  AVERAGEIF: (a, ctx) => {
    need(a, 2, 3)
    return mean(picked(list(a[2] ?? a[0], ctx), matching(a.slice(0, 2), ctx)))
  },
  IF: (a, ctx) => {
    need(a, 2, 3)
    if (bool(scalar(a[0], ctx))) return scalar(a[1], ctx) ?? 0
    return a.length > 2 ? (scalar(a[2], ctx) ?? 0) : false
  },
  IFS: (a, ctx) => {
    if (!a.length || a.length % 2) fail('#N/A')
    for (let i = 0; i < a.length; i += 2) if (bool(scalar(a[i], ctx))) return scalar(a[i + 1], ctx)
    return fail('#N/A')
  },
  AND: (a, ctx) => truths(a, ctx).every(Boolean),
  OR: (a, ctx) => truths(a, ctx).some(Boolean),
  NOT: one((v) => !bool(v)),
  IFERROR: (a, ctx) => {
    need(a, 2)
    try {
      const v = scalar(a[0], ctx)
      return v instanceof CellError ? scalar(a[1], ctx) : v
    } catch (err) {
      if (err instanceof CellError) return scalar(a[1], ctx)
      throw err
    }
  },
  ROUND: (a, ctx) => (need(a, 2), round(num(scalar(a[0], ctx)), num(scalar(a[1], ctx)), Math.round)),
  ROUNDUP: (a, ctx) => (need(a, 2), round(num(scalar(a[0], ctx)), num(scalar(a[1], ctx)), Math.ceil)),
  ROUNDDOWN: (a, ctx) => (need(a, 2), round(num(scalar(a[0], ctx)), num(scalar(a[1], ctx)), Math.floor)),
  INT: one((v) => Math.floor(num(v))),
  ABS: one((v) => Math.abs(num(v))),
  MOD: (a, ctx) => {
    need(a, 2)
    const [x, y] = values(a, ctx).map(num)
    return y === 0 ? fail('#DIV/0!') : x - y * Math.floor(x / y)
  },
  SQRT: one((v) => (num(v) < 0 ? fail('#NUM!') : Math.sqrt(num(v)))),
  POWER: (a, ctx) => {
    need(a, 2)
    const [x, y] = values(a, ctx).map(num)
    return finite(x ** y)
  },
  MEDIAN: (a, ctx) => {
    const ns = numbers(a, ctx).sort((x, y) => x - y)
    if (!ns.length) fail('#NUM!')
    const mid = ns.length >> 1
    return ns.length % 2 ? ns[mid] : (ns[mid - 1] + ns[mid]) / 2
  },
  STDEV: (a, ctx) => stdev(numbers(a, ctx)),
  LARGE: (a, ctx) => nth(a, ctx, true),
  SMALL: (a, ctx) => nth(a, ctx, false),
  RANK: (a, ctx) => {
    need(a, 2, 3)
    const x = num(scalar(a[0], ctx))
    const ns = numbers([a[1]], ctx)
    const up = opt(a, 2, ctx, 0) !== 0
    return ns.includes(x) ? 1 + ns.filter((n) => (up ? n < x : n > x)).length : fail('#N/A')
  },
  SUMPRODUCT: (a, ctx) => {
    if (!a.length) fail('#VALUE!')
    const lines = a.map((x) => list(x, ctx))
    if (lines.some((l) => l.length !== lines[0].length)) fail('#VALUE!')
    return sum(
      lines[0].map((_, i) =>
        lines.reduce((p, l) => {
          const v = l[i]
          if (v instanceof CellError) throw v
          return p * (typeof v === 'number' ? v : 0)
        }, 1)
      )
    )
  },
  INDEX: (a, ctx) => {
    need(a, 2, 3)
    const grid = table(a[0], ctx)
    let row = Math.trunc(num(scalar(a[1], ctx)))
    let col = Math.trunc(opt(a, 2, ctx, 1))
    // With one row, the single number is the column.
    if (a.length === 2 && grid.length === 1) [row, col] = [1, row]
    const v = grid[row - 1]?.[col - 1]
    return v === undefined ? fail('#REF!') : v
  },
  MATCH: (a, ctx) => {
    need(a, 2, 3)
    const at = find(list(a[1], ctx), scalar(a[0], ctx), Math.sign(opt(a, 2, ctx, 1)))
    return at < 0 ? fail('#N/A') : at + 1
  },
  VLOOKUP: (a, ctx) => {
    need(a, 3, 4)
    const grid = table(a[1], ctx)
    const col = Math.trunc(num(scalar(a[2], ctx)))
    if (col < 1) fail('#VALUE!')
    if (col > (grid[0]?.length ?? 0)) fail('#REF!')
    const near = a.length > 3 ? bool(scalar(a[3], ctx)) : true
    const at = find(grid.map((r) => r[0]), scalar(a[0], ctx), near ? 1 : 0)
    return at < 0 ? fail('#N/A') : grid[at][col - 1]
  },
  XLOOKUP: (a, ctx) => {
    need(a, 3, 4)
    const at = find(list(a[1], ctx), scalar(a[0], ctx), 0)
    if (at >= 0) return list(a[2], ctx)[at] ?? null
    return a.length > 3 ? scalar(a[3], ctx) : fail('#N/A')
  },
  LEFT: (a, ctx) => {
    need(a, 1, 2)
    const n = opt(a, 1, ctx, 1)
    return n < 0 ? fail('#VALUE!') : str(scalar(a[0], ctx)).slice(0, n)
  },
  RIGHT: (a, ctx) => {
    need(a, 1, 2)
    const n = opt(a, 1, ctx, 1)
    const s = str(scalar(a[0], ctx))
    return n < 0 ? fail('#VALUE!') : n === 0 ? '' : s.slice(-n)
  },
  MID: (a, ctx) => {
    need(a, 3)
    const [s, from, n] = values(a, ctx)
    if (num(from) < 1 || num(n) < 0) fail('#VALUE!')
    return str(s).substr(num(from) - 1, num(n))
  },
  LEN: one((v) => str(v).length),
  TRIM: one((v) => str(v).replace(/ +/g, ' ').replace(/^ | $/g, '')),
  UPPER: one((v) => str(v).toUpperCase()),
  LOWER: one((v) => str(v).toLowerCase()),
  PROPER: one((v) => str(v).toLowerCase().replace(/(?<!\p{L})\p{L}/gu, (c) => c.toUpperCase())),
  CONCAT: concat,
  CONCATENATE: concat,
  TEXTJOIN: (a, ctx) => {
    need(a, 3, 250)
    const sep = str(scalar(a[0], ctx))
    const skip = bool(scalar(a[1], ctx))
    return a.slice(2).flatMap((x) => list(x, ctx)).map(str).filter((s) => !skip || s !== '').join(sep).slice(0, 32_767)
  },
  SUBSTITUTE: (a, ctx) => {
    need(a, 3, 4)
    const [s, old, next] = values(a, ctx).map(str)
    if (!old) return s
    if (a.length === 3) return s.split(old).join(next).slice(0, 32_767)
    const which = num(scalar(a[3], ctx))
    if (which < 1) fail('#VALUE!')
    const parts = s.split(old)
    if (parts.length <= which) return s
    return parts.slice(0, which).join(old) + next + parts.slice(which).join(old)
  },
  FIND: textFind(false),
  SEARCH: textFind(true),
  VALUE: one((v) => num(v)),
  TEXT: (a, ctx) => {
    need(a, 2)
    const [v, code] = values(a, ctx)
    if (typeof v === 'string' && textNumber(v) === null) return v
    return formatNumber(num(v), str(code))
  },
  DATE: (a, ctx) => {
    need(a, 3)
    const [y, m, d] = values(a, ctx).map((v) => Math.trunc(num(v)))
    return date(toSerial(y < 1900 ? y + 1900 : y, m, d))
  },
  YEAR: one((v) => fromSerial(date(v)).y),
  MONTH: one((v) => fromSerial(date(v)).m),
  DAY: one((v) => fromSerial(date(v)).d),
  WEEKDAY: (a, ctx) => {
    need(a, 1, 2)
    const day = fromSerial(date(scalar(a[0], ctx))).weekday
    const type = opt(a, 1, ctx, 1)
    return type === 1 ? day + 1 : type === 2 ? ((day + 6) % 7) + 1 : type === 3 ? (day + 6) % 7 : fail('#NUM!')
  },
  TODAY: (a, ctx) => (need(a, 0), today(ctx)),
  NOW: (a, ctx) => {
    need(a, 0)
    const d = new Date(ctx.now)
    return today(ctx) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86_400
  },
  EDATE: (a, ctx) => (need(a, 2), addMonths(date(scalar(a[0], ctx)), num(scalar(a[1], ctx)), false)),
  EOMONTH: (a, ctx) => (need(a, 2), addMonths(date(scalar(a[0], ctx)), num(scalar(a[1], ctx)), true)),
  DATEDIF: (a, ctx) => {
    need(a, 3)
    const start = date(scalar(a[0], ctx))
    const end = date(scalar(a[1], ctx))
    if (start > end) fail('#NUM!')
    const s = fromSerial(start)
    const e = fromSerial(end)
    const months = (e.y - s.y) * 12 + e.m - s.m - (e.d < s.d ? 1 : 0)
    const unit = str(scalar(a[2], ctx)).toUpperCase()
    if (unit === 'D') return end - start
    if (unit === 'M') return months
    if (unit === 'Y') return Math.floor(months / 12)
    if (unit === 'YM') return months % 12
    if (unit === 'MD') return end - addMonths(start, months, false)
    if (unit === 'YD') return end - addMonths(start, Math.floor(months / 12) * 12, false)
    return fail('#NUM!')
  },
  NETWORKDAYS: (a, ctx) => {
    need(a, 2, 3)
    let from = date(scalar(a[0], ctx))
    let to = date(scalar(a[1], ctx))
    const sign = from <= to ? 1 : -1
    if (sign < 0) [from, to] = [to, from]
    if (to - from > 100_000) fail('#NUM!')
    const off = new Set(a.length > 2 ? numbers([a[2]], ctx).map(Math.floor) : [])
    let n = 0
    for (let d = from; d <= to; d++) {
      const day = fromSerial(d).weekday
      if (day !== 0 && day !== 6 && !off.has(d)) n++
    }
    return n * sign
  },
  PMT: (a, ctx) => {
    need(a, 3, 5)
    const [rate, n, pv] = [0, 1, 2].map((i) => num(scalar(a[i], ctx)))
    const fv = opt(a, 3, ctx, 0)
    const due = opt(a, 4, ctx, 0) ? 1 : 0
    if (n === 0) fail('#NUM!')
    if (rate === 0) return -(pv + fv) / n
    const f = (1 + rate) ** n
    return finite((-rate * (pv * f + fv)) / ((1 + rate * due) * (f - 1)))
  },
  FV: (a, ctx) => {
    need(a, 3, 5)
    const [rate, n, pmt] = [0, 1, 2].map((i) => num(scalar(a[i], ctx)))
    const pv = opt(a, 3, ctx, 0)
    const due = opt(a, 4, ctx, 0) ? 1 : 0
    if (rate === 0) return -(pv + pmt * n)
    const f = (1 + rate) ** n
    return finite(-(pv * f + (pmt * (1 + rate * due) * (f - 1)) / rate))
  },
  PV: (a, ctx) => {
    need(a, 3, 5)
    const [rate, n, pmt] = [0, 1, 2].map((i) => num(scalar(a[i], ctx)))
    const fv = opt(a, 3, ctx, 0)
    const due = opt(a, 4, ctx, 0) ? 1 : 0
    if (rate === 0) return -(fv + pmt * n)
    const f = (1 + rate) ** n
    return finite(-(fv + (pmt * (1 + rate * due) * (f - 1)) / rate) / f)
  }
}

function truths(a: Node[], ctx: Ctx): boolean[] {
  const out: boolean[] = []
  for (const x of a) {
    const v = evaluate(x, ctx)
    if (isArea(v)) {
      for (const c of v.area.flat()) {
        if (c instanceof CellError) throw c
        if (typeof c === 'number' || typeof c === 'boolean') out.push(Boolean(c))
      }
    } else out.push(bool(v))
  }
  return out.length ? out : fail('#VALUE!')
}

// --- Rewriting references

const endText = (e: End): string => (e.col === null ? '' : (e.absCol ? '$' : '') + colName(e.col)) + (e.row === null ? '' : (e.absRow ? '$' : '') + (e.row + 1))
const sheetPrefix = (name: string | undefined): string => (name === undefined ? '' : /^[A-Za-z_\u0080-￿][\w\u0080-￿]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? `${name}!` : `'${name.replace(/'/g, "''")}'!`)

function rewrite(formula: string, change: (ref: RefToken) => string | null): string {
  const lead = formula.startsWith('=') ? '=' : ''
  const body = formula.slice(lead.length)
  let out = ''
  let last = 0
  for (const t of tokens(body) ?? []) {
    if (t.type !== 'ref') continue
    const next = change(t)
    if (next === null) continue
    out += body.slice(last, t.start) + next
    last = t.end
  }
  return lead + out + body.slice(last)
}

const write = (ref: RefToken, a: End, b?: End): string => sheetPrefix(ref.sheet) + endText(a) + (b ? `:${endText(b)}` : '')

/** A formula copied `rows` down and `cols` across: its relative references move with it. */
export function shiftFormula(formula: string, rows: number, cols: number): string {
  return rewrite(formula, (ref) => {
    const move = (e: End): End => ({ ...e, row: e.row === null || e.absRow ? e.row : e.row + rows, col: e.col === null || e.absCol ? e.col : e.col + cols })
    const a = move(ref.a)
    const b = ref.b && move(ref.b)
    const out = [a, b].some((e) => e && ((e.row !== null && (e.row < 0 || e.row >= MAX_ROW)) || (e.col !== null && (e.col < 0 || e.col >= MAX_COL))))
    return out ? '#REF!' : write(ref, a, b)
  })
}

/** Rows or columns put in (`count` > 0) or taken out (< 0) at `at`, seen by a formula on sheet `here`. */
export function moveRefs(formula: string, here: string, edited: string, axis: 'row' | 'col', at: number, count: number): string {
  return rewrite(formula, (ref) => {
    if ((ref.sheet ?? here).toLowerCase() !== edited.toLowerCase()) return null
    const from = ref.a[axis]
    if (from === null) return null
    const to = ref.b?.[axis] ?? from
    let lo = Math.min(from, to)
    let hi = Math.max(from, to)
    if (count > 0) {
      if (lo >= at) lo += count
      if (hi >= at) hi += count
    } else {
      const gone = -count
      if (lo >= at && hi < at + gone) return '#REF!'
      lo = lo >= at + gone ? lo - gone : Math.min(lo, at)
      hi = hi >= at + gone ? hi - gone : Math.min(hi, at - 1)
    }
    const a = { ...ref.a, [axis]: lo }
    const b = ref.b && { ...ref.b, [axis]: hi }
    return write(ref, a, b)
  })
}

export function renameSheetIn(formula: string, from: string, to: string): string {
  return rewrite(formula, (ref) => (ref.sheet?.toLowerCase() === from.toLowerCase() ? sheetPrefix(to) + endText(ref.a) + (ref.b ? `:${endText(ref.b)}` : '') : null))
}
