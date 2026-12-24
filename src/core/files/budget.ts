import type { Extracted } from './extract'
import { t } from '../../shared/i18n'
import type { NotebookCell } from './notebook'

// Keeps attached documents inside the model's context window. v1 sends whole files when they fit,
// otherwise the first part, and says so to the user and the model. (v2: local retrieval, see D-6.)

/** Tokens for all of one message's documents together: about half of a 128K-token window. */
export const FILE_TOKEN_BUDGET = 48_000

/** The same share of any model's window: 48K of 128K, leaving room for the chat and the answer. */
export function fileBudget(contextTokens: number): number {
  return Math.floor(contextTokens * 0.375)
}

const WIDE = /[ᄀ-ᇿ⺀-鿿가-힯豈-﫿＀-￯]/

/** A rough token count: about one per CJK character, about four characters per token otherwise. */
export function estimateTokens(s: string): number {
  let wide = 0
  for (const ch of s) if (WIDE.test(ch)) wide++
  return Math.ceil(wide + (s.length - wide) / 4)
}

/** The longest start of `s` that fits in `tokens`. */
export function cutToTokens(s: string, tokens: number): string {
  let used = 0
  let i = 0
  for (const ch of s) {
    used += WIDE.test(ch) ? 1 : 0.25
    if (used > tokens) break
    i += ch.length
  }
  return s.slice(0, i)
}

/**
 * Shares the budget fairly: small files get all they need, and what's left is split evenly between the big ones.
 * Returns each item's allowance, in the same order.
 */
export function shareBudget(needs: number[], budget: number): number[] {
  const order = needs.map((need, i) => ({ need, i })).sort((a, b) => a.need - b.need)
  const out = new Array<number>(needs.length)
  let left = budget
  order.forEach(({ need, i }, k) => {
    const give = Math.min(need, Math.floor(left / (order.length - k)))
    out[i] = give
    left -= give
  })
  return out
}

export interface Fitted {
  /** The labelled block that goes into the user's message. */
  block: string
  /** Shown to the user when only part was read, e.g. "Otty read the first 40 of 120 pages." */
  note?: string
  pages?: number
  /** A file too long to send whole: all its parts, for `read_file` (`library.ts`). */
  long?: string[]
}

/** Code is sent with line numbers, `  42│ x = 1`, so answers can point to real lines. */
export function numberLines(text: string): string[] {
  const lines = text.split('\n')
  const width = String(lines.length).length
  return lines.map((l, i) => `${String(i + 1).padStart(width)}│ ${l}`)
}

/** The marker for a notebook cell: `--- cell 3 · code [7] ---` or `--- cell 4 · notes ---`. */
function cellMarker(i: number, c: NotebookCell): string {
  return `--- cell ${i + 1} · ${c.type}${c.count !== undefined ? ` [${c.count}]` : ''} ---`
}

/** Text with no pages of its own, in parts of about this size, cut at line breaks. */
const PART_CHARS = 3000
const LINES = 60

function split(text: string): string[] {
  const out: string[] = []
  let part = ''
  for (const line of text.split('\n')) {
    if (part && part.length + line.length > PART_CHARS) {
      out.push(part)
      part = ''
    }
    // A single enormous line is cut where it stands.
    for (let i = 0; i < line.length; i += PART_CHARS) {
      if (i) out.push(part)
      part = i ? line.slice(i, i + PART_CHARS) : part + (part ? '\n' : '') + line.slice(0, PART_CHARS)
    }
  }
  if (part) out.push(part)
  return out
}

const paged = (doc: Extracted): doc is Extract<Extracted, { pages: string[] }> => 'pages' in doc

/** The parts a document is read by, without their markers: pages, slides, rows, cells, lines or stretches of text. */
function partsOf(doc: Extracted): string[] {
  if (paged(doc)) return doc.pages
  if (doc.kind === 'notebook') return doc.cells.map((c, i) => `${cellMarker(i, c)}\n${c.text}`)
  if (doc.kind === 'code') {
    const lines = numberLines(doc.text)
    return Array.from({ length: Math.ceil(lines.length / LINES) }, (_, i) => lines.slice(i * LINES, (i + 1) * LINES).join('\n'))
  }
  return split(doc.text)
}

