import { fold } from '../../shared/match'
import type { ChatMessage, ChatSearchHit } from '../../shared/types'
import { chatStore, database, type ChatStore } from '../store'
import { transaction } from '../store/db'
import type { Db } from '../store/sqlite'
import { alarm, type Scheduler } from '../runs/scheduler'
import { getMeaning, type Embedded } from './meaning'
import { langOf, passagesOf } from './passages'

// Recall (D-112): finding an old chat by what it meant, not only its words. `passages` holds a vector per piece of
// each message and no text. The chat store drops a message's rows when it rewrites it, and the database drops a
// chat's with the chat, so whatever has no rows is what's still to do.

export interface RecallHit {
  chatId: string
  title: string
  app?: string
  updatedAt: number
  messageId: string
  /** When that message was said. */
  at: number
  /** The piece that matched. */
  text: string
}

export interface RecallQuery {
  /** Said at or after, and before (ms since epoch). */
  from?: number
  to?: number
  limit: number
  /** The chat doing the asking, which would only find its own question. */
  exclude?: string
}

const BATCH = 16
/** Rows compared between breaths, so main never waits on a search. */
const CHUNK = 500
/** Reciprocal rank fusion's usual constant. */
const RRF = 60

/** Words that are in every question and say nothing about it. */
const STOP = new Set(
  'a about am an and any are as ask asked at be been but by can chat chats could decide decided did discuss discussed do does for from get had has have how i if in is it its last me mention mentioned my of on or our out remember said say should so some talk talked tell than that the their them then there they thing think this to told up us was we were what when where which who why will with would year month week ago spring summer autumn winter you your 我 你 的 了 嗎 吗 呢 在 是 有 和 什麼 什么 怎麼 怎么 哪 哪個 哪个 我們 我们 之前 上次 以前 最後 最后 決定 决定 說 说 過 过 關於 关于'.split(' ')
)

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })

/** The words of a question worth searching for. */
export function keyWords(query: string): string[] {
  const out = new Set<string>()
  for (const { segment, isWordLike } of segmenter.segment(fold(query))) if (isWordLike && segment.length > 1 && !STOP.has(segment)) out.add(segment)
  return [...out].slice(0, 6)
}

interface Row {
  id: number
  chat_id: string
  message_id: string
  n: number
  at: number
  lang: string
  model: string
  vector: Uint8Array
}

interface Best {
  score: number
  messageId: string
  n: number
  at: number
}

const breathe = () => new Promise<void>((resolve) => setImmediate(resolve))
const floats = (blob: Uint8Array) => new Float32Array(blob.slice().buffer)
const bytes = (v: Float32Array) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength)

export class Recall {
  /** Messages still to do, newest first. */
  private queue: { chatId: string; id: string }[] = []

  constructor(
    private db: Db,
    private chats: ChatStore
  ) {}

  private messages(chatId: string): { raw: Map<string, string>; list: ChatMessage[] } {
    const rows = this.db.prepare('select id, json from messages where chat_id = ? order by seq').all(chatId) as unknown as { id: string; json: string }[]
    return { raw: new Map(rows.map((r) => [r.id, r.json])), list: rows.map((r) => JSON.parse(r.json) as ChatMessage) }
  }

  /** A different model's vectors mean nothing to this one, so they're dropped to be made again. */
  async checkModels(): Promise<void> {
    const rows = this.db.prepare("select distinct lang, model from passages where lang != ''").all() as unknown as { lang: 'en' | 'zh'; model: string }[]
    for (const lang of new Set(rows.map((r) => r.lang))) {
      const now = await getMeaning()?.embed(['hello'], lang)
      if (now) this.db.prepare('delete from passages where lang = ? and model != ?').run(lang, now.model)
    }
    this.queue = []
  }

  /** Looks for messages with nothing indexed. Says whether there are any. */
  private refill(): boolean {
    this.queue = this.db.prepare('select chat_id as chatId, id from messages where id not in (select message_id from passages) order by created_at desc').all() as unknown as {
      chatId: string
      id: string
    }[]
    return this.queue.length > 0
  }

