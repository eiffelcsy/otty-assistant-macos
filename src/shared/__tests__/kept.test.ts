import { describe, expect, it } from 'vitest'
import { CHANNELS } from '../api'
import { checklistCode, parseChecklist, taskList } from '../checklist'
import { rebase } from '../docs/blocks'
import { adoptIds, applyDeck, boxesOf, deckFace, deckFromSlides, deckPreview, emptyDeck, fitOf, parseDeck, rebaseDeck, serializeDeck, type DeckLayout, type DeckSlide } from '../docs/deck'
import { retryPrompt, shortError } from '../drawing'
import { cleanShelf, pebblesOf } from '../pebbles'
import { tableMarkdown, tablesOf } from '../pouchText'
import { schedule, whenWords } from '../practice'
import { copiedKeyFor, lookupsGoTo, serviceAt } from '../services'
import { parseSlides } from '../slides'
import { parseTable, toDate, toNumber } from '../table'
import { draftTile, trayKinds, validTile } from '../tiles'

describe('practising a word', () => {
  it('brings it back sooner or later by the answer', () => {
    expect(schedule({ days: 4, ease: 1.4 }, 'again', 0)).toEqual({ days: 0, ease: 1.3, dueAt: 600_000 })
    expect(schedule({ days: 0, ease: 2.5 }, 'easy', 0)).toMatchObject({ days: 3, ease: 2.6 })
    expect(schedule({ days: 170, ease: 2.5 }, 'good', 0).days).toBe(180)
  })

  it.each([[0, '10 min'], [1, 'a day'], [3, '3 days'], [8, 'a week'], [21, '3 weeks'], [35, 'a month'], [90, '3 months']])('says %i days as “%s”', (days, words) =>
    expect(whenWords(days)).toBe(words))
})

describe('a kept checklist', () => {
  it('keeps what Show me needs and nothing that quotes the screen', () => {
    const raw = { steps: [{ text: 'Open File', target: { label: 'Export', role: 'button', menu: ['File', '', 7], app: 'Notes', near: 'private words' } }, { text: '', target: {} }, null, { text: 'Done', target: 'x' }] }
    expect(parseChecklist(JSON.stringify(raw))).toEqual({ title: 'Checklist', steps: [{ text: 'Open File', target: { label: 'Export', role: 'button', menu: ['File'], app: 'Notes' } }, { text: 'Done' }] })
  })

  it('is nothing when damaged or empty', () => {
    for (const bad of ['x', 'null', '{"steps":1}', '{"steps":[]}']) expect(parseChecklist(bad)).toBeNull()
    expect(checklistCode({ title: 'T', steps: [] })).toBe('null')
    expect(taskList('```\n- [ ] inside code\n```')).toBeNull()
    expect(parseChecklist(taskList('- [x] **Pack**')!)).toEqual({ title: 'Checklist', steps: [{ text: 'Pack' }] })
    expect(parseChecklist(taskList('## Trip\n- [ ] Book')!)!.title).toBe('Trip')
  })
})

describe('keeping things from an answer', () => {
  it('names each kind, from the words before it', () => {
    const block = (lang: string, code: string) => `\n\`\`\`${lang}\n${code}\n\`\`\`\n`
    const kept = pebblesOf({
      text: block('slides', '# a') + 'A picture:' + block('svg', '<svg/>') + block('page', '<p/>') + block('mermaid', 'pie\n "a": 1') + block('mermaid', 'graph TD') + block('python', 'x'),
      charts: [{ title: '', code: 'xychart' } as never],
      pictures: [{ id: 'p1', state: 'ready', caption: '' }, { id: 'p2', state: 'making', caption: 'no' }] as never
    })
    expect(kept.map((p) => `${p.kind}:${p.title}`)).toEqual(['chart:Chart', 'deck:Slides', 'picture:A picture', 'page:Page', 'chart:Chart', 'diagram:Diagram', 'picture:Picture', expect.stringMatching(/^note:/)])
    expect(pebblesOf({ text: '' })).toEqual([])
  })

  it('takes a shelf name of 1 to 40 characters, or none', () => {
    expect(cleanShelf(null)).toBeNull()
    expect(cleanShelf('  Trips ')).toBe('Trips')
    for (const bad of [3, '   ', 'x'.repeat(41)]) expect(cleanShelf(bad)).toBeUndefined()
  })

  it('reads tables out and writes them back', () => {
    const [table] = tablesOf('Costs\n\n| *Item* | [Price](u) |\n|---|---|\n| a\\|b | "2", 3 |\n| c |\n')
    expect(table.csv).toBe('Item,Price\na|b,"""2"", 3"\nc,')
    expect(tablesOf('a | b\nnot a divider\n\n---\nx')).toEqual([])
    expect(tableMarkdown('a,b\n"x|y",1')).toBe('| a | b |\n| --- | --- |\n| x\\|y | 1 |')
  })
})

