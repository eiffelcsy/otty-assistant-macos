// Otty slides (D-118b): a deck as JSON text, checked here and compared slide by slide. Pure, so main, the window and
// the .pptx writer agree on what a deck is and where everything sits on a 1280×720 slide.
import { parseSlides, type Block } from '../slides'
import { matches, type Change } from './blocks'

export type DeckTheme = 'paper' | 'water' | 'night' | 'plain'
export const LAYOUTS = ['title', 'bullets', 'two', 'picture', 'chart', 'table', 'quote', 'section'] as const
export type DeckLayout = (typeof LAYOUTS)[number]

export interface ChartData {
  type: 'bar' | 'line' | 'pie'
  labels: string[]
  series: { name: string; values: number[] }[]
}

export interface TableData {
  columns: string[]
  rows: string[][]
}

export interface DeckSlide {
  id: string
  layout: DeckLayout
  title: string
  sub?: string
  /** Markdown inline; two leading spaces make a second level. */
  body?: string[]
  left?: string[]
  right?: string[]
  chart?: ChartData
  table?: TableData
  /** A kept drawing from the Pouch or a chat, as `answerId:index`. */
  picture?: { pebble: string }
  notes?: string
}

export interface OttyDeck {
  theme: DeckTheme
  slides: DeckSlide[]
}

export const CAPS = { slides: 60, lines: 8, chars: 200, notes: 2000, columns: 8, rows: 12, labels: 24, series: 6 }

/** Fixed colours, so a deck looks the same in light and dark, on screen, in PowerPoint and in a PDF. */
export interface ThemeColours {
  bg: string
  /** The gradient's far end; PowerPoint takes `bg` alone. */
  bg2: string
  text: string
  heading: string
  muted: string
  accent: string
  line: string
}

export const THEMES: Record<DeckTheme, ThemeColours> = {
  paper: { bg: '#f6f1e3', bg2: '#efe7d1', text: '#3a3132', heading: '#3a3132', muted: '#5f4c22', accent: '#637c42', line: '#ddd2b4' },
  water: { bg: '#e3eeee', bg2: '#c9ded3', text: '#21343a', heading: '#163038', muted: '#38565c', accent: '#2a7180', line: '#a9c6c2' },
  night: { bg: '#1f1c1d', bg2: '#2a2526', text: '#e6e3dc', heading: '#f5f2ec', muted: '#bcb29c', accent: '#a3b37f', line: '#4a4344' },
  plain: { bg: '#ffffff', bg2: '#ffffff', text: '#1d1d1f', heading: '#000000', muted: '#55555a', accent: '#2f5d9a', line: '#d9d9de' }
}

export const SERIES_COLOURS = ['#2f7fb5', '#d9663b', '#2a9d8f', '#b8841a', '#8a5fb0', '#5c8a3a']

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const array = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])

const lines = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? array(v, CAPS.lines).map((l) => str(l, CAPS.chars + 2).replace(/\n/g, ' ').replace(/^ {2,}/, '  ').slice(0, CAPS.chars)) : undefined

function chartOf(v: unknown): ChartData | undefined {
  const c = record(v)
  const labels = array(c.labels, CAPS.labels).map((l) => str(l, 40))
  const series = array(c.series, CAPS.series).flatMap((raw) => {
    const s = record(raw)
    const values = array(s.values, labels.length)
    if (values.length !== labels.length || !values.every((n) => typeof n === 'number' && Number.isFinite(n))) return []
    return [{ name: str(s.name, 40), values: values as number[] }]
  })
  if (!labels.length || !series.length) return undefined
  return { type: c.type === 'line' || c.type === 'pie' ? c.type : 'bar', labels, series }
}

function tableOf(v: unknown): TableData | undefined {
  const t = record(v)
  const columns = array(t.columns, CAPS.columns).map((c) => str(c, 60))
  if (!columns.length) return undefined
  const rows = array(t.rows, CAPS.rows).map((r) => {
    const cells = array(r, columns.length)
    return columns.map((_, i) => str(cells[i], 60))
  })
  return { columns, rows }
}

export const newId = (): string => crypto.randomUUID().slice(0, 8)

export const newSlide = (layout: DeckLayout = 'bullets'): DeckSlide => ({ id: newId(), layout, title: '', ...(layout === 'title' || layout === 'section' ? { sub: '' } : { body: [''] }) })

function slideOf(v: unknown, taken: Set<string>): DeckSlide {
  const s = record(v)
  let id = typeof s.id === 'string' && /^[\w-]{1,20}$/.test(s.id) ? s.id : newId()
  if (taken.has(id)) id = newId()
  taken.add(id)
  const out: DeckSlide = { id, layout: LAYOUTS.find((l) => l === s.layout) ?? 'bullets', title: str(s.title, CAPS.chars) }
  // Keys are only ever set when there's something, so two equal slides serialise the same.
  if (typeof s.sub === 'string') out.sub = str(s.sub, CAPS.chars)
  for (const key of ['body', 'left', 'right'] as const) {
    const found = lines(s[key])
    if (found) out[key] = found
  }
  const chart = chartOf(s.chart)
  if (chart) out.chart = chart
  const table = tableOf(s.table)
  if (table) out.table = table
  const pebble = str(record(s.picture).pebble, 100)
  if (/^[^:]+:\d{1,3}$/.test(pebble)) out.picture = { pebble }
  if (typeof s.notes === 'string' && s.notes) out.notes = str(s.notes, CAPS.notes)
  return out
}

