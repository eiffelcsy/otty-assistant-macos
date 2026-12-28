import { cleanMermaid, shortError, svgDataUrl, type DrawingKind } from '../../../shared/drawing'
import { deckDiagrams, deckHtml, parseSlides, type Deck, type SlideTheme } from '../../../shared/slides'
import { sanitizeSvg, svgSize } from './sanitize'
import { sanitizePage } from './pageSanitize'
import { MAX_PAGE_CHARS, parsePage, type PageSize } from '../../../shared/page'

// Turns a drawing block into something to show (D-30). Mermaid is loaded the first time a diagram appears, so
// nobody pays for it until then. Results are cached by their text and theme: a re-render while an answer
// streams, or reopening a chat, doesn't draw them again.

export interface Picture {
  kind: 'picture'
  dataUrl: string
  width: number
  height: number
  /** A page's cleaned HTML, which is what gets saved. */
  page?: { html: string; size: PageSize }
  /** A made picture's service and model. */
  by?: string
}

export interface Slides {
  kind: 'slides'
  deck: Deck
  /** One self-contained fragment per slide (styles included), for the card and the bigger view. */
  pages: string[]
  /** The whole deck as one document, for Save as PDF. */
  html: string
}

export type Drawn = Picture | Slides | { kind: 'error'; error: string }

/** A deck's colours, plus the chart series and the ink that sits on them (D-70). */
export interface DrawTheme extends SlideTheme {
  series: string[]
  ink: string
}

/** The app's own colours, read from its tokens, so drawings look like Otty in light and dark. */
export function theme(): DrawTheme {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  return {
    // Meadow first, so one series wears Otty’s green; this order is checked for colour-blind separation in both themes.
    series: [6, 1, 2, 3, 4, 5].map((i) => v(`--chart-${i}`, 'CanvasText')),
    ink: v('--brand-ink', 'Canvas'),
    bg: v('--bg', 'Canvas'),
    surface: v('--surface', 'Canvas'),
    text: v('--text', 'CanvasText'),
    heading: v('--heading', 'CanvasText'),
    muted: v('--text-2', 'GrayText'),
    brand: v('--brand', 'CanvasText'),
    accent: v('--accent', 'CanvasText'),
    hairline: v('--hairline-strong', 'GrayText'),
    font: v('--font', 'system-ui, sans-serif')
  }
}

type Mermaid = typeof import('mermaid').default
let loading: Promise<Mermaid> | null = null
const loadMermaid = () => (loading ??= import('mermaid').then((m) => m.default))

/** Mermaid draws one diagram at a time. */
let queue: Promise<unknown> = Promise.resolve()
let nextId = 0

async function mermaidSvg(code: string, t: DrawTheme): Promise<string> {
  const mermaid = await loadMermaid()
  const run = queue.then(async () => {
    const clean = cleanMermaid(code)
    const chart = clean.trimStart().startsWith('xychart')
    mermaid.initialize(mermaidConfig(t, chart ? chartSize(clean) : undefined))
    const { svg } = await mermaid.render(`otty-drawing-${nextId++}`, clean)
    return chart ? tidyChart(svg, t.hairline) : svg
  })
  queue = run.catch(() => {})
  return run
}

