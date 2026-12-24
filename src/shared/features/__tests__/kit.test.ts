import { describe, expect, it } from 'vitest'
import { cleanManifest, cleanNode, eventsIn, MAX_NODES, outline, walkNodes } from '../kit'

const manifest = (over: object = {}) => cleanManifest({ name: 'Water log', icon: 'water', about: 'Counts glasses', uses: ['storage'], ...over })

describe('what a feature may say about itself', () => {
  it('keeps only what it knows, hiding characters that would disguise a name', () => {
    expect(manifest({ name: ' 喝\u202e水  記事 ', uses: ['home', 'storage', 'home'], about: 5, extra: 1 })).toEqual({ name: '喝水 記事', icon: 'water', about: '', uses: ['storage', 'home'] })
    expect(manifest({ uses: ['timer'], timers: [{ id: 'a', every: 1.4 }, { id: 'b', at: '23:59' }] }).timers).toEqual([{ id: 'a', every: 1 }, { id: 'b', at: '23:59' }])
  })

  it.each([
    [{ name: '' }, '1 to 24'],
    [{ name: 'x'.repeat(25) }, '1 to 24'],
    [{ name: 3 }, '1 to 24'],
    [{ name: 'Set-tings' }, 'own names'],
    [{ name: 'Ｏｔｔｙ' }, 'own names'],
    [{ name: '設定' }, 'own names'],
    [{ name: '!!!' }, 'own names'],
    [{ name: 'Оtty' }, 'mixes alphabets'],
    [{ icon: 'skull' }, 'icon must be'],
    [{ uses: ['files'] }, 'uses may only hold'],
    [{ uses: ['calendar', 'ask'] }, 'both calendar and ask'],
    [{ uses: ['timer'], timers: 'x' }, 'at most 5'],
    [{ uses: ['timer'], timers: Array(6).fill({ id: 'a', every: 1 }) }, 'at most 5'],
    [{ uses: ['timer'], timers: [null] }, 'must be an object'],
    [{ uses: ['timer'], timers: [{ id: 'a b', every: 5 }] }, 'needs an id'],
    [{ uses: ['timer'], timers: [{ id: 'a', every: 0 }] }, 'every (minutes'],
    [{ uses: ['timer'], timers: [{ id: 'a', at: '24:00' }] }, 'every (minutes'],
    [{ timers: [{ id: 'a', every: 5 }] }, 'need "timer"']
  ])('refuses %j', (over, why) => expect(() => manifest(over)).toThrow(why))

  it('refuses something that isn’t a manifest at all', () => {
    for (const bad of [null, 'x', []]) expect(() => cleanManifest(bad)).toThrow('The manifest must be an object')
  })
})

const tree = cleanNode({
  type: 'stack',
  gap: 'huge',
  style: 'position:fixed',
  children: [
    { type: 'row', children: [{ type: 'button', label: 'Add', event: 'add', tone: 'neon', value: { n: 1 } }, null, false, { type: 'icon-button', icon: 'skull', label: 'Go', event: 'go' }] },
    { type: 'group', label: 'Today', children: [{ type: 'card', children: [{ type: 'text', role: 'huge', text: 7 }] }] },
    { type: 'number', value: 3 },
    { type: 'field', label: 'Cups', event: 'cups', kind: 'number' },
    { type: 'field', label: 'Day', event: 'day', kind: 'date' },
    { type: 'field', label: 'At', event: 'at', kind: 'time' },
    { type: 'field', label: 'Note', event: 'note', kind: 'password', value: 'x' },
    { type: 'toggle', label: 'Done', event: 'done', value: 'yes' },
    { type: 'choice', label: 'Size', event: 'size', options: [{ label: 'Small', value: 's' }, { label: 'Big', value: 'b' }] },
    { type: 'slider', label: 'How much', event: 'amount', value: 2, step: 0 },
    { type: 'list', items: [{ title: 'A', sub: 'b', trailing: 0, event: 'row', value: 4, checked: false }, { title: 'B', trailing: null }, { title: 'C', event: 'open' }] },
    { type: 'progress', value: 3 },
    { type: 'ring', value: -1, label: 'Focus', until: 99, seconds: 0 },
    { type: 'ring', value: 0.5 },
    { type: 'chart', chart: 'radar', labels: ['Mon'], series: [1] },
    { type: 'table', columns: ['A'], rows: [['1']] },
    { type: 'countdown', until: 5 },
    { type: 'empty', text: 'Nothing yet' },
    { type: 'divider' }
  ]
})