/** A part's marker, where it doesn't carry its own. */
const marked = (doc: Extracted, part: string, i: number): string => (doc.kind === 'pdf' ? `--- page ${i + 1} ---\n${part}` : part)

/** Everything a document says, as it's sent when it fits. */
function whole(doc: Extracted): string {
  if (doc.kind === 'code') return numberLines(doc.text).join('\n')
  if (doc.kind === 'pdf' || doc.kind === 'notebook') return partsOf(doc).map((p, i) => marked(doc, p, i)).join('\n')
  return paged(doc) ? doc.pages.join('\n\n') : doc.text
}

const plural = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`

/** The file's label: `[File 1: report.pdf · 12 pages]`, `[File 2: train.py · Python · 240 lines]`. */
function headOf(n: number, name: string, doc: Extracted): string {
  if (doc.kind === 'pdf') return `[File ${n}: ${name} · ${plural(doc.pages.length, 'page')}]`
  if (doc.kind === 'pptx') return `[File ${n}: ${name} · ${plural(doc.pages.length, 'slide')}]`
  if (doc.kind === 'xlsx') return `[File ${n}: ${name} · ${plural(doc.sheets, 'sheet')}]`
  if (doc.kind === 'notebook') return `[File ${n}: ${name} · ${doc.lang} notebook · ${plural(doc.cells.length, 'cell')}]`
  if (doc.kind === 'code') return `[File ${n}: ${name} · ${doc.lang} · ${plural(doc.text.split('\n').length, 'line')}]`
  return `[File ${n}: ${name}]`
}

/** Tells the model what was hidden, so "what's my key?" gets an honest answer. */
function hiddenLine(doc: Extracted): string {
  const hidden = 'hidden' in doc ? doc.hidden : 0
  return hidden ? `\n(Otty replaced ${plural(hidden, 'thing')} that looked like a key or password with [hidden key] before sending. You can't see them.)` : ''
}

/** What couldn't be read at all, told to the model and to the user. */
function partly(doc: Extracted): { line: string; note?: string } {
  if (doc.kind === 'pdf' && doc.onlyFirst) return { line: '\n(Only the first page could be read.)', note: t('Only the first page could be read. Export it as a PDF for all of it.') }
  if (doc.kind === 'pdf' && doc.scansLeft) {
    return { line: `\n(${plural(doc.scansLeft, 'scanned page')} past the limit weren't read.)`, note: t('Some scanned pages weren’t read. {count} were left out.', { count: doc.scansLeft }) }
  }
  if (doc.kind === 'xlsx' && doc.leftOut) {
    const { sheets, cells } = doc.leftOut
    return {
      line: `\n(This workbook is very big: ${plural(sheets, 'sheet')} and ${plural(cells, 'cell')} weren't read.)`,
      note: t('This workbook is very big. {sheets} sheets and {cells} cells were left out.', { sheets, cells })
    }
  }
  return { line: '' }
}

