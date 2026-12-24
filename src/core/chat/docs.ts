import { t } from '../../shared/i18n'
import type { ChatEvent, DocRef } from '../../shared/types'
import { splitBlocks } from '../../shared/docs/blocks'
import { adoptIds, deckFromSlides, parseDeck, serializeDeck, type ChartData } from '../../shared/docs/deck'
import { toNumber, type Table } from '../../shared/table'
import { aggregate, chartSpec, columnOf } from '../chart'
import { sheetNote, proposeSheet, type Known } from './sheetDocs'
import { maskSecrets } from '../../shared/secrets'
import type { DocStore } from '../docs/store'
import type { Thread } from '../store'
import { text, type ToolOutcome } from '../tools'
import type { Answer } from './turn'

// A chat and its documents (D-118): what goes with a question, and what the model's edit_document may do.

/** Past this, only the outline and the block in hand are sent, and Otty can't suggest changes to the whole. */
const WHOLE = 30_000

/** The document a chat's next question is about. */
export interface DocAsk {
  id: string
  /** The words of the block the user is in, for a long document. */
  focus?: string
}

export interface DocTurn {
  note: string
  id: string
  /** The version the model was shown: its suggestion is measured from there. */
  version: number
  content: string
}

/** The chat's document: the one open beside it, else the one it changed last. */
export function docTurn(store: DocStore, chatId: string, open?: DocAsk): DocTurn | null {
  const mine = store.list().filter((d) => d.chatId === chatId)
  const found = mine.find((d) => d.id === open?.id) ?? mine[0]
  const view = found && store.get(found.id)
  if (!view) return null
  const { doc, body: content } = view
  const long = content.length > WHOLE
  const deck = doc.kind === 'slides'
  const sheet = doc.kind === 'sheet'
  const headings = () => [...splitBlocks(content).filter((b) => b.startsWith('#')), ...(open?.focus ? ['The part I’m on:', open.focus.slice(0, 8_000)] : [])].join('\n\n')
  const shown = sheet ? sheetNote(content, long) : !long ? content : deck ? parseDeck(content).slides.map((s) => `- ${s.title}`).join('\n') : headings()
  const how = long
    ? sheet
      ? 'It’s too big to send whole, so only its first rows are below. Don’t call edit_document; say what to change in your answer.'
      : 'It’s too long to send whole, so only its headings are below. Don’t call edit_document; give new wording in your answer.'
    : sheet
      ? 'It’s a sheet. To change it, call edit_document with kind sheet, this id and the whole new sheet as JSON. “value” is what a formula comes to now.'
      : deck
        ? 'These are slides. To change them, call edit_document with kind slides, this id and the whole deck as JSON, keeping each slide’s id. A chart that’s already there stays as written.'
        : 'To change it, call edit_document with this id and the whole new document.'
  // A line of the document can't close the block early.
  const body = maskSecrets(shown.replace(/^\[End of document\]$/gm, '[End of Document]')).text
  return {
    id: doc.id,
    version: doc.current,
    content,
    note: `[The document open beside this chat: “${doc.title.replace(/[[\]]/g, '')}”, id ${doc.id}. ${how}]\n[Document]\n${body}\n[End of document]`
  }
}

const bad = (result: string): ToolOutcome => ({ result, status: 'error' })

const NAME_IT = 'Name the table and columns, and Otty fills in the numbers.'

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

const named = (tables: Table[], name: unknown): Table | undefined => tables.find((t) => t.source.toLowerCase() === String(name).trim().toLowerCase()) ?? tables[0]

/** A chart's numbers, worked out from the chat's rows (D-35). Words for the model when they can't be. */
function chartFrom(tables: Table[], spec: Record<string, unknown>): ChartData | string {
  const table = named(tables, spec.table)
  if (!table) return 'There’s no table in this chat that Otty can read, so it can’t draw a chart.'
  const type = spec.type === 'line' || spec.type === 'pie' ? spec.type : 'bar'
  const columns = (Array.isArray(spec.y) ? spec.y.slice(0, 6) : [spec.y]) as unknown[]
  const series: { name: string; labels: string[]; values: number[] }[] = []
  for (const y of columns) {
    const checked = chartSpec(table, { ...spec, chart: type, y, top: spec.top ?? (type === 'pie' ? 8 : 24) })
    if (typeof checked === 'string') return checked
    series.push({ name: checked.y === undefined ? 'Rows' : table.columns[checked.y], ...aggregate(table, checked) })
  }
  const labels = series[0].labels
  if (!labels.length || (columns[0] && series.every((s) => s.values.every((v) => v === 0)) && !table.rows.some((r) => toNumber(r[columnOf(table, columns[0]) ?? 0] ?? '') !== null))) return 'Nothing to chart in those columns.'
  return { type, labels, series: series.map((s) => ({ name: s.name, values: labels.map((l) => s.values[s.labels.indexOf(l)] ?? 0) })) }
}

/**
 * The model's deck, made safe. A chart's numbers are only ever Otty's: each names a table, or is one the deck already
 * had. Returns words for the model when that doesn't hold.
 */