/** Whatever it's given, a deck that's safe to draw. Never throws. */
export function parseDeck(text: string): OttyDeck {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    raw = undefined
  }
  const d = record(raw)
  const taken = new Set<string>()
  return {
    theme: (['paper', 'water', 'night', 'plain'] as const).find((t) => t === d.theme) ?? 'paper',
    slides: array(d.slides, CAPS.slides).map((s) => slideOf(s, taken))
  }
}

export const serializeDeck = (deck: OttyDeck): string => JSON.stringify(deck)

export const emptyDeck = (): string => serializeDeck({ theme: 'paper', slides: [newSlide('title')] })

const flat = (blocks: Block[]): string[] =>
  blocks.flatMap((b) => (b.kind === 'list' ? b.items : b.kind === 'para' || b.kind === 'quote' ? [b.text] : b.kind === 'columns' ? [...flat(b.left), ...flat(b.right)] : []))

/** Today's ```slides Markdown (D-30) as a deck. */
export function deckFromSlides(md: string): OttyDeck {
  const source = md.trim().replace(/^```slides\s*\n|\n```$/g, '')
  const slides = parseSlides(source).slides.map((s): Record<string, unknown> => {
    const notes = [...s.notes]
    // shortcut: a deck has no diagram of its own; carry it over once a slide can draw one.
    if (s.layout === 'diagram') notes.push('The diagram from the chat isn’t on this slide.')
    const base = { title: s.title, notes: notes.join('\n') }
    const columns = s.blocks.find((b) => b.kind === 'columns')
    if (columns?.kind === 'columns') return { ...base, layout: 'two', left: flat(columns.left), right: flat(columns.right) }
    const words = flat(s.blocks)
    if (s.layout === 'title') return { ...base, layout: 'title', sub: words.join(' ') }
    if (s.layout === 'big') return { ...base, layout: 'section', sub: words.join(' ') }
    if (s.layout === 'quote') return { ...base, layout: 'quote', body: [words.join(' ')], sub: s.title, title: '' }
    return { ...base, layout: 'bullets', body: words }
  })
  return parseDeck(JSON.stringify({ theme: 'paper', slides }))
}

/** A new version whose slides lost their ids takes them back from the slide of the same name. */
export function adoptIds(next: OttyDeck, before: OttyDeck): OttyDeck {
  const known = new Set(before.slides.map((s) => s.id))
  const free = before.slides.filter((s) => !next.slides.some((n) => n.id === s.id))
  return {
    ...next,
    slides: next.slides.map((s) => {
      if (known.has(s.id)) return s
      const at = free.findIndex((f) => f.title === s.title)
      return at < 0 ? s : { ...s, id: free.splice(at, 1)[0].id }
    })
  }
}

/** How deck `a` became `b`: one change for each slide, by its id, and one for the theme. `before`/`after` are JSON. */
export function diffDecks(a: string, b: string): Change[] {
  const before = parseDeck(a)
  const after = parseDeck(b)
  const changes: Change[] = []
  if (before.theme !== after.theme) changes.push({ id: 'theme', kind: 'edit', at: -1, before: before.theme, after: after.theme })
  const was = new Map(before.slides.map((s, i) => [s.id, { json: JSON.stringify(s), i }]))
  const ids = after.slides.map((s) => s.id)
  const stayed = new Set(matches([...was.keys()], ids).map(([, j]) => ids[j]))
  after.slides.forEach((s, at) => {
    const old = was.get(s.id)
    const now = JSON.stringify(s)
    if (!old) changes.push({ id: `a${s.id}`, kind: 'add', at, after: now })
    else if (!stayed.has(s.id)) changes.push({ id: `m${s.id}`, kind: 'move', at, before: old.json, after: now })
    else if (old.json !== now) changes.push({ id: `e${s.id}`, kind: 'edit', at, before: old.json, after: now })
  })
  for (const s of before.slides) if (!ids.includes(s.id)) changes.push({ id: `r${s.id}`, kind: 'remove', at: was.get(s.id)!.i, before: was.get(s.id)!.json })
  return changes
}

const slideFrom = (json: string): DeckSlide => JSON.parse(json) as DeckSlide