/** A short line that looks like a heading, else nothing. */
function titleOf(doc: Extracted, part: string, i: number): string {
  if (doc.kind === 'pptx' || doc.kind === 'xlsx') return doc.titles[i] ?? ''
  const lines = part.split('\n')
  const line = lines.find((l) => /^#{1,4}\s/.test(l)) ?? (doc.kind === 'code' ? lines.find((l) => /│ *(?:export |async )*(?:def|class|function|func|fn)\b/.test(l)) : lines.find((l) => l.trim()))
  const title = (line ?? '').replace(/^\s*\d+│/, '').replace(/^#+/, '').trim()
  return title.length <= 80 ? title : ''
}

/** Headings by part number, as many as fit. */
function outline(doc: Extracted, parts: string[], tokens: number): string {
  const lines: string[] = []
  let last = ''
  let used = 0
  for (let i = 0; i < parts.length; i++) {
    const title = titleOf(doc, parts[i], i)
    if (!title || title === last) continue
    last = title
    const line = `${i + 1}: ${title}`
    used += estimateTokens(line)
    if (used > tokens) {
      lines.push('…')
      break
    }
    lines.push(line)
  }
  return lines.length ? `Outline (page: heading):\n${lines.join('\n')}\n` : ''
}

/**
 * Formats one document as a labelled block. One longer than `allowance` tokens sends its outline and its first parts,
 * and keeps everything for `read_file`: nothing is thrown away.
 */
export function fitDocument(n: number, name: string, doc: Extracted, allowance: number): Fitted {
  const cut = partly(doc)
  const head = headOf(n, name, doc) + hiddenLine(doc) + cut.line
  const pages = doc.kind === 'pdf' || doc.kind === 'pptx' ? doc.pages.length : undefined
  const body = whole(doc)
  if (estimateTokens(body) <= allowance) return { block: `${head}\n${body}\n[End of file ${n}]`, pages, ...(cut.note ? { note: cut.note } : {}) }

  const parts = partsOf(doc)
  const half = Math.floor(allowance / 2)
  const kept: string[] = []
  let used = 0
  for (const [i, part] of parts.entries()) {
    const next = marked(doc, part, i)
    const cost = estimateTokens(next)
    if (used + cost > half) {
      // Always send something: the start of the first part if even that doesn't fit.
      if (!kept.length) {
        const start = cutToTokens(next, half)
        kept.push(start.slice(0, start.lastIndexOf('\n')) || start)
      }
      break
    }
    kept.push(next)
    used += cost
  }
  const read = kept.length
  const total = parts.length
  const tool = `(This file is long: only its outline and the first ${read} of its ${total} pages are here. Read the rest with the read_file tool, file "${name}", with find "words" or pages "12-15". Don't guess at what you haven't read.)`
  const note =
    doc.kind === 'pdf'
      ? t('Otty read the first {read} of {total} pages, and can look up the rest.', { read, total })
      : t('This file is long. Otty read the start and can look up the rest.')
  return {
    block: `${head}\n${tool}\n${outline(doc, parts, Math.floor(allowance / 4))}${kept.join('\n')}\n[End of what was included from file ${n}]`,
    note: cut.note ? `${cut.note} ${note}` : note,
    pages,
    long: parts
  }
}

export function documentTokens(doc: Extracted): number {
  return estimateTokens(whole(doc))
}

export interface FileInput {
  name: string
  doc?: Extracted
  /** A picture's data URL. */
  image?: string
}

export interface FileOutput {
  /** The label (and, for documents, the text) that goes into the user's message. */
  text: string
  image?: string
  note?: string
  pages?: number
  long?: string[]
}

/** Numbers one message's files and fits their documents into the shared budget. */
export function fitFiles(files: FileInput[], budget = FILE_TOKEN_BUDGET): FileOutput[] {
  const allowances = shareBudget(
    files.map((f) => (f.doc ? documentTokens(f.doc) : 0)),
    budget
  )
  return files.map((f, i) => {
    if (!f.doc) return { text: `[File ${i + 1}: ${f.name} · a picture, attached]`, image: f.image }
    const { block, ...rest } = fitDocument(i + 1, f.name, f.doc, allowances[i])
    return { text: block, ...rest }
  })
}

/** The start of some documents' words, enough to tell which language they're in. Code's own words don't count. */
export function sampleText(docs: (Extracted | undefined)[], chars = 2000): string {
  let out = ''
  for (const doc of docs) {
    if (!doc || doc.kind === 'code') continue
    const text = paged(doc) ? doc.pages.join('\n') : doc.kind === 'notebook' ? doc.cells.filter((c) => c.type === 'notes').map((c) => c.text).join('\n') : doc.text
    out += text.slice(0, chars - out.length) + '\n'
    if (out.length >= chars) break
  }
  return out.trim()
}
