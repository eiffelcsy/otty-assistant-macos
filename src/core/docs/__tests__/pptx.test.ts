import { describe, expect, it } from 'vitest'
import { parseDeck } from '../../../shared/docs/deck'
import { deckContent } from '../../chat/docs'
import { readPptx } from '../../files/pptx'
import { MemoryDocs, DocStore } from '../store'
import { toPptx } from '../pptx'

const tables = [{ source: 'sales.csv', columns: ['Month', 'Sales'], rows: [['Jan', '10'], ['Feb', '30'], ['Jan', '5']] }]
const json = (slides: unknown[]) => JSON.stringify({ slides })

describe('Otty’s deck numbers', () => {
  it('come from the chat’s table', () => {
    const made = deckContent(json([{ layout: 'chart', title: 'Sales', chart: { table: 'sales.csv', x: 'Month', y: 'Sales', type: 'bar' } }]), '', tables)
    if (typeof made === 'string') throw new Error(made)
    expect(parseDeck(made.body).slides[0].chart).toEqual({ type: 'bar', labels: ['Feb', 'Jan'], series: [{ name: 'Sales', values: [30, 15] }] })
    // Sent back unchanged, they're kept.
    expect(typeof deckContent(made.body, made.body, [])).toBe('object')
  })

  it('are refused when the model writes them', () => {
    const literal = { type: 'bar', labels: ['Jan'], series: [{ name: 'Sales', values: [999] }] }
    expect(deckContent(json([{ layout: 'chart', chart: literal }]), '', tables)).toMatch('Name the table')
    expect(deckContent(json([{ layout: 'chart', chart: { ...literal, table: 'sales.csv' } }]), '', tables)).toMatch('Name the table')
  })
})

it('a deck goes to PowerPoint and reads back', async () => {
  const deck = parseDeck(
    json([
      { layout: 'title', title: 'River week', sub: 'Talks and walks', notes: 'Say hello' },
      { layout: 'bullets', title: 'Plan', body: ['Book the **hall**', '  Ask Mei'] },
      { layout: 'two', title: '兩邊', left: ['左'], right: ['右'] },
      { layout: 'chart', title: 'Sales', chart: { type: 'bar', labels: ['Feb', 'Jan'], series: [{ name: 'Sales', values: [30, 15] }] } },
      { layout: 'table', title: 'Days', table: { columns: ['Day'], rows: [['Mon']] } },
      { layout: 'picture', title: 'Map', picture: { pebble: 'a:0' } }
    ])
  )
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  const back = readPptx(await toPptx(deck, [{ png, width: 100, height: 50 }]))
  expect(back.map((s) => s.title)).toEqual(['River week', 'Plan', '兩邊', 'Sales', 'Days', 'Map'])
  expect(back[0].notes).toBe('Say hello')
  expect(back[1].body.join('\n')).toMatch(/Book the hall\nAsk Mei/)
  expect(back[3].body.join()).toContain('| Feb | 30 |')
  expect(back[3].body.join()).toContain('| Jan | 15 |')
  expect(back[4].body.join()).toContain('| Mon |')
  expect(back[5].body.join()).toContain('[Picture: Map]')
})

it('the store keeps and leaves a deck’s changes slide by slide', () => {
  const store = new DocStore(new MemoryDocs())
  const a = JSON.stringify(parseDeck(json([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }])))
  const doc = store.create({ kind: 'slides', title: 'D', content: a, madeBy: 'otty' })!
  const n = store.propose(doc.id, a.replace('"A"', '"A2"').replace('"B"', '"B2"'), 'x')!
  expect(store.decide(doc.id, n, ['ea'], true)).toBe(true)
  expect(store.decide(doc.id, n, ['eb'], false)).toBe(true)
  expect(parseDeck(store.get(doc.id)!.body).slides.map((s) => s.title)).toEqual(['A2', 'B'])
  expect(store.get(doc.id)!.proposal).toBeUndefined()
  expect(store.list()[0]).toMatchObject({ preview: 'A2 · B' })
})
