import { randomUUID } from 'crypto'
import type { DatabaseSync } from 'node:sqlite'
import { maskSecrets } from '../shared/secrets'
import { schedule } from '../shared/practice'
import type { AnswerLanguage, ChatMessage, Phrase, PracticeAnswer } from '../shared/types'
import { capturedText } from '../shared/captures'
import { database } from './store'

// The phrasebook (ROADMAP 5.6): words the user saved, and when each comes back to practise.

export type NewPhrase = Pick<Phrase, 'term' | 'lang' | 'meaning' | 'example' | 'source'>

export interface PhraseStore {
  /** Saving a term again changes nothing. */
  save(p: NewPhrase, now?: number): void
  remove(id: string): void
  answer(id: string, answer: PracticeAnswer, now?: number): void
  /** Newest first. */
  all(): Phrase[]
  clear(): void
}

interface Row {
  id: string
  term: string
  lang: string
  meaning: string
  example: string
  source: string
  due_at: number
  days: number
  ease: number
  seen: number
  knew: number
  created_at: number
}

const COLUMNS = 'id, term, lang, meaning, example, source, due_at, days, ease, seen, knew, created_at'

const fromRow = ({ due_at, created_at, lang, ...r }: Row): Phrase => ({ ...r, lang: lang as AnswerLanguage, dueAt: due_at, createdAt: created_at })

export class SqlitePhrases implements PhraseStore {
  constructor(private db: DatabaseSync) {}

  save(p: NewPhrase, now = Date.now()): void {
    this.db
      .prepare('insert into phrases(id, term, lang, meaning, example, source, due_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?) on conflict(term, lang) do nothing')
      .run(randomUUID(), p.term, p.lang, p.meaning, p.example, p.source, now, now)
  }

  remove(id: string): void {
    this.db.prepare('delete from phrases where id = ?').run(id)
  }

  answer(id: string, answer: PracticeAnswer, now = Date.now()): void {
    const row = this.db.prepare(`select ${COLUMNS} from phrases where id = ?`).get(id) as unknown as Row | undefined
    if (!row) return
    const next = schedule(row, answer, now)
    this.db
      .prepare('update phrases set days = ?, ease = ?, due_at = ?, seen = seen + 1, knew = knew + ? where id = ?')
      .run(next.days, next.ease, next.dueAt, answer === 'again' ? 0 : 1, id)
  }

  all(): Phrase[] {
    return (this.db.prepare(`select ${COLUMNS} from phrases order by created_at desc, rowid desc`).all() as unknown as Row[]).map(fromRow)
  }

  clear(): void {
    this.db.exec('delete from phrases')
  }
}

export class MemoryPhrases implements PhraseStore {
  private rows: Phrase[] = []

  save(p: NewPhrase, now = Date.now()): void {
    if (this.rows.some((r) => r.term === p.term && r.lang === p.lang)) return
    this.rows.unshift({ ...p, id: randomUUID(), dueAt: now, days: 0, ease: 2.5, seen: 0, knew: 0, createdAt: now })
  }

  remove(id: string): void {
    this.rows = this.rows.filter((r) => r.id !== id)
  }

  answer(id: string, answer: PracticeAnswer, now = Date.now()): void {
    const p = this.rows.find((r) => r.id === id)
    if (p) Object.assign(p, schedule(p, answer, now), { seen: p.seen + 1, knew: p.knew + (answer === 'again' ? 0 : 1) })
  }

  all(): Phrase[] {
    return this.rows.map((r) => ({ ...r }))
  }

  clear(): void {
    this.rows = []
  }
}

let saved: SqlitePhrases | null = null
const unsaved = new MemoryPhrases()
export function phraseStore(): PhraseStore {
  try {
    return (saved ??= new SqlitePhrases(database()))
  } catch (err) {
    console.error('Could not open the phrasebook', err)
    return unsaved
  }
}

const plain = (s: string) => s.replace(/\[([^\]]+)\]\(#explain\)/g, '$1').replace(/[*_`#>]/g, '').trim()

/** The first sentence of a card, without the "中文：…" line a home language puts first. */
export function firstSentence(card: string): string {
  const body = card.replace(/^\s*(中文|English)[:：].*\n+/, '')
  return plain(body.match(/^[\s\S]*?(?:[。！？]|[.!?](?=\s|$))/)?.[0] ?? body)
}

/** The sentence a term appeared in, masked and cut to 160 characters. */
export function exampleFrom(around: string, term: string): string {
  const sentence = plain(around)
    .split(/(?<=[.!?。！？])\s+|(?<=[。！？])|\n+/)
    .find((s) => s.toLowerCase().includes(term.toLowerCase()))
  return maskSecrets(sentence?.trim() ?? '').text.slice(0, 160)
}

/** A looked-up word (the "What does it mean?" card) in the chat on show. */
export function definedIn(messages: ChatMessage[], term: string): { meaning: string; example: string } | null {
  for (let i = messages.length - 1; i > 0; i--) {
    const [asked, answer] = [messages[i - 1], messages[i]]
    if (asked.role !== 'user' || answer.role !== 'assistant' || !answer.text.startsWith('**Meaning:**')) continue
    if (capturedText(asked.captures).trim() !== term) continue
    const line = (label: string) => plain(answer.text.match(new RegExp(`^\\*\\*${label}:\\*\\*(.*)$`, 'm'))?.[1] ?? '')
    return { meaning: line('Meaning'), example: maskSecrets(line('Example')).text.slice(0, 160) }
  }
  return null
}
