import { describe, expect, it } from 'vitest'
import type { ActivityItem } from '../../shared/types'
import { sayKey, sayQueue } from '../say'

// D-87, Spec 14 Part 4: what the pool's speech box asks.

const waiting = (id: string, chatId: string, url = `https://${id}.example/`): ActivityItem => ({
  id,
  kind: 'job',
  title: `Look ${id}`,
  state: 'waiting',
  pages: 1,
  waitUrl: url,
  unseen: true,
  work: { chatId, line: 'Needs your OK', done: 1, expected: 6, receipts: [], asking: { kind: 'read', title: 'Read this page?', yes: 'Read it', host: `${id}.example` } }
})

describe('the speech box', () => {
  it('asks each waiting look-up’s question, oldest first, in Otty’s own voice', () => {
    const q = sayQueue([waiting('a', 'c1'), waiting('b', 'c2')], null, new Set(), false)
    expect(q.map((i) => [i.id, i.card.title, i.card.host])).toEqual([
      ['a', 'Can I read this page?', 'a.example'],
      ['b', 'Can I read this page?', 'b.example']
    ])
  })

  it('steps aside for the chat on show, whose card asks the same thing', () => {
    expect(sayQueue([waiting('a', 'c1'), waiting('b', 'c2')], 'c1', new Set(), false).map((i) => i.id)).toEqual(['b'])
  })

  it('never asks the same question twice after Not now, but does ask the next one', () => {
    const first = waiting('a', 'c1', 'https://one.example/')
    const notNow = new Set([sayKey(first)])
    expect(sayQueue([first], null, notNow, false)).toEqual([])
    expect(sayQueue([waiting('a', 'c1', 'https://two.example/')], null, notNow, false)).toHaveLength(1)
  })

  it('says nothing while everything is paused, and nothing for work without a card or not waiting', () => {
    expect(sayQueue([waiting('a', 'c1')], null, new Set(), true)).toEqual([])
    const { work: _work, ...noCard } = waiting('b', 'c1')
    expect(sayQueue([noCard, { ...waiting('c', 'c1'), state: 'working' }], null, new Set(), false)).toEqual([])
  })
})