export function applyDeck(a: string, changes: Change[], accepted: ReadonlySet<string>): string {
  const taken = changes.filter((c) => accepted.has(c.id))
  if (!taken.length) return a
  const deck = parseDeck(a)
  let slides = deck.slides
  let theme = deck.theme
  for (const c of taken) {
    const id = c.id.slice(1)
    if (c.id === 'theme') theme = c.after as DeckTheme
    else if (c.kind === 'edit') slides = slides.map((s) => (s.id === id ? slideFrom(c.after!) : s))
    else if (c.kind === 'remove' || c.kind === 'move') slides = slides.filter((s) => s.id !== id)
  }
  for (const c of taken.filter((c) => c.kind === 'add' || c.kind === 'move').sort((x, y) => x.at - y.at)) slides.splice(Math.min(c.at, slides.length), 0, slideFrom(c.after!))
  return serializeDeck({ theme, slides })
}

/** Otty's deck carried onto what the user has made of the one it saw. Null when both changed the same slide. */
export function rebaseDeck(base: string, mine: string, theirs: string): string | null {
  const ours = new Map(diffDecks(base, mine).map((c) => [c.id === 'theme' ? c.id : c.id.slice(1), c]))
  if (!ours.size) return theirs
  const keep: Change[] = []
  for (const c of diffDecks(base, theirs)) {
    const own = ours.get(c.id === 'theme' ? c.id : c.id.slice(1))
    if (!own) keep.push(c)
    else if (own.after !== c.after) return null
  }
  return applyDeck(mine, keep, new Set(keep.map((c) => c.id)))
}

/** A deck's words, for its card and for search. */
export const deckPreview = (body: string, max = 240): string =>
  parseDeck(body)
    .slides.map((s) => s.title || s.sub || s.body?.[0] || '')
    .filter(Boolean)
    .join(' · ')
    .replace(/[*_`]/g, '')
    .slice(0, max)

/** The first slide alone, for the deck's stone. */
export function deckFace(body: string): string {
  const deck = parseDeck(body)
  return serializeDeck({ theme: deck.theme, slides: deck.slides.slice(0, 1) })
}

// --- Where things sit

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export type Field = 'title' | 'sub' | 'body' | 'left' | 'right' | 'main'

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h })

/** Each layout's places on the 1280×720 slide, with 64 px margins. */
export function boxesOf(layout: DeckLayout): Partial<Record<Field, Box>> {
  const title = box(64, 64, 1152, 112)
  const under = box(64, 200, 1152, 456)
  switch (layout) {
    case 'title':
      return { title: box(64, 180, 960, 200), sub: box(64, 404, 864, 160) }
    case 'section':
      return { title: box(64, 232, 1152, 168), sub: box(64, 424, 960, 120) }
    case 'bullets':
      return { title, body: under }
    case 'two':
      return { title, left: box(64, 200, 552, 456), right: box(664, 200, 552, 456) }
    case 'picture':
      return { title, body: box(64, 200, 400, 456), main: box(504, 200, 712, 456) }
    case 'chart':
    case 'table':
      return { title, main: under }
    case 'quote':
      return { body: box(128, 136, 1024, 328), sub: box(128, 496, 1024, 80) }
  }
}

/** Font sizes and line heights in slide pixels, for each step a full slide shrinks by. None is under 18. */
export const SIZES = [
  { title: 44, titleLine: 52, big: 56, bigLine: 66, body: 26, bodyLine: 36, quote: 40, quoteLine: 52 },
  { title: 38, titleLine: 46, big: 48, bigLine: 58, body: 22, bodyLine: 31, quote: 32, quoteLine: 42 },
  { title: 32, titleLine: 40, big: 40, bigLine: 50, body: 18, bodyLine: 26, quote: 26, quoteLine: 36 }
]

/** A character's share of the font size: Chinese fills it, Latin about half. */
const widthOf = (s: string, size: number): number => Array.from(s).reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e7f ? size : size * 0.52), 0)

function heightOf(texts: string[], width: number, size: number, line: number): number {
  return texts.reduce((h, t) => h + Math.max(1, Math.ceil(widthOf(t.trim(), size) / Math.max(1, width - (t.startsWith('  ') ? 64 : 32)))) * line + 8, 0)
}

// shortcut: estimated from character counts, so screen, PDF and PowerPoint agree; measure text if it's ever far off.
/** How far a slide's words must shrink to fit, and whether they're still too many. */
export function fitOf(slide: DeckSlide): { step: number; over: boolean } {
  const boxes = boxesOf(slide.layout)
  const fits = (step: number) => {
    const z = SIZES[step]
    const big = slide.layout === 'title' || slide.layout === 'section'
    const quote = slide.layout === 'quote'
    return (Object.entries(boxes) as [Field, Box][]).every(([field, b]) => {
      if (field === 'main') return true
      if (field === 'title') return !slide.title || heightOf([slide.title], b.w, big ? z.big : z.title, big ? z.bigLine : z.titleLine) <= b.h + 8
      const texts = field === 'sub' ? (slide.sub ? [slide.sub] : []) : (slide[field] ?? [])
      return heightOf(texts, b.w, quote && field === 'body' ? z.quote : z.body, quote && field === 'body' ? z.quoteLine : z.bodyLine) <= b.h + 8
    })
  }
  const step = [0, 1, 2].find(fits)
  return step === undefined ? { step: 2, over: true } : { step, over: false }
}