describe('charted tables', () => {
  it('reads quoted cells and names blank columns', () => {
    expect(parseTable('name,,n\n"Lee, ""K""",x,"two\nlines"\nb,y,2\n', 't.csv')).toEqual({ source: 't.csv', columns: ['name', 'Column 2', 'n'], rows: [['Lee, "K"', 'x', 'two\nlines'], ['b', 'y', '2']] })
    expect(parseTable('one line', 't')).toBeNull()
  })

  it.each([['Mar 2026', [2026, 3, 1]], ['2026 April', [2026, 4, 1]], ['5 May 2026', [2026, 5, 5]], ['June 5, 2026', [2026, 6, 5]], ['12/31/2026', [2026, 12, 31]]])('reads %s as a date', (s, want) =>
    expect(toDate(s)).toEqual(want))

  it('refuses what isn’t a date or a number', () => {
    for (const s of ['Foo 2026', '5 Foo 2026', '31 Feb 2026', '1800-01', 'soon']) expect(toDate(s)).toBeNull()
    expect(toNumber('1e999')).toBeNull()
    expect(toNumber('n/a')).toBeNull()
  })
})

describe('slides from a model', () => {
  it('splits on headings when it forgot the lines, keeps unfinished fences as words', () => {
    expect(parseSlides('# One\n~~~mermaid\n---\n# not a slide\n~~~\n# Two\n```js\nlet a\n```').slides.map((s) => s.title)).toEqual(['One', 'Two'])
    const [s] = parseSlides('# T\n```mermaid\n\n```\n1. a\n2) b').slides
    expect(s.blocks).toEqual([{ kind: 'para', text: '' }, { kind: 'list', ordered: true, items: ['a', 'b'] }])
  })
})

describe('services', () => {
  it('knows whose address and whose key it is', () => {
    expect(serviceAt('nonsense')).toBe('custom')
    expect(serviceAt('http://otter.localhost:1234/v1')).toBe('local')
    expect(copiedKeyFor('claude', ' sk-ant-' + 'a'.repeat(30) + ' ')).toBe('sk-ant-' + 'a'.repeat(30))
    expect(copiedKeyFor('openai', 'sk-ant-' + 'a'.repeat(30))).toBeNull()
    expect(copiedKeyFor('local', 'sk-' + 'a'.repeat(30))).toBeNull()
    expect(lookupsGoTo('claude')).toBe('Claude, Wikipedia and DuckDuckGo, and the page’s own site')
    expect(lookupsGoTo('openai')).toBe('Wikipedia and DuckDuckGo, and the page’s own site')
  })
})

describe('my own tiles', () => {
  it('refuses non-tiles and falls back on a half-made draft', () => {
    expect(validTile(null)).toBe(false)
    expect(draftTile('[')).toBeNull()
    expect(draftTile('null')).toBeNull()
    expect(draftTile('{"name":5}')).toBeNull()
    expect(draftTile('{"prompt":"Do it","icon":"skull","when":"never"}')).toMatchObject({ name: '', icon: 'sparkles', when: 'any' })
  })

  it('knows what kind of thing is in the tray', () => {
    const file = (kind: string) => ({ kind }) as never
    expect([...trayKinds([], [file('image')])]).toEqual(['picture', 'any'])
    expect([...trayKinds([], [file('notebook')])]).toEqual(['code', 'any'])
    expect([...trayKinds([], [file('pdf')])]).toEqual(['file', 'any'])
    expect([...trayKinds([], [], { url: 'https://a.example' } as never)]).toEqual(['page'])
    const text = (t: string) => ({ context: { kind: 'text', text: t } }) as never
    expect([...trayKinds([text('hello there')], [])]).toEqual(['text', 'any'])
    expect([...trayKinds([text('a\tb\n1\t2\n3\t4')], [])]).toEqual(['table', 'any'])
  })
})