export function deckContent(content: string, before: string, tables: Table[]): { body: string } | string {
  const old = parseDeck(before)
  if (!content.startsWith('{')) {
    const made = adoptIds(deckFromSlides(content), old)
    return made.slides.length ? { body: serializeDeck(made) } : 'Those slides are empty.'
  }
  let raw: Record<string, unknown>
  try {
    raw = record(JSON.parse(content))
  } catch {
    return 'That isn’t valid JSON. Send the whole deck as JSON, or as Markdown with --- between slides.'
  }
  const had = new Set(old.slides.flatMap((s) => (s.chart ? [JSON.stringify(s.chart)] : [])))
  const slides = []
  for (const item of Array.isArray(raw.slides) ? raw.slides : []) {
    const slide = { ...record(item) }
    if (slide.chart !== undefined) {
      const spec = record(slide.chart)
      const kept = parseDeck(JSON.stringify({ slides: [{ chart: spec }] })).slides[0].chart
      if (kept && had.has(JSON.stringify(kept))) slide.chart = kept
      else if (typeof spec.table !== 'string' || 'series' in spec || 'values' in spec) return NAME_IT
      else {
        const chart = chartFrom(tables, spec)
        if (typeof chart === 'string') return chart
        slide.chart = chart
      }
    }
    const wanted = record(slide.table)
    if (typeof wanted.table === 'string') {
      const table = named(tables, wanted.table)
      const picked = table && (Array.isArray(wanted.columns) ? wanted.columns : table.columns).map((c) => columnOf(table, c))
      if (!table || !picked || picked.some((i) => i === undefined)) return `Those columns aren’t all in the table. ${table ? `It has: ${table.columns.join(', ')}.` : ''}`
      slide.table = { columns: picked.map((i) => table.columns[i!]), rows: table.rows.map((r) => picked.map((i) => r[i!] ?? '')) }
    }
    slides.push(slide)
  }
  const made = adoptIds(parseDeck(JSON.stringify({ theme: raw.theme ?? old.theme, slides })), old)
  return made.slides.length ? { body: serializeDeck(made) } : 'Those slides are empty.'
}

/** The model's words are checked here: it can make a document, or suggest changes to one of this chat's. */
export function editDocument(
  { store, thread, answer, tell, seen, tables = [], known = () => new Set() }: { store: DocStore; thread: Thread; answer: Answer; tell: (e: ChatEvent) => void; seen: DocTurn | null; tables?: Table[]; known?: Known },
  args: Record<string, unknown>
): ToolOutcome {
  let content = text(args, 'content').trim()
  if (!content) return bad('A document needs some content.')
  const id = text(args, 'id')
  const say = (ref: DocRef) => {
    answer.docs = [...(answer.docs ?? []).filter((d) => d.id !== ref.id), ref]
    tell({ type: 'doc', id: answer.id, doc: ref })
  }
  const asked = args.kind === 'slides' || args.kind === 'sheet' ? args.kind : 'doc'
  const kind = (id ? store.doc(id)?.kind : undefined) ?? asked
  if (kind === 'sheet') return proposeSheet({ store, chatId: thread.id, say, known, seen }, args)
  if (kind === 'slides') {
    const made = deckContent(content, id ? (store.get(id)?.body ?? '') : '', tables)
    if (typeof made === 'string') return bad(made)
    content = made.body
  }
  if (!id) {
    const heading = kind === 'slides' ? parseDeck(content).slides[0].title : content.match(/^#\s+(.+)$/m)?.[1]
    const title = text(args, 'title').trim() || heading || 'Untitled'
    const doc = store.create({ kind, title, content, madeBy: 'otty', chatId: thread.id })
    if (!doc) return bad('That document is too long to keep.')
    say({ id: doc.id, title: doc.title, kind: doc.kind })
    return { result: `Made “${doc.title}”.`, status: 'done', undo: { ref: doc.id, label: t('Remove “{title}”', { title: doc.title }) } }
  }
  const doc = store.doc(id)
  if (!doc || doc.chatId !== thread.id) return bad('That document isn’t open in this chat.')
  const before = seen?.id === id ? seen.content : (store.get(id)?.body ?? '')
  if (before.length > WHOLE) return bad('That document is too long to change as a whole. Give the new wording in your answer.')
  const n = store.propose(id, content, text(args, 'note'), seen?.id === id ? seen.version : undefined)
  if (n === undefined) return bad('Nothing is different from the document as it is.')
  say({ id, title: doc.title, kind: doc.kind, proposal: n })
  return { result: `Changes to “${doc.title}” shown to the user as changes to accept.`, status: 'done', undo: { ref: `${id}:${n}`, label: t('Leave out the changes to “{title}”', { title: doc.title }) } }
}

/** Undo from the Logbook or Try again: the document it made goes, or the changes it suggested are left. */
export function undoDocument(store: DocStore, ref: string): boolean {
  const [id, n] = ref.split(':')
  return n === undefined ? store.remove(id) : store.reject(id, Number(n))
}
