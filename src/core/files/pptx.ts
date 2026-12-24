import { FileError } from './errors'
import { isOle, openPackage, type Package } from './ooxml'
import { all, child, children, elements, relId, textOf, type XmlNode } from './xml'
import { t } from '../../shared/i18n'

// A PowerPoint deck as words: each slide's text in reading order, its tables, chart numbers, pictures' descriptions
// and notes. No Electron imports.

export interface Slide {
  title: string
  hidden: boolean
  /** Text, tables, charts and pictures, top to bottom. Empty for a hidden slide. */
  body: string[]
  notes: string
}

const cellText = (s: string) => s.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()

export function markdownTable(rows: string[][]): string {
  const width = Math.max(0, ...rows.map((r) => r.length))
  if (!width) return ''
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => cellText(r[i] ?? '')).join(' | ')} |`
  return [line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n')
}

const paragraphs = (body: XmlNode | undefined): string =>
  children(body, 'p')
    .map((p) => elements(p).map((r) => (r.tag === 'br' ? '\n' : textOf(child(r, 't')))).join(''))
    .filter((s) => s.trim())
    .join('\n')

function chartText(chart: XmlNode): string {
  const points = (n: XmlNode | undefined) => {
    const out: string[] = []
    for (const pt of all(n, 'pt')) out[Number(pt.attrs.idx)] ??= textOf(child(pt, 'v'))
    return out
  }
  const series = all(chart, 'ser').slice(0, 20).map((s, i) => ({
    name: textOf(all(child(s, 'tx'), 'v')[0]) || `Series ${i + 1}`,
    cats: points(child(s, 'cat') ?? child(s, 'xVal')),
    vals: points(child(s, 'val') ?? child(s, 'yVal'))
  }))
  const length = Math.min(500, Math.max(0, ...series.map((s) => Math.max(s.cats.length, s.vals.length))))
  if (!length) return ''
  const rows = [['', ...series.map((s) => s.name)]]
  for (let i = 0; i < length; i++) rows.push([series.find((s) => s.cats[i])?.cats[i] ?? String(i + 1), ...series.map((s) => s.vals[i] ?? '')])
  return `Chart:\n${markdownTable(rows)}`
}

interface Block {
  x: number
  y: number
  text: string
  title?: boolean
}

/** Shapes less than this far apart vertically (0.1 inch) read as one row. */
const ROW = 91_440

function blocks(pkg: Package, parent: XmlNode | undefined, rels: ReturnType<Package['rels']>): Block[] {
  const out: Block[] = []
  let last = { x: 0, y: 0 }
  for (const shape of elements(parent)) {
    const off = child(child(shape, 'spPr') ?? child(shape, 'grpSpPr') ?? shape, 'xfrm', 'off')
    // A placeholder can take its place from the layout: it stays after the shape before it.
    const at = off ? { x: Number(off.attrs.x), y: Number(off.attrs.y) } : last
    let text = ''
    let title = false
    if (shape.tag === 'sp') {
      title = /^(title|ctrTitle)$/.test(child(shape, 'nvSpPr', 'nvPr', 'ph')?.attrs.type ?? '')
      text = paragraphs(child(shape, 'txBody'))
    } else if (shape.tag === 'graphicFrame') {
      const data = child(shape, 'graphic', 'graphicData')
      const table = child(data, 'tbl')
      if (table) text = markdownTable(children(table, 'tr').map((tr) => children(tr, 'tc').map((tc) => paragraphs(child(tc, 'txBody')))))
      const chart = child(data, 'chart')
      const part = chart && pkg.xml(rels.get(relId(chart.attrs) ?? '')?.target ?? '')
      if (part) text = chartText(part)
    } else if (shape.tag === 'pic') {
      const described = child(shape, 'nvPicPr', 'cNvPr')?.attrs.descr?.trim()
      if (described) text = `[Picture: ${described.replace(/\s+/g, ' ')}]`
    } else if (shape.tag === 'grpSp') {
      text = blocks(pkg, shape, rels).map((b) => b.text).join('\n')
    } else continue
    last = at
    if (text) out.push({ ...at, text, title })
  }
  return out.sort((a, b) => Math.round(a.y / ROW) - Math.round(b.y / ROW) || a.x - b.x)
}

const MAX_SLIDES = 500

export function readPptx(bytes: Uint8Array): Slide[] {
  if (isOle(bytes)) throw new FileError(t('This presentation has a password, so Otty can’t open it.'))
  try {
    const pkg = openPackage(bytes)
    const presentation = child(pkg.xml('ppt/presentation.xml') ?? undefined, 'presentation')
    if (!presentation) throw new Error('no presentation')
    const rels = pkg.rels('ppt/presentation.xml')
    return children(child(presentation, 'sldIdLst'), 'sldId').slice(0, MAX_SLIDES).map((id): Slide => {
      const path = rels.get(relId(id.attrs) ?? '')?.target ?? ''
      const slide = child(pkg.xml(path) ?? undefined, 'sld')
      if (!slide) throw new Error('missing slide')
      const own = pkg.rels(path)
      const shapes = blocks(pkg, child(slide, 'cSld', 'spTree'), own)
      const title = (shapes.find((b) => b.title)?.text ?? '').replace(/\s+/g, ' ')
      if (/^(0|false)$/.test(slide.attrs.show ?? '')) return { title, hidden: true, body: [], notes: '' }
      const notesPath = [...own.values()].find((r) => r.type === 'notesSlide')?.target
      const notes = notesPath ? all(pkg.xml(notesPath) ?? undefined, 'sp').filter((s) => child(s, 'nvSpPr', 'nvPr', 'ph')?.attrs.type === 'body') : []
      return { title, hidden: false, body: shapes.filter((b) => !b.title).map((b) => b.text), notes: notes.map((s) => paragraphs(child(s, 'txBody'))).join('\n') }
    })
  } catch (err) {
    if (err instanceof FileError) throw err
    throw new FileError(t('Otty couldn’t open this presentation. It may be damaged.'))
  }
}
