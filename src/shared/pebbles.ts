import { drawingKind, type DrawingKind } from './drawing'
import { docFacts } from './doc'
import type { ChartCard, StepCard } from './types'
import { checklistCode, parseChecklist, taskList } from './checklist'
import { tablesOf } from './pouchText'
import { t } from './i18n'
import type { MadePicture } from './pictures'

// Pebbles, step 1 (BRAINSTORM, "Pebbles and the Pouch"): what Otty made in an answer, as a thing you can keep. Today
// that's its charts and drawings, wrapped, not rewritten. A Pebble is data Otty draws, never code that runs.

export type PebbleKind = 'chart' | 'deck' | 'diagram' | 'picture' | 'doc' | 'checklist' | 'page' | 'table' | 'note'

/** A drawing's fence language, or `doc` for a report (D-87), which is shown as text rather than drawn. */
export type PebbleSource = DrawingKind | 'doc' | 'checklist' | 'image' | 'table' | 'note'

export interface Pebble {
  kind: PebbleKind
  /** Plain text, shown as text. */
  title: string
  /** What's drawn: a drawing's fence language and its source. */
  drawing: PebbleSource
  code: string
}

export interface KeptPebble extends Pebble {
  chatId: string
  answerId: string
  /** Its place in the answer's `pebblesOf` list. */
  index: number
  kept: number
  /** D-77: the chat's title and last-updated time when kept, so the Pouch can name it after the chat is gone. */
  chatTitle?: string
  chatAt?: number
  /** D-77: the shelf the person put it on. Absent when none. */
  shelf?: string
  chatGone?: boolean
  /** A checklist's ticks, by step. */
  state?: boolean[]
  /** D-121: set when its question was a look-up on the web, so Refresh can ask it again. */
  look?: Look
}

export interface Look {
  ask: string
  /** The background look-up now asking again. */
  job?: string
  /** What it found, waiting to be taken or left. */
  fresh?: { code: string; at: number }
}

export const KIND_LABELS: Record<PebbleKind, string> = { chart: 'Chart', deck: 'Slides', diagram: 'Diagram', picture: 'Picture', doc: 'Doc', checklist: 'Checklist', page: 'Page', table: 'Table', note: 'Answer' }

/** A kind's name in the user's language. */
export const kindLabel = (kind: PebbleKind): string =>
  ({ chart: t('Chart'), deck: t('Slides'), diagram: t('Diagram'), picture: t('Picture'), doc: t('Doc'), checklist: t('Checklist'), page: t('Page'), table: t('Table'), note: t('Answer') })[kind]

const TITLE_MAX = 80

type Answered = { text: string; charts?: ChartCard[]; steps?: StepCard; pictures?: MadePicture[] }

function kindOf(drawing: DrawingKind, code: string): PebbleKind {
  if (drawing === 'slides') return 'deck'
  if (drawing === 'svg') return 'picture'
  if (drawing === 'page') return 'page'
  return /^\s*(pie|xychart|xychart-beta|quadrantChart)\b/m.test(code) ? 'chart' : 'diagram'
}

/** The sentence before a block says what it shows (prompts.ts asks for it), so it's the title. */
function titleBefore(text: string, kind: PebbleKind): string {
  const sentence = text
    .trimEnd()
    .split('\n')
    .filter((l) => l.trim())
    .at(-1)
    ?.replace(/[*_`#>]/g, '')
    .replace(/:$/, '')
    .trim()
  return sentence ? sentence.slice(0, TITLE_MAX) : KIND_LABELS[kind]
}

/**
 * Every Pebble in an answer, in a fixed order: its charts, then the drawings in its text, then its docs (D-87, after
 * the drawings so a kept drawing keeps its number). Then its step card and task list (D-113), its pictures, its tables
 * and last the whole answer (D-121). A new kind goes at the end. Main and the window agree on it.
 */
export function pebblesOf(answer: Answered): Pebble[] {
  const charts = (answer.charts ?? []).map((c): Pebble => ({ kind: 'chart', title: c.title.slice(0, TITLE_MAX) || 'Chart', drawing: 'mermaid', code: c.code }))
  const drawn: Pebble[] = []
  const docs: Pebble[] = []
  const fence = /^(```|~~~)([\w-]*)[^\n]*\n([\s\S]*?)^\1\s*$/gm
  let last = 0
  for (const m of answer.text.matchAll(fence)) {
    if (m[2].toLowerCase() === 'doc') {
      const code = m[3].replace(/\n$/, '')
      docs.push({ kind: 'doc', title: docFacts(code).title, drawing: 'doc', code })
      continue
    }
    const drawing = drawingKind(m[2])
    if (!drawing) continue
    const code = m[3].replace(/\n$/, '')
    const kind = kindOf(drawing, code)
    drawn.push({ kind, title: titleBefore(answer.text.slice(last, m.index), kind), drawing, code })
    last = m.index + m[0].length
  }
  const lists = [answer.steps && checklistCode(answer.steps), taskList(answer.text)].flatMap((code): Pebble[] => {
    const list = code ? parseChecklist(code) : null
    return list ? [{ kind: 'checklist', title: list.title.slice(0, TITLE_MAX), drawing: 'checklist', code: code! }] : []
  })
  const made = (answer.pictures ?? []).filter((p) => p.state === 'ready').map((p): Pebble => ({ kind: 'picture', title: p.caption.slice(0, TITLE_MAX) || 'Picture', drawing: 'image', code: p.id }))
  const tables = tablesOf(answer.text).map((x): Pebble => ({ kind: 'table', title: titleBefore(x.before, 'table'), drawing: 'table', code: x.csv }))
  const note = answer.text.replace(/\[([^\]]+)\]\(#explain\)/g, '$1').trim()
  const whole: Pebble[] = note ? [{ kind: 'note', title: noteTitle(note), drawing: 'note', code: note }] : []
  return [...charts, ...drawn, ...docs, ...lists, ...made, ...tables, ...whole]
}

const noteTitle = (text: string): string =>
  text
    .split('\n')
    .map((l) => l.replace(/[*_`#>|]/g, '').trim())
    .find(Boolean)
    ?.slice(0, TITLE_MAX) || KIND_LABELS.note

/** Which Pebble a drawing card is, by its source. -1 for one that isn't there. */
export const pebbleIndex = (answer: Answered, code: string): number => pebblesOf(answer).findIndex((p) => p.code.trim() === code.trim())

/** A shelf name: 1 to 40 characters once trimmed, or null for "Not on a shelf". Anything else is refused (undefined). */
export function cleanShelf(x: unknown): string | null | undefined {
  if (x === null) return null
  if (typeof x !== 'string') return undefined
  const name = x.trim()
  return name.length >= 1 && name.length <= 40 ? name : undefined
}
