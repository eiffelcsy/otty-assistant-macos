import { describe, expect, it } from 'vitest'
import { docFacts, docMeta, docBody } from '../doc'
import { pebbleIndex, pebblesOf } from '../pebbles'

// D-87: a look-up's report as a doc Pebble.

const DOC = '# Train times to *Sendai*\n\nThe [Hayabusa](https://www.jreast.co.jp/en/x) leaves at 8:36. See <https://jreast.co.jp/b> and [a map](https://maps.example/c).'

describe('docs', () => {
  it('takes its title from the first heading, and counts its sources by host, once each', () => {
    const facts = docFacts(DOC)
    expect(facts).toEqual({ title: 'Train times to Sendai', minutes: 1, sources: ['jreast.co.jp', 'maps.example'] })
    expect(docMeta(facts)).toBe('Doc · 2 sources · 1 min read')
  })

  it('drops only the first heading for the card’s preview', () => {
    expect(docBody('# Title\n\nBody\n\n# Later')).toBe('Body\n\n# Later')
    expect(docBody('No heading')).toBe('No heading')
  })

  it('has a title and a reading time even with no heading, links or words', () => {
    expect(docFacts('')).toEqual({ title: 'Report', minutes: 1, sources: [] })
    expect(docMeta(docFacts('plain'))).toBe('Doc · 1 min read')
    expect(docFacts('word '.repeat(880)).minutes).toBe(4)
  })

  it('is a Pebble after the answer’s drawings, so a drawing kept before keeps its number', () => {
    const answer = { text: `Short answer.\n\n\`\`\`doc\n${DOC}\n\`\`\`\n\nA diagram:\n\n\`\`\`mermaid\ngraph TD; A-->B\n\`\`\``, charts: [] }
    expect(pebblesOf(answer).map((p) => [p.kind, p.drawing, p.title])).toEqual([
      ['diagram', 'mermaid', 'A diagram'],
      ['doc', 'doc', 'Train times to Sendai'],
      ['note', 'note', 'Short answer.']
    ])
    expect(pebbleIndex(answer, DOC)).toBe(1)
  })
})
