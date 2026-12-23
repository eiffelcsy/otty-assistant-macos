import { describe, expect, it } from 'vitest'
import { applyDeck, deckFromSlides, diffDecks, fitOf, parseDeck, rebaseDeck, serializeDeck, type DeckSlide } from '../deck'

const slide = (id: string, title = id): DeckSlide => ({ id, layout: 'bullets', title })
const deck = (...ids: string[]) => serializeDeck({ theme: 'paper', slides: ids.map((i) => slide(i)) })
const all = (c: { id: string }[]) => new Set(c.map((x) => x.id))

describe('parseDeck', () => {
  it('never throws, and caps what it takes', () => {
    for (const bad of ['', 'nope', 'null', '[1]', '{"slides":[null,3]}']) expect(() => parseDeck(bad)).not.toThrow()
    const d = parseDeck(JSON.stringify({ theme: 'x', slides: Array(80).fill({ id: 'a', body: Array(20).fill('y'.repeat(900)), chart: { labels: ['a'], series: [{ values: ['1'] }] }, picture: { pebble: '../x' } }) }))
    expect(d.theme).toBe('paper')
    expect(d.slides).toHaveLength(60)
    expect(new Set(d.slides.map((s) => s.id)).size).toBe(60)
    expect(d.slides[0].body).toHaveLength(8)
    expect(d.slides[0].body![0]).toHaveLength(200)
    expect(d.slides[0].chart).toBeUndefined()
    expect(d.slides[0].picture).toBeUndefined()
  })

  it('reads today’s slides blocks', () => {
    const d = deckFromSlides('# Rivers\nA week\nNote: hello\n---\n# Why\n- clean\n- near')
    expect(d.slides.map((s) => [s.layout, s.title])).toEqual([['title', 'Rivers'], ['bullets', 'Why']])
    expect(d.slides[0]).toMatchObject({ sub: 'A week', notes: 'hello' })
    expect(d.slides[1].body).toEqual(['clean', 'near'])
  })
})

describe('changes to a deck', () => {
  it.each([
    ['moved', deck('a', 'b', 'c'), deck('c', 'a', 'b')],
    ['added and removed', deck('a', 'b', 'c'), deck('a', 'x', 'c', 'y')],
    ['all of it', deck('a', 'b', 'c', 'd'), deck('d', 'x', 'b', 'a')]
  ])('taking everything gives the new deck: %s', (_n, a, b) => {
    const changes = diffDecks(a, b)
    expect(applyDeck(a, changes, all(changes))).toBe(b)
  })

  it('takes one slide and leaves another', () => {
    const a = deck('a', 'b')
    const b = serializeDeck({ theme: 'night', slides: [slide('a', 'A2'), slide('b', 'B2')] })
    const changes = diffDecks(a, b)
    expect(changes.map((c) => c.id)).toEqual(['theme', 'ea', 'eb'])
    const got = parseDeck(applyDeck(a, changes, new Set(['ea'])))
    expect(got.slides.map((s) => s.title)).toEqual(['A2', 'b'])
    expect(got.theme).toBe('paper')
  })

  it('carries Otty’s change onto the user’s, unless both touched one slide', () => {
    const base = deck('a', 'b')
    const mine = serializeDeck({ theme: 'paper', slides: [slide('a', 'mine'), slide('b')] })
    const theirs = serializeDeck({ theme: 'paper', slides: [slide('a'), slide('b', 'theirs')] })
    expect(parseDeck(rebaseDeck(base, mine, theirs)!).slides.map((s) => s.title)).toEqual(['mine', 'theirs'])
    expect(rebaseDeck(base, mine, serializeDeck({ theme: 'paper', slides: [slide('a', 'other'), slide('b')] }))).toBeNull()
  })
})

it('shrinks a full slide, then says it’s too much', () => {
  expect(fitOf({ ...slide('a'), body: ['short'] })).toEqual({ step: 0, over: false })
  expect(fitOf({ ...slide('a'), body: Array(8).fill('words '.repeat(20)) }).step).toBeGreaterThan(0)
  expect(fitOf({ ...slide('a'), layout: 'picture', body: Array(8).fill('words '.repeat(30)) }).over).toBe(true)
})
