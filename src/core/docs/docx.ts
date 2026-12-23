import type { BlockContent, DefinitionContent, List, PhrasingContent, RootContent } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { isDrawn } from '../../shared/docs/blocks'

// A document as a Word file (D-118), with real Word styles so it can be restyled there. Otty is never named in it.

export interface Picture {
  png: Uint8Array
  width: number
  height: number
}

const FONT = { ascii: 'Calibri', hAnsi: 'Calibri', cs: 'Calibri', eastAsia: 'PingFang HK' }
const MONO = { ascii: 'Menlo', hAnsi: 'Menlo', cs: 'Menlo', eastAsia: 'PingFang HK' }
const WIDE = 600
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath)

export async function toDocx(markdown: string, pictures: (Picture | null)[] = []): Promise<Buffer> {
  const d = await import('docx')
  const source = markdown.replace(/\r\n?/g, '\n')
  let drawn = 0
  let titled = false
  let lists = 0

  type Look = { bold?: boolean; italics?: boolean; strike?: boolean; style?: string }
  const inline = (nodes: PhrasingContent[], look: Look = {}): InstanceType<typeof d.TextRun | typeof d.ExternalHyperlink>[] =>
    nodes.flatMap((n) => {
      switch (n.type) {
        case 'text':
          return [new d.TextRun({ ...look, text: n.value.replace(/\n/g, ' ') })]
        case 'strong':
          return inline(n.children, { ...look, bold: true })
        case 'emphasis':
          return inline(n.children, { ...look, italics: true })
        case 'delete':
          return inline(n.children, { ...look, strike: true })
        case 'inlineCode':
        case 'inlineMath':
          return [new d.TextRun({ ...look, text: n.value, font: MONO })]
        case 'break':
          return [new d.TextRun({ break: 1 })]
        case 'html':
          return /^<br\s*\/?>$/i.test(n.value) ? [new d.TextRun({ break: 1 })] : [new d.TextRun({ ...look, text: n.value })]
        case 'link':
          return /^(https?:|mailto:)/i.test(n.url) ? [new d.ExternalHyperlink({ link: n.url, children: inline(n.children, { ...look, style: 'Hyperlink' }) as InstanceType<typeof d.TextRun>[] })] : inline(n.children, look)
        case 'image':
          return n.alt ? [new d.TextRun({ ...look, text: n.alt })] : []
        default:
          return 'children' in n ? inline(n.children as PhrasingContent[], look) : []
      }
    })

  type Item = InstanceType<typeof d.Paragraph | typeof d.Table>

  const list = (node: List, level: number, instance: number): Item[] =>
    node.children.flatMap((item) => {
      const box = item.checked === null || item.checked === undefined ? [] : [new d.TextRun(item.checked ? '☑ ' : '☐ ')]
      let first = true
      return item.children.flatMap((child): Item[] => {
        if (child.type === 'list') return list(child, Math.min(level + 1, 8), instance)
        if (child.type !== 'paragraph') return block(child)
        const marker = !first ? {} : box.length ? {} : node.ordered ? { numbering: { reference: 'numbers', level, instance } } : { bullet: { level } }
        const p = new d.Paragraph({ ...marker, ...(first && !box.length ? {} : { indent: { left: 720 * (level + 1) } }), children: [...(first ? box : []), ...inline(child.children)] })
        first = false
        return [p]
      })
    })

  const picture = (): Item[] => {
    const p = pictures[drawn++]
    if (!p) return []
    const scale = Math.min(1, WIDE / p.width)
    return [new d.Paragraph({ children: [new d.ImageRun({ type: 'png', data: p.png, transformation: { width: Math.round(p.width * scale), height: Math.round(p.height * scale) } })] })]
  }

  function block(node: RootContent | BlockContent | DefinitionContent): Item[] {
    const at = node.position
    if (at && isDrawn(source.slice(at.start.offset, at.end.offset))) {
      const made = picture()
      if (made.length || node.type !== 'code') return made
    }
    switch (node.type) {
      case 'heading': {
        const title = node.depth === 1 && !titled
        titled = true
        const heading = title ? d.HeadingLevel.TITLE : [d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3][Math.min(node.depth, 3) - 1]
        return [new d.Paragraph({ heading, children: inline(node.children) })]
      }
      case 'paragraph':
        return [new d.Paragraph({ children: inline(node.children) })]
      case 'blockquote':
        return node.children.flatMap((c) => (c.type === 'paragraph' ? [new d.Paragraph({ style: 'Quote', children: inline(c.children) })] : block(c)))
      case 'list':
        return list(node, 0, lists++)
      case 'code':
      case 'math':
        return [new d.Paragraph({ style: 'Code', children: node.value.split('\n').map((line, i) => new d.TextRun({ text: line, ...(i ? { break: 1 } : {}) })) })]
      case 'thematicBreak':
        return [new d.Paragraph({ thematicBreak: true })]
      case 'table':
        return [
          new d.Table({
            width: { size: 100, type: d.WidthType.PERCENTAGE },
            rows: node.children.map(
              (row, r) => new d.TableRow({ tableHeader: r === 0, children: row.children.map((cell) => new d.TableCell({ children: [new d.Paragraph({ children: inline(cell.children, { bold: r === 0 }) })] })) })
            )
          }),
          new d.Paragraph({})
        ]
      case 'html':
        return [new d.Paragraph({ text: node.value })]
      default:
        return []
    }
  }

  const children = parser.parse(source).children.flatMap(block)
  const heading = (size: number) => ({ run: { font: FONT, size, bold: true, color: '222222' }, paragraph: { spacing: { before: 240, after: 120 } } })
  const doc = new d.Document({
    creator: '',
    styles: {
      default: {
        document: { run: { font: FONT, size: 22 }, paragraph: { spacing: { after: 160, line: 276, lineRule: d.LineRuleType.AUTO } } },
        title: heading(40),
        heading1: heading(32),
        heading2: heading(28),
        heading3: heading(24)
      },
      paragraphStyles: [
        { id: 'Quote', name: 'Quote', basedOn: 'Normal', quickFormat: true, run: { italics: true, color: '555555' }, paragraph: { indent: { left: 567 } } },
        { id: 'Code', name: 'Code', basedOn: 'Normal', quickFormat: true, run: { font: MONO, size: 19 }, paragraph: { indent: { left: 284 }, spacing: { line: 240, lineRule: d.LineRuleType.AUTO } } }
      ]
    },
    numbering: {
      config: [
        {
          reference: 'numbers',
          levels: Array.from({ length: 9 }, (_, level) => ({ level, format: d.LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: d.AlignmentType.START, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } }))
        }
      ]
    },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, children }]
  })
  return d.Packer.toBuffer(doc)
}
