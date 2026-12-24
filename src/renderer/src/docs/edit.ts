// The editor's key rules on one block's Markdown (D-118), as pure functions: what Enter, Tab and the style keys make
// of it. Positions are offsets into the block.

export type BlockType = 'h1' | 'h2' | 'h3' | 'list' | 'quote' | 'code' | 'table' | 'rule' | 'p'

export function blockType(text: string): BlockType {
  if (/^(```|~~~|\$\$)/.test(text)) return 'code'
  if (text.startsWith('# ')) return 'h1'
  if (text.startsWith('## ')) return 'h2'
  if (/^#{3,6} /.test(text)) return 'h3'
  if (/^\s*([-*+]|\d+[.)])(\s|$)/.test(text) && !/^(-{3,}|\*{3,})\s*$/.test(text)) return 'list'
  if (text.startsWith('>')) return 'quote'
  if (/^\|.*\n\s*\|?\s*:?-+/.test(text)) return 'table'
  if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(text)) return 'rule'
  return 'p'
}

export interface Edit {
  text: string
  /** Where the caret (or the selection) goes. */
  from: number
  to: number
}

const at = (text: string, from: number, to = from): Edit => ({ text, from, to })

/** Enter: either new text in the same block, or the block cut in two (the caret starts the second). */
export type Entered = { edit: Edit } | { split: [string, string] }

const ITEM = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/

export function enter(text: string, from: number, to: number): Entered {
  const type = blockType(text)
  const head = text.slice(0, from)
  const tail = text.slice(to)
  const newline = { edit: at(`${head}\n${tail}`, from + 1) }
  if (type === 'code') {
    // Past the closing fence, Enter leaves the block.
    return from === text.length && /\n(```|~~~|\$\$)\s*$/.test(text) ? { split: [text, ''] } : newline
  }
  if (type === 'list' || type === 'quote') {
    const start = head.lastIndexOf('\n') + 1
    const end = text.indexOf('\n', from)
    const line = text.slice(start, end < 0 ? text.length : end)
    const mark = type === 'list' ? line.match(ITEM) : line.match(/^(>\s?)/)
    if (!mark) return newline
    // An empty item ends the list: what's after it starts a new block.
    if (line.slice(mark[0].length).trim() === '') return { split: [text.slice(0, start).replace(/\n$/, ''), end < 0 ? '' : text.slice(end + 1)] }
    const next = type === 'quote' ? '> ' : `${mark[1]}${mark[2].replace(/\d+/, (n) => String(Number(n) + 1))}${mark[3]}${mark[4] ? '[ ] ' : ''}`
    return { edit: at(`${head}\n${next}${tail}`, from + 1 + next.length) }
  }
  // The space stays with the first half, where it can't be seen, so Backspace puts the line back as it was.
  return { split: [head.replace(/\n+$/, '') + (/^ */.exec(tail)?.[0] ?? ''), tail.replace(/^\s+/, '')] }
}

/** Tab and ⇧Tab in a list: the lines in the selection, one level in or out. Null outside a list. */
export function indent(text: string, from: number, to: number, out: boolean): Edit | null {
  if (blockType(text) !== 'list') return null
  const start = text.lastIndexOf('\n', from - 1) + 1
  const end = text.indexOf('\n', to)
  const stop = end < 0 ? text.length : end
  const lines = text.slice(start, stop).split('\n')
  const step = /^\s*\d/.test(lines[0]) ? 3 : 2
  // The first item has nothing to sit under.
  if (!out && start === 0) return at(text, from, to)
  const moved = lines.map((l) => (out ? l.replace(new RegExp(`^ {1,${step}}`), '') : ' '.repeat(step) + l))
  const first = moved[0].length - lines[0].length
  const all = moved.join('\n').length - (stop - start)
  return at(text.slice(0, start) + moved.join('\n') + text.slice(stop), Math.max(start, from + first), Math.max(start, to + all))
}

/** ⌘B, ⌘I, ⌘⇧X: wraps the selection in the mark, or takes it off. */
export function wrap(text: string, from: number, to: number, mark: string): Edit {
  const n = mark.length
  if (text.slice(from - n, from) === mark && text.slice(to, to + n) === mark) return at(text.slice(0, from - n) + text.slice(from, to) + text.slice(to + n), from - n, to - n)
  return at(text.slice(0, from) + mark + text.slice(from, to) + mark + text.slice(to), from + n, to + n)
}

/** ⌘K: a link round the selection, with the caret where the address goes. */
export function link(text: string, from: number, to: number): Edit {
  const words = text.slice(from, to)
  const made = `${text.slice(0, from)}[${words}](https://)${text.slice(to)}`
  const url = from + words.length + 3
  return at(made, url, url + 'https://'.length)
}

/** ⌘⌥1–3 makes a heading; 0, or the same level again, a plain line. */
export function heading(text: string, level: number): string {
  const bare = text.replace(/^#{1,6}\s+/, '')
  return level && !text.startsWith(`${'#'.repeat(level)} `) ? `${'#'.repeat(level)} ${bare}` : bare
}

/** The nth checkbox of a list, ticked or cleared. */
export function toggleCheck(text: string, nth: number): string {
  let seen = -1
  return text.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/gm, (whole, a: string, mark: string, b: string) => (++seen === nth ? `${a}${mark === ' ' ? 'x' : ' '}${b}` : whole))
}

export interface Table {
  rows: string[][]
  /** The divider line's cells, which say how each column is aligned. */
  align: string[]
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim())

export function parseTable(text: string): Table {
  const [first, divider, ...rest] = text.split('\n')
  const head = cells(first)
  const fit = (row: string[]) => head.map((_, i) => row[i] ?? '')
  return { rows: [head, ...rest.map((l) => fit(cells(l)))], align: fit(cells(divider)).map((c) => c || '---') }
}

export function writeTable({ rows, align }: Table): string {
  const line = (row: string[]) => `| ${row.map((c) => c.replace(/(?<!\\)\|/g, '\\|')).join(' | ')} |`
  return [line(rows[0]), `|${align.join('|')}|`, ...rows.slice(1).map(line)].join('\n')
}