  /** Indexes about one batch. False when there's nothing (more) it can do for now. */
  async step(): Promise<boolean> {
    const meaning = getMeaning()
    if (!meaning || (!this.queue.length && !this.refill())) return false
    let room = BATCH
    let moved = false
    while (room > 0 && this.queue.length) {
      const { chatId, id } = this.queue.shift()!
      const { raw, list } = this.messages(chatId)
      const message = list.find((m) => m.id === id)
      if (!message) continue
      const pieces = passagesOf(list).get(id) ?? []
      const lang = langOf(pieces.join(' '))
      const made: Embedded[] = []
      for (let i = 0; i < pieces.length; i += BATCH) {
        const out = await meaning.embed(pieces.slice(i, i + BATCH), lang)
        if (!out) break
        made.push(out)
      }
      room -= Math.max(pieces.length, 1)
      // It couldn't: left for the next time round.
      if (made.length * BATCH < pieces.length) continue
      // Rewritten or forgotten while the vectors were being made: what's there now is indexed another time.
      const still = this.db.prepare('select json from messages where chat_id = ? and id = ?').get(chatId, id) as { json: string } | undefined
      if (still?.json !== raw.get(id)) continue
      const vectors = made.flatMap((m) => m.vectors.map((v) => ({ v, model: m.model })))
      const insert = this.db.prepare('insert into passages(chat_id, message_id, n, at, lang, model, vector) values (?, ?, ?, ?, ?, ?, ?)')
      const at = message.at ?? (this.db.prepare('select created_at from messages where chat_id = ? and id = ?').get(chatId, id) as { created_at: number }).created_at
      transaction(this.db, () => {
        vectors.forEach(({ v, model }, n) => insert.run(chatId, id, n, at, lang, model, bytes(v)))
        // Nothing to say still gets a row, or it would be looked at forever.
        if (!vectors.length) insert.run(chatId, id, 0, at, '', '', new Uint8Array(0))
      })
      moved = true
    }
    return moved
  }

  /** Each chat's closest piece above its model's floor, closest first. */
  private async byMeaning(query: string, q: RecallQuery): Promise<[string, Best][]> {
    const meaning = getMeaning()
    if (!meaning) return []
    const asked = new Map<string, Embedded | null>()
    const best = new Map<string, Best>()
    const page = this.db.prepare('select id, chat_id, message_id, n, at, lang, model, vector from passages where id > ? and at >= ? and at < ? order by id limit ?')
    for (let after = 0; ; ) {
      const rows = page.all(after, q.from ?? 0, q.to ?? Number.MAX_SAFE_INTEGER, CHUNK) as unknown as Row[]
      for (const row of rows) {
        if (!row.lang || row.chat_id === q.exclude) continue
        if (!asked.has(row.lang)) asked.set(row.lang, await meaning.embed([query], row.lang === 'zh' ? 'zh' : 'en'))
        const mine = asked.get(row.lang)
        if (mine?.model !== row.model) continue
        const a = mine.vectors[0]
        const b = floats(row.vector)
        let score = 0
        for (let i = 0; i < a.length; i++) score += a[i] * b[i]
        if (score >= mine.floor && score > (best.get(row.chat_id)?.score ?? -1)) best.set(row.chat_id, { score, messageId: row.message_id, n: row.n, at: row.at })
      }
      if (rows.length < CHUNK) break
      after = rows[rows.length - 1].id
      await breathe()
    }
    return [...best].sort((a, b) => b[1].score - a[1].score)
  }

  /** Chats holding at least half the question's words, most first, with the piece that holds most of them. */
  private async byWords(query: string, q: RecallQuery): Promise<[string, Omit<Best, 'score'> & { text: string }][]> {
    const terms = keyWords(query)
    const found = new Map<string, number>()
    for (const term of terms) for (const hit of await this.chats.search(`"${term}"`, { limit: 20 })) found.set(hit.chatId, (found.get(hit.chatId) ?? 0) + 1)
    const enough = Math.ceil(terms.length / 2)
    const out: [string, Omit<Best, 'score'> & { text: string }][] = []
    for (const [chatId, count] of [...found].sort((a, b) => b[1] - a[1])) {
      if (count < enough || chatId === q.exclude) continue
      const { list } = this.messages(chatId)
      const pieces = passagesOf(list)
      let top: { held: number; messageId: string; n: number; at: number; text: string } | undefined
      for (const m of list) {
        const at = m.at ?? 0
        if (at < (q.from ?? 0) || at >= (q.to ?? Number.MAX_SAFE_INTEGER)) continue
        pieces.get(m.id)?.forEach((text, n) => {
          const held = terms.filter((t) => fold(text).includes(t)).length
          if (held > (top?.held ?? 0)) top = { held, messageId: m.id, n, at, text }
        })
      }
      if (top) out.push([chatId, top])
      if (out.length >= q.limit) break
    }
    return out
  }

