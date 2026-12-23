import { boxesOf, fitOf, SERIES_COLOURS, SIZES, THEMES, type Box, type DeckSlide, type OttyDeck } from '../../shared/docs/deck'
import type { Picture } from './docx'

// A deck as a PowerPoint file (D-118b): real placeholders (so Outline view works), charts that keep their numbers,
// real tables and notes. Pictures arrive as PNG bytes, so nothing here ever opens a path or an address.

const inch = (px: number): number => px / 96
const pt = (px: number): number => px * 0.75
const at = (b: Box) => ({ x: inch(b.x), y: inch(b.y), w: inch(b.w), h: inch(b.h) })
const hex = (c: string): string => c.slice(1).toUpperCase()
/** PowerPoint takes one typeface a run, for Latin and Chinese alike. */
const face = (s: string): string => (/[⺀-鿿豈-﫿＀-￯]/.test(s) ? 'PingFang HK' : 'Arial')

/** **bold**, *italic* and `code` as runs. */
function runs(line: string): { text: string; bold?: boolean; italic?: boolean }[] {
  return line
    .split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/)
    .filter(Boolean)
    .map((t) =>
      t.startsWith('**') && t.length > 4 ? { text: t.slice(2, -2), bold: true } : t.length > 2 && t.startsWith('*') ? { text: t.slice(1, -1), italic: true } : t.length > 2 && t.startsWith('`') ? { text: t.slice(1, -1) } : { text: t }
    )
}

/** `pictures` has one entry for each slide with a picture, in order. */
export async function toPptx(deck: OttyDeck, pictures: (Picture | null)[] = []): Promise<Uint8Array> {
  const PptxGen = (await import('pptxgenjs')).default
  const pptx = new PptxGen()
  pptx.defineLayout({ name: 'OTTY', width: inch(1280), height: inch(720) })
  pptx.layout = 'OTTY'
  pptx.theme = { headFontFace: 'Arial', bodyFontFace: 'Arial' }
  const t = THEMES[deck.theme]

  // One master for each layout used: its title and words are placeholders, where the screen has them.
  for (const layout of new Set(deck.slides.map((s) => s.layout))) {
    const boxes = boxesOf(layout)
    const big = layout === 'title' || layout === 'section'
    const words = boxes.body ?? boxes.left ?? boxes.sub
    const holder = (name: string, type: 'title' | 'body', b: Box, size: number) => ({
      placeholder: { options: { name, type, ...at(b), fontSize: pt(size), color: hex(type === 'title' ? t.heading : t.text), bold: type === 'title', align: 'left' as const, valign: 'top' as const, margin: 0 }, text: '' }
    })
    pptx.defineSlideMaster({
      title: layout,
      background: { color: hex(t.bg) },
      objects: [...(boxes.title ? [holder('title', 'title', boxes.title, big ? SIZES[0].big : SIZES[0].title)] : []), ...(words ? [holder('body', 'body', words, SIZES[0].body)] : [])]
    })
  }

  let drawn = 0
  for (const s of deck.slides) {
    const slide = pptx.addSlide({ masterName: s.layout })
    add(slide, s, s.picture ? pictures[drawn++] : null)
    if (s.notes) slide.addNotes(s.notes)
  }

  function add(slide: ReturnType<typeof pptx.addSlide>, s: DeckSlide, picture: Picture | null | undefined): void {
    const boxes = boxesOf(s.layout)
    const size = SIZES[fitOf(s).step]
    const big = s.layout === 'title' || s.layout === 'section'
    const quote = s.layout === 'quote'
    const plain = { align: 'left' as const, valign: 'top' as const, margin: 0 }
    const holder = boxes.body ? 'body' : boxes.left ? 'left' : 'sub'
    if (boxes.title && s.title)
      slide.addText(runs(s.title).map((r) => ({ text: r.text, options: { italic: r.italic, fontFace: face(r.text) } })), {
        placeholder: 'title',
        ...at(boxes.title),
        ...plain,
        fontSize: pt(big ? size.big : size.title),
        color: hex(t.heading),
        bold: true
      })
    for (const field of ['sub', 'body', 'left', 'right'] as const) {
      const b = boxes[field]
      const lines = (field === 'sub' ? (s.sub ? [s.sub] : []) : (s[field] ?? [])).filter((l) => l.trim())
      if (!b || !lines.length) continue
      const bullets = field !== 'sub' && !quote
      const out = lines.flatMap((line, i) => {
        const level = line.startsWith('  ') ? 1 : 0
        const parts = runs(line.trim())
        return parts.map((r, k) => ({
          text: r.text,
          options: {
            bold: r.bold,
            italic: r.italic,
            fontFace: face(r.text),
            indentLevel: level,
            bullet: bullets ? { indent: pt(28) } : false,
            breakLine: k === parts.length - 1 && i < lines.length - 1
          }
        }))
      })
      slide.addText(out, {
        ...(field === holder ? { placeholder: 'body' } : {}),
        ...at(b),
        ...plain,
        fontSize: pt(quote && field === 'body' ? size.quote : size.body),
        color: hex(field === 'sub' ? t.muted : t.text),
        paraSpaceAfter: 6
      })
    }
    const main = boxes.main
    if (!main) return
    if (s.layout === 'chart' && s.chart) {
      const c = s.chart
      const type = c.type === 'pie' ? pptx.ChartType.pie : c.type === 'line' ? pptx.ChartType.line : pptx.ChartType.bar
      const data = (c.type === 'pie' ? c.series.slice(0, 1) : c.series).map((x) => ({ name: x.name || 'Series', labels: c.labels, values: x.values }))
      slide.addChart(type, data, {
        ...at(main),
        chartColors: SERIES_COLOURS.map(hex),
        showLegend: c.type === 'pie' || c.series.length > 1,
        legendPos: 'b',
        legendColor: hex(t.text),
        showPercent: c.type === 'pie',
        catAxisLabelColor: hex(t.text),
        valAxisLabelColor: hex(t.text),
        valGridLine: { color: hex(t.line), size: 0.5 },
        altText: s.title || 'Chart'
      })
    } else if (s.layout === 'table' && s.table) {
      const cell = (text: string, head: boolean) => ({ text, options: { bold: head, color: hex(head ? t.heading : t.text), fontFace: face(text) } })
      slide.addTable([s.table.columns.map((c) => cell(c, true)), ...s.table.rows.map((r) => r.map((c) => cell(c, false)))], {
        x: inch(main.x),
        y: inch(main.y),
        w: inch(main.w),
        fontSize: pt(Math.min(size.body, 22)),
        border: { type: 'solid', color: hex(t.line), pt: 0.75 }
      })
    } else if (s.layout === 'picture' && picture) {
      const k = Math.min(main.w / picture.width, main.h / picture.height)
      const w = picture.width * k
      const h = picture.height * k
      slide.addImage({ data: `image/png;base64,${Buffer.from(picture.png).toString('base64')}`, ...at({ x: main.x + (main.w - w) / 2, y: main.y + (main.h - h) / 2, w, h }), altText: s.title || 'Picture' })
    }
  }

  return (await pptx.write({ outputType: 'nodebuffer', compression: true })) as Uint8Array
}