/** A chart is as wide as its labels need: shown in the same card, few labels come out large and many still fit. */
export function chartSize(code: string): { width: number; height: number } {
  const labels = code.match(/^\s*x-axis[^[\n]*\[(.*)\]/m)?.[1].match(/"[^"]*"|[^,"\s][^,"]*/g) ?? []
  const longest = Math.max(0, ...labels.map((l) => l.replace(/"/g, '').trim().length))
  const width = Math.round(Math.min(Math.max(90 + labels.length * (longest * 6.5 + 12), 380), 760))
  return { width, height: Math.max(Math.round(width * 0.62), 240) }
}

/** What Mermaid has no setting for on an xychart: thousands separators, room at the edges, soft bar corners and faint gridlines. */
export function tidyChart(svg: string, hairline: string): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  const box = root.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  if (doc.querySelector('parsererror') || box?.length !== 4) return svg
  const [x, y, width, height] = [box[0] - 12, box[1] - 12, box[2] + 24, box[3] + 24]
  root.setAttribute('viewBox', `${x} ${y} ${width} ${height}`)
  if (/^[\d.]+(px)?$/.test(root.getAttribute('width') ?? '')) root.setAttribute('width', String(width))
  if (root.hasAttribute('height')) root.setAttribute('height', String(height))
  const style = root.getAttribute('style')
  if (style) root.setAttribute('style', style.replace(/max-width:\s*[\d.]+px/, `max-width: ${width}px`))

  const ticks = [...root.querySelectorAll('g.left-axis g.label text')]
  for (const t of ticks) {
    const text = t.textContent ?? ''
    if (/^-?\d{4,}(\.\d+)?$/.test(text)) t.textContent = Number(text).toLocaleString('en')
  }

  // An xychart comes without a stylesheet, so themeCSS can’t round its bars.
  for (const bar of root.querySelectorAll('g[class^="bar-plot-"] rect')) bar.setAttribute('rx', '4')

  const background = root.querySelector('rect.background')
  if (!background) return new XMLSerializer().serializeToString(root)
  for (const [name, value] of Object.entries({ x, y, width, height })) background.setAttribute(name, String(value))
  // The plot runs along the bottom axis's line, "M x1,y L x2,y".
  const across = root.querySelector('g.bottom-axis g.axis-line path')?.getAttribute('d')?.match(/-?[\d.]+/g)
  if (across?.length === 4) {
    const lines = ticks.flatMap((t) => {
      const at = t.getAttribute('transform')?.match(/translate\(\s*-?[\d.]+[\s,]+(-?[\d.]+)/)?.[1]
      if (at === undefined) return []
      const line = doc.createElementNS('http://www.w3.org/2000/svg', 'line')
      for (const [name, value] of Object.entries({ x1: across[0], x2: across[2], y1: at, y2: at, stroke: hairline, 'stroke-width': '1' })) line.setAttribute(name, value)
      return [line]
    })
    // Right after the background, so the bars are drawn over them.
    background.after(...lines)
  }
  return new XMLSerializer().serializeToString(root)
}

/** Mermaid's settings: strict, no HTML labels, and Otty's palette for charts and diagrams (D-70). */
export function mermaidConfig(t: DrawTheme, size?: { width: number; height: number }) {
  const [c1, c2, c3, c4, c5, c6] = t.series
  const series = { pie1: c1, pie2: c2, pie3: c3, pie4: c4, pie5: c5, pie6: c6, cScale0: c1, cScale1: c2, cScale2: c3, cScale3: c4, cScale4: c5, cScale5: c6 }
  return {
    startOnLoad: false,
    securityLevel: 'strict' as const,
    htmlLabels: false,
    flowchart: { htmlLabels: false, curve: 'basis' as const, padding: 16, nodeSpacing: 40, rankSpacing: 48 },
    xyChart: {
      ...size,
      titleFontSize: 16,
      xAxis: { labelFontSize: 12, titleFontSize: 12, tickLength: 0, labelPadding: 8 },
      yAxis: { labelFontSize: 12, titleFontSize: 12, tickLength: 0, labelPadding: 8 }
    },
    pie: { textPosition: 0.72 },
    suppressErrorRendering: true,
    maxTextSize: 40_000,
    theme: 'base' as const,
    fontFamily: t.font,
    // Rounded boxes and lighter strokes; Mermaid has no variable for either.
    themeCSS: '.node rect,.cluster rect{rx:10px;ry:10px;stroke-width:1.25px}.node polygon,.node circle{stroke-width:1.25px}.flowchart-link{stroke-width:1.5px}',
    themeVariables: {
      ...series,
      // Slices and bars sit apart on a hairline of the page's own colour; labels wear text colours, never a series'.
      pieStrokeColor: t.surface,
      pieStrokeWidth: '2px',
      pieOuterStrokeWidth: '0px',
      pieTitleTextColor: t.heading,
      pieLegendTextColor: t.muted,
      pieSectionTextColor: t.ink,
      pieOpacity: '1',
      pieTitleTextSize: '16px',
      pieLegendTextSize: '13px',
      pieSectionTextSize: '13px',
      xyChart: {
        backgroundColor: t.surface,
        titleColor: t.heading,
        plotColorPalette: t.series.join(','),
        xAxisLabelColor: t.muted,
        yAxisLabelColor: t.muted,
        xAxisTitleColor: t.muted,
        yAxisTitleColor: t.muted,
        xAxisLineColor: t.hairline,
        yAxisLineColor: t.hairline,
        xAxisTickColor: t.hairline,
        yAxisTickColor: t.hairline
      },
      background: t.bg,
      primaryColor: t.surface,
      primaryTextColor: t.text,
      primaryBorderColor: t.brand,
      secondaryColor: t.surface,
      tertiaryColor: t.surface,
      lineColor: t.muted,
      textColor: t.text,
      mainBkg: t.surface,
      nodeBorder: t.brand,
      clusterBkg: t.bg,
      titleColor: t.heading,
      edgeLabelBackground: t.bg,
      fontFamily: t.font
    }
  }
}

function picture(svg: string): Picture | { kind: 'error'; error: string } {
  const clean = sanitizeSvg(svg)
  if (!clean) return { kind: 'error', error: 'it isn’t a picture Otty can draw' }
  return { kind: 'picture', dataUrl: svgDataUrl(clean), ...svgSize(clean) }
}

async function slides(code: string, t: DrawTheme): Promise<Slides | { kind: 'error'; error: string }> {
  const deck = parseSlides(code)
  if (!deck.slides.length) return { kind: 'error', error: 'there were no slides in it' }
  const drawn = new Map<string, string | null>()
  for (const d of deckDiagrams(deck)) {
    if (drawn.has(d)) continue
    try {
      const p = picture(await mermaidSvg(d, t))
      drawn.set(d, p.kind === 'picture' ? p.dataUrl : null)
    } catch {
      drawn.set(d, null) // the slide says "Diagram" rather than failing the whole deck
    }
  }
  const pictures = (c: string) => drawn.get(c) ?? null
  const pages = deck.slides.map((_, i) => deckHtml(deck, t, pictures, i))
  return { kind: 'slides', deck, pages, html: deckHtml(deck, t, pictures) }
}

const cache = new Map<string, Promise<Drawn>>()

/** A picture a service made (D-120): the bytes as a data address. Anything else is refused. */
function image(code: string): Picture | { kind: 'error'; error: string } {
  const { src, by, width, height } = JSON.parse(code) as { src: string; by: string; width: number; height: number }
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(src)) return { kind: 'error', error: 'it isn’t a picture' }
  return { kind: 'picture', dataUrl: src, width, height, by }
}

/** Cleaned here, then drawn by main's hidden window: the page's HTML never enters this one. */
async function page(code: string): Promise<Picture | { kind: 'error'; error: string }> {
  const { size, html } = parsePage(code)
  if (code.length > MAX_PAGE_CHARS) return { kind: 'error', error: 'it is too long' }
  const clean = sanitizePage(html)
  if (!clean) return { kind: 'error', error: 'there was nothing on the page' }
  const shot = await window.otty.drawPage(clean, size)
  return shot ? { kind: 'picture', ...shot, page: { html: clean, size } } : { kind: 'error', error: 'it could not be drawn' }
}

export function draw(kind: DrawingKind | 'image', code: string): Promise<Drawn> {
  const t = theme()
  const key = `${kind}\u0000${t.bg}\u0000${code}`
  let hit = cache.get(key)
  if (!hit) {
    hit = (async (): Promise<Drawn> => {
      try {
        if (kind === 'svg') return picture(code)
        if (kind === 'mermaid') return picture(await mermaidSvg(code, t))
        if (kind === 'page') return await page(code)
        if (kind === 'image') return image(code)
        return await slides(code, t)
      } catch (err) {
        return { kind: 'error', error: shortError(err) }
      }
    })()
    cache.set(key, hit)
    if (cache.size > 60) cache.delete(cache.keys().next().value!)
  }
  return hit
}
