import { describe, expect, it } from 'vitest'
import { definedIn, exampleFrom, firstSentence, MemoryPhrases, SqlitePhrases, type PhraseStore } from '../phrases'
import { MemorySlips, pairsFrom, slipNote, SqliteSlips, type SlipStore } from '../slips'
import { openDatabase } from '../store/db'
import type { ChatMessage } from '../../shared/types'

const db = () => openDatabase(':memory:')

describe('which fixes are remembered', () => {
  const words = (a: string, b: string, kept: number[] = []) => pairsFrom(a, b, new Set(kept)).map((p) => `${p.was}>${p.now}`)

  it('keeps small word changes that were taken', () => {
    expect(words('We need informations about teh trip.', 'We need information about the trip.')).toEqual(['informations>information', 'teh>the'])
    expect(words('We need informations about teh trip.', 'We need information about the trip.', [0])).toEqual(['teh>the'])
  })

  it('never keeps names, numbers, secrets or whole sentences', () => {
    expect(words('ask jon today', 'ask Jonathan today')).toEqual([])
    expect(words('we are 3 people', 'we are three people')).toEqual([])
    expect(words('use sk-abcdefgh12345678 now', 'use password now')).toEqual([])
    expect(words('one two three four five six', 'seven eight nine ten eleven twelve')).toEqual([])
  })

  it('works in Chinese', () => {
    expect(words('我在說一次。', '我再說一次。')).toEqual(['在>再'])
  })
})

describe.each<[string, () => SlipStore]>([['sqlite', () => new SqliteSlips(db())], ['memory', () => new MemorySlips()]])('slips in %s', (_name, make) => {
  it('shows only what happened twice, and names it in a proofread', () => {
    const store = make()
    const pair = { was: 'informations', now: 'information', kind: 'spelling' }
    store.add('en', pair)
    expect(store.recurring()).toEqual([])
    store.add('en', pair)
    store.add('zh', { was: '在', now: '再', kind: '' })
    expect(store.recurring()).toMatchObject([{ ...pair, lang: 'en', count: 2 }])
    expect(slipNote(store, 'Some informations.')).toContain('“informations” → “information”')
    expect(slipNote(store, '我在說一次。')).toBe('')
    store.remove(store.recurring()[0].id)
    expect(store.recurring()).toEqual([])
    store.clear()
  })
})

describe.each<[string, () => PhraseStore]>([['sqlite', () => new SqlitePhrases(db())], ['memory', () => new MemoryPhrases()]])('the phrasebook in %s', (_name, make) => {
  it('saves a term once, schedules it and forgets it', () => {
    const store = make()
    const p = { term: 'cache', lang: 'en' as const, meaning: 'A shelf.', example: '', source: 'Safari' }
    store.save(p, 100)
    store.save({ ...p, meaning: 'Other.' }, 200)
    const [saved] = store.all()
    expect(store.all()).toHaveLength(1)
    expect(saved).toMatchObject({ ...p, dueAt: 100, days: 0, seen: 0 })
    store.answer(saved.id, 'good', 1_000)
    expect(store.all()[0]).toMatchObject({ days: 1, seen: 1, knew: 1, dueAt: 1_000 + 86_400_000 })
    store.remove(saved.id)
    expect(store.all()).toEqual([])
  })
})

describe('what a saved word keeps', () => {
  it('takes the first sentence of the card and the sentence the term came from', () => {
    expect(firstSentence('中文：快取\n\nA cache is a handy shelf. It saves trips.')).toBe('A cache is a handy shelf.')
    expect(exampleFrom('First line. The [cache](#explain) fills up fast. Last.', 'cache')).toBe('The cache fills up fast.')
    expect(exampleFrom(`key sk-abcdefgh12345678 opens the cache`, 'cache')).not.toContain('abcdefgh')
  })

  it('reads a looked-up word from its own card only', () => {
    const chat = [
      { role: 'user', captures: [{ id: '1', context: { kind: 'text', text: 'ubiquitous' }, app: null }] },
      { role: 'assistant', text: '**Meaning:** found everywhere.\n**Example:** Phones are ubiquitous.' }
    ] as unknown as ChatMessage[]
    expect(definedIn(chat, 'ubiquitous')).toEqual({ meaning: 'found everywhere.', example: 'Phones are ubiquitous.' })
    expect(definedIn(chat, 'other')).toBeNull()
  })
})