describe('what a feature may draw', () => {
  const parts = walkNodes(tree)
  const part = (type: string) => parts.find((n) => n.type === type)

  it('keeps known fields with safe defaults and nothing else', () => {
    expect(tree).toMatchObject({ type: 'stack', gap: 'normal', align: 'stretch' })
    expect(tree).not.toHaveProperty('style')
    expect(part('row')).toMatchObject({ align: 'start', children: [{ tone: 'soft', value: { n: 1 } }, { icon: 'plus' }] })
    expect(part('text')).toEqual({ type: 'text', role: 'body', text: '7' })
    expect(part('toggle')).toMatchObject({ value: false })
    expect(part('slider')).toMatchObject({ min: 0, max: 100, step: 1 })
    expect(part('progress')).toMatchObject({ value: 1, label: '' })
    expect(parts.filter((n) => n.type === 'ring')).toEqual([{ type: 'ring', value: 0, label: 'Focus', until: 99, seconds: 1 }, { type: 'ring', value: 0.5, label: '' }])
    expect(part('chart')).toMatchObject({ chart: 'bar', title: '' })
    expect(part('list')).toMatchObject({ items: [{ title: 'A', sub: 'b', trailing: '0', checked: false }, { title: 'B' }, { title: 'C', event: 'open' }] })
  })

  it('lists what a window could send back', () => {
    expect(eventsIn(tree)).toEqual([
      { event: 'add', value: { n: 1 } }, { event: 'go', value: null },
      { event: 'cups', value: '3' }, { event: 'day', value: '2026-01-02' }, { event: 'at', value: '09:30' }, { event: 'note', value: 'Hello' },
      { event: 'done', value: true }, { event: 'size', value: 's' }, { event: 'size', value: 'b' }, { event: 'amount', value: 100 },
      { event: 'row', value: 4 }, { event: 'open', value: null }
    ])
  })

  it('reads back as an indented outline', () => {
    expect(outline(cleanNode({ type: 'card', children: [{ type: 'divider' }] }))).toBe('card\n  divider')
  })

  it.each([
    [{ type: 'iframe' }, 'no part called'],
    [{ type: 'text', text: {} }, 'text must be text'],
    [{ type: 'ring', value: 'x' }, 'value must be a number'],
    [{ type: 'button', label: 'x', event: 'bad event' }, 'event must be a name'],
    [{ type: 'button', label: 'x', event: 'e', value: 'y'.repeat(3000) }, 'small JSON'],
    [{ type: 'button', label: 'x', event: 'e', value: () => 1 }, 'small JSON'],
    [{ type: 'row', children: 'x' }, 'children must be a list'],
    [{ type: 'choice', label: 'x', event: 'e', options: Array(13).fill({}) }, 'at most 12'],
    [{ type: 'choice', label: 'x', event: 'e', options: [1] }, 'An option must be an object'],
    [{ type: 'chart', labels: ['a', 'b'], series: [1] }, 'for each label'],
    [{ type: 'stack', children: Array(MAX_NODES).fill({ type: 'divider' }) }, 'more than 500 parts'],
    [{ type: 'stack', children: Array(5).fill({ type: 'list', items: Array(100).fill({ title: 'x' }) }) }, 'more than 500 parts']
  ])('refuses %#', (node, why) => expect(() => cleanNode(node)).toThrow(why))

  it('refuses a tree nested too deep', () => {
    let node: object = { type: 'divider' }
    for (let i = 0; i < 12; i++) node = { type: 'card', children: [node] }
    expect(() => cleanNode(node)).toThrow('nested more than 12 deep')
  })
})
