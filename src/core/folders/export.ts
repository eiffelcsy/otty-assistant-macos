import { writeXlsx, type XCell } from '../files/xlsx'
import { toDocx } from '../docs/docx'
import { richFormats } from '../copyFormats'
import { folderShell } from '.'
import { Refused } from './guard'

// An Otty document as a file of the kind its new name ends in.

const cells = (line: string): XCell[] =>
  line
    .replace(/^\s*\||\|\s*$/g, '')
    .split('|')
    .map((v) => {
      const s = v.trim().replace(/\*\*/g, '')
      return /^-?\d+(\.\d+)?$/.test(s) ? { v: Number(s), type: 'number' } : { v: s, type: 'text' }
    })

/** One sheet for each table in the document. */
function workbook(body: string): Buffer {
  const tables = body.match(/(^[ \t]*\|.*\|[ \t]*(\n|$))+/gm) ?? []
  if (!tables.length) throw new Refused('That document has no tables to put in a workbook.')
  const sheets = tables.map((table, i) => ({
    name: `Table ${i + 1}`,
    hidden: false,
    merges: [],
    widths: [],
    rows: table.trim().split('\n').filter((l) => !/^[\s|:-]+$/.test(l)).map(cells)
  }))
  return Buffer.from(writeXlsx({ dates1904: false, sheets }))
}

/** One slide for each heading, with the lines under it. */
async function slides(title: string, body: string): Promise<Buffer> {
  const Deck = (await import('pptxgenjs')).default
  const deck = new Deck()
  for (const part of body.split(/^(?=#{1,3} )/m).filter((p) => p.trim())) {
    const [head, ...rest] = part.trim().split('\n')
    const slide = deck.addSlide()
    slide.addText(head.startsWith('#') ? head.replace(/^#+\s*/, '') : title, { x: 0.5, y: 0.3, w: 9, h: 0.9, fontSize: 28, bold: true })
    const lines = (head.startsWith('#') ? rest : [head, ...rest]).map((l) => l.replace(/^\s*[-*]\s+|\*\*/g, '')).filter((l) => l.trim())
    if (lines.length) slide.addText(lines.join('\n'), { x: 0.5, y: 1.4, w: 9, h: 3.8, fontSize: 16, valign: 'top' })
  }
  return (await deck.write({ outputType: 'nodebuffer' })) as Buffer
}

export async function exportAs(path: string, title: string, body: string): Promise<Buffer> {
  const ext = path.split('.').at(-1)?.toLowerCase()
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') return Buffer.from(`${body}\n`, 'utf8')
  if (ext === 'docx') return toDocx(body)
  if (ext === 'xlsx') return workbook(body)
  if (ext === 'pptx') return slides(title, body)
  const pdf = ext === 'pdf' ? folderShell().pdf : undefined
  if (pdf) return Buffer.from(await pdf(richFormats(body).html))
  throw new Refused(ext === 'pdf' ? 'A PDF can only be made on a Mac.' : 'A document can be saved as .docx, .xlsx, .pptx, .pdf or .md.')
}
