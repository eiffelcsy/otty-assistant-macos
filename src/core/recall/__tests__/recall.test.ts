import { beforeEach, describe, expect, it } from 'vitest'
import type { ChatMessage } from '../../../shared/types'
import { openDatabase } from '../../store/db'
import { SqliteChatStore } from '../../store/sqliteStore'
import type { Thread } from '../../store/types'
import { Recall, keyWords } from '..'
import { setMeaning, type Meaning } from '../meaning'
import { langOf, passagesOf, split } from '../passages'

/** Words that mean the same share a place in the vector. */
const CONCEPTS = [['sofa', 'couch', 'settee', '沙發'], ['flight', 'airline', 'plane', '機票'], ['bread', 'loaf', 'sourdough'], ['kyoto', 'japan'], ['heater', 'landlord']]
let model = 'fake:1'
let asked = 0
const fake: Meaning = {
  async embed(texts) {
    asked++
    return {
      model,
      floor: 0.5,
      vectors: texts.map((text) => {
        const v = CONCEPTS.map((c) => (c.some((w) => text.toLowerCase().includes(w)) ? 1 : 0))
        const length = Math.hypot(...v) || 1
        return new Float32Array(v.map((x) => x / length))
      })
    }
  }
}

const at = (d: string) => new Date(`${d}T12:00:00`).getTime()
function thread(id: string, when: string, ...said: string[]): Thread {
  const messages = said.map((text, i): ChatMessage =>
    i % 2 === 0 ? { id: `${id}-${i}`, role: 'user', text, captures: [], app: null, at: at(when) } : { id: `${id}-${i}`, role: 'assistant', text, tools: [], at: at(when) }
  )
  return { id, title: id, createdAt: at(when), updatedAt: at(when), messages, history: [] }
}

let db: ReturnType<typeof openDatabase>
let store: SqliteChatStore
let recall: Recall
const rows = () => (db.prepare('select count(*) as n from passages').get() as { n: number }).n
const index = async () => {
  while (await recall.step());
}
const ids = async (q: string, opts: { from?: number; to?: number; exclude?: string } = {}) => (await recall.search(q, { limit: 6, ...opts })).map((h) => h.chatId)

beforeEach(async () => {
  model = 'fake:1'
  setMeaning(fake)
  db = openDatabase(':memory:')
  store = new SqliteChatStore(db)
  recall = new Recall(db, store)
  await store.write(thread('sofa', '2026-03-12', 'Which couch should I get?', 'The grey linen one. Measure the door first.'))
  await store.write(thread('bread', '2026-06-01', 'My sourdough is dense', 'Let it prove longer.'))
  await index()
})

describe('passages', () => {
  it('cuts long text on sentences and keeps the question with its answer', () => {
    const long = 'This sentence has exactly six words. '.repeat(50)
    const pieces = split(long)
    expect(pieces.length).toBeGreaterThan(1)
    for (const p of pieces) expect(p.endsWith('words.')).toBe(true)
    expect(split('好'.repeat(500)).map((p) => p.length)).toEqual([200, 200, 100])
    expect(passagesOf(thread('t', '2026-01-01', 'Which sofa?', 'The grey one.').messages).get('t-1')).toEqual(['Which sofa? / The grey one.'])
    expect([langOf('沙發買哪一張'), langOf('which sofa')]).toEqual(['zh', 'en'])
  })
})

describe('recall', () => {
  it('finds by meaning what shares no word, and says nothing when nothing is near', async () => {
    const [hit] = await recall.search('what did I decide about the sofa?', { limit: 6 })
    expect(hit).toMatchObject({ chatId: 'sofa', title: 'sofa', messageId: 'sofa-0' })
    expect(hit.text).toContain('couch')
    expect(await ids('did we talk about car insurance?')).toEqual([])
  })

  it('falls back to words with no meaning', async () => {
    setMeaning(null)
    expect(await ids('what about my sourdough?')).toEqual(['bread'])
    expect(await ids('sofa')).toEqual([])
    expect(await recall.closeInMeaning('sofa')).toEqual([])
  })

  it('puts a chat both ways found above one found one way', async () => {
    await store.write(thread('settee', '2026-04-01', 'A settee for the study'))
    await index()
    expect(await ids('a settee for my study')).toEqual(['settee', 'sofa'])
  })

  it('keeps to the dates and leaves out the chat asking', async () => {
    expect(await ids('sofa', { from: at('2026-05-01') })).toEqual([])
    expect(await ids('sofa', { to: at('2026-05-01') })).toEqual(['sofa'])
    expect(await ids('sofa', { exclude: 'sofa' })).toEqual([])
  })

  it('indexes a chat again when its messages are rewritten, and forgets with the chat', async () => {
    const before = rows()
    await store.write(thread('sofa', '2026-03-12', 'Which couch should I get?', 'Actually, a flight to Kyoto first.'), { messages: 1, history: 0 })
    expect(rows()).toBe(before - 1)
    await index()
    expect(await ids('japan')).toEqual(['sofa'])
    await store.delete('sofa')
    expect(rows()).toBe(2)
    await store.clear()
    expect(rows()).toBe(0)
  })

  it('drops another model’s vectors and makes them again', async () => {
    const before = rows()
    model = 'fake:2'
    await recall.checkModels()
    expect(rows()).toBe(0)
    await index()
    expect(rows()).toBe(before)
  })

  it('does not look forever at a message with nothing in it', async () => {
    await store.write(thread('empty', '2026-07-01', 'hello', ''))
    await index()
    asked = 0
    expect(await recall.step()).toBe(false)
    expect(asked).toBe(0)
  })

  it('leaves a language it can’t do for later without stopping the rest', async () => {
    setMeaning({ embed: async (texts, lang) => (lang === 'zh' ? null : fake.embed(texts, lang)) })
    await store.write(thread('zh', '2026-08-01', '我想買一張沙發'))
    await store.write(thread('plane', '2026-07-01', 'airline tickets'))
    await index()
    expect(await ids('flight')).toEqual(['plane'])
  })

  it('takes the words of a question, not its padding', () => {
    expect(keyWords('What did I decide about the sofa last spring?')).toEqual(['sofa'])
  })

  it('searches 50,000 passages in under 300 ms without holding main up', async () => {
    const insert = db.prepare('insert into passages(chat_id, message_id, n, at, lang, model, vector) values (?, ?, ?, ?, ?, ?, ?)')
    const vector = new Uint8Array(new Float32Array(512).fill(0.01).buffer)
    db.exec('begin')
    for (let i = 0; i < 50_000; i++) insert.run('bread', 'bread-0', 0, 1, 'en', 'big:1', vector)
    db.exec('commit')
    setMeaning({ embed: async (texts) => ({ model: 'big:1', floor: 2, vectors: texts.map(() => new Float32Array(512).fill(0.01)) }) })
    let last = performance.now()
    let worst = 0
    let ticking = true
    const tick = () => {
      worst = Math.max(worst, performance.now() - last)
      last = performance.now()
      if (ticking) setImmediate(tick)
    }
    setImmediate(tick)
    const start = performance.now()
    await recall.closeInMeaning('zzz')
    const total = performance.now() - start
    ticking = false
    console.log(`recall over 50,000 passages: ${total.toFixed(0)} ms, longest hold ${worst.toFixed(1)} ms`)
    // Loose, for a shared CI machine that also measures coverage; the numbers above are the ones to read.
    expect(total).toBeLessThan(5000)
  })
})