  private chat(chatId: string): Pick<RecallHit, 'chatId' | 'title' | 'app' | 'updatedAt'> | undefined {
    const row = this.db.prepare('select title, app, updated_at from chats where id = ?').get(chatId) as { title: string; app: string | null; updated_at: number } | undefined
    return row && { chatId, title: row.title, ...(row.app ? { app: row.app } : {}), updatedAt: row.updated_at }
  }

  private hit(chatId: string, at: Omit<Best, 'score'>, text?: string): RecallHit[] {
    const chat = this.chat(chatId)
    const words = text ?? passagesOf(this.messages(chatId).list).get(at.messageId)?.[at.n]
    return chat && words ? [{ ...chat, messageId: at.messageId, at: at.at, text: words }] : []
  }

  /** Words and meaning together, by reciprocal rank fusion. Nothing when neither found anything near enough. */
  async search(query: string, q: RecallQuery): Promise<RecallHit[]> {
    const meant = await this.byMeaning(query, q)
    const worded = await this.byWords(query, q)
    const score = new Map<string, number>()
    for (const list of [meant.slice(0, 20), worded]) list.forEach(([id], rank) => score.set(id, (score.get(id) ?? 0) + 1 / (RRF + rank)))
    const passage = new Map<string, Omit<Best, 'score'> & { text?: string }>([...worded, ...meant])
    return [...score]
      .sort((a, b) => b[1] - a[1])
      .slice(0, q.limit)
      .flatMap(([id]) => this.hit(id, passage.get(id)!, passage.get(id)!.text))
  }

  /** For History, under the word results: meaning alone. The window leaves out what the words already showed. */
  async closeInMeaning(query: string): Promise<ChatSearchHit[]> {
    const meant = await this.byMeaning(query, { limit: 10 })
    return meant
      .slice(0, 10)
      .flatMap(([id, best]) => this.hit(id, best))
      .map(({ text, at: _at, ...hit }) => ({ ...hit, snippet: { text: text.length > 120 ? `${text.slice(0, 119)}…` : text, ranges: [] } }))
  }
}

let made: { db: Db; recall: Recall } | null = null

export function recallIndex(): Recall {
  const db = database()
  if (made?.db !== db) made = { db, recall: new Recall(db, chatStore()) }
  return made.recall
}

/** How fast to work through what's left: quickly while the Mac is idle and plugged in, not at all while paused. */
export type Pace = 'fast' | 'slow' | 'stop'

const WAIT = { fast: 2_000, slow: 30_000, stop: 60_000, nothing: 10 * 60_000, soon: 15_000 }

let poke = (): void => {}

/** A chat just changed: look sooner. */
export const recallSoon = (): void => poke()

/** Started once after launch. `on` is "Remember my chats". */
export function startIndexing(scheduler: Scheduler, on: () => boolean, pace: () => Pace | Promise<Pace>): void {
  let checked = false
  let waiting = false
  const set = alarm(scheduler, 'recall', () => void tick())
  const next = (ms: number) => set(Date.now() + ms)
  const tick = async () => {
    set(null)
    let wait = WAIT.stop
    waiting = false
    try {
      if (on() && getMeaning() && (await pace()) !== 'stop') {
        if (!checked) await recallIndex().checkModels()
        checked = true
        const more = await recallIndex().step()
        waiting = !more
        wait = more ? WAIT[await pace()] : WAIT.nothing
      }
    } catch (err) {
      console.error('Could not index chats for recall', err)
    }
    next(wait)
  }
  poke = () => {
    if (waiting) next(WAIT.soon)
    waiting = false
  }
  next(WAIT.soon)
}