describe('drawing errors', () => {
  it('keeps one short line for Try again', () => {
    expect(shortError(new Error('\n  Parse   error \n at x'))).toBe('Parse error')
    expect(shortError('boom')).toBe('boom')
    expect(shortError(undefined)).toBe('it could not be read')
    expect(retryPrompt('slides', 'x')).toContain('The slides')
    expect(retryPrompt('page', 'x')).toContain('The page')
    expect(retryPrompt('svg', 'x')).toContain('The drawing')
  })
})

describe('documents and decks', () => {
  const slide = (id: string, over: Partial<DeckSlide> = {}): DeckSlide => ({ id, layout: 'bullets', title: id, ...over })
  const deck = (slides: DeckSlide[], theme: 'paper' | 'night' = 'paper') => serializeDeck({ theme, slides })

  it('never guesses when both changed one block', () => {
    expect(rebase('a\n\nb', 'a\n\nb', 'a\n\nc')).toBe('a\n\nc')
    expect(rebase('a\n\nb', 'a\n\nmine', 'a\n\ntheirs')).toBeNull()
    expect(rebase('a\n\nb', 'a\n\nb\n\nnew', 'A\n\nb\n\nnew')).toBe('A\n\nb\n\nnew')
  })

  it('turns every slides layout into a deck slide', () => {
    const d = deckFromSlides('```slides\n# T\nsub\n---\n# Two\n:::columns\nleft\n+++\nright\n:::\n---\n# Big\n## 42%\n---\n# Said\n> words\n---\n# D\n~~~mermaid\ngraph TD\n~~~\n```')
    expect(d.slides.map((s) => s.layout)).toContain('quote')
    expect(d.slides.at(-1)!.notes).toContain('diagram')
  })

  it('has a place for every part of every layout', () => {
    for (const layout of ['title', 'section', 'bullets', 'two', 'picture', 'chart', 'table', 'quote'] as DeckLayout[]) {
      expect(Object.keys(boxesOf(layout)).length).toBeGreaterThan(1)
      expect(fitOf(slide('a', { layout, sub: 'x', body: ['y'] })).over).toBe(false)
    }
    expect(fitOf(slide('a', { title: '水獺'.repeat(80) })).over).toBe(true)
  })

  it('takes ids back by title', () => {
    const before = parseDeck(deck([slide('a', { title: 'One' }), slide('b', { title: 'Two' })]))
    const next = parseDeck(deck([slide('x', { title: 'Two' }), slide('a', { title: 'One' }), slide('y', { title: 'New' })]))
    expect(adoptIds(next, before).slides.map((s) => s.id)).toEqual(['b', 'a', 'y'])
  })

  it('keeps the user’s own theme unless Otty changed it differently', () => {
    const base = deck([slide('a')])
    expect(rebaseDeck(base, base, deck([slide('a')], 'night'))).toBe(deck([slide('a')], 'night'))
    expect(parseDeck(rebaseDeck(base, deck([slide('a', { title: 'mine' })]), deck([slide('a')], 'night'))!).theme).toBe('night')
    expect(rebaseDeck(base, deck([slide('a')], 'night'), deck([slide('a')], 'night'))).toBe(deck([slide('a')], 'night'))
    expect(applyDeck(base, [], new Set())).toBe(base)
  })

  it('previews a deck by its words and shows its first slide on the stone', () => {
    expect(deckPreview(deck([slide('a', { title: '**Hi**' }), slide('b', { title: '', sub: 'there' }), slide('c', { title: '' })]))).toBe('Hi · there')
    expect(parseDeck(deckFace(deck([slide('a'), slide('b')]))).slides).toHaveLength(1)
    expect(parseDeck(emptyDeck()).slides[0].layout).toBe('title')
  })
})

describe('what a feature’s window may send', () => {
  const [id, showing, event, value] = CHANNELS['features:event'].args

  it('takes short event names and small JSON only', () => {
    expect(event('add.one')).toBe(true)
    expect(event('a b')).toBe(false)
    expect(event(3)).toBe(false)
    expect(value(null)).toBe(true)
    expect(value(undefined)).toBe(false)
    expect(value(() => 1)).toBe(false)
    expect(value('x'.repeat(3000))).toBe(false)
    expect(showing(null) && showing(2) && !showing(0) && id !== undefined).toBe(true)
    expect(CHANNELS['features:view'].args[1](null)).toBe(true)
  })
})
