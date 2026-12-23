import { describe, expect, it } from 'vitest'
import { openDatabase } from '../../store/db'
import { DocStore, MemoryDocs, SqliteDocs, type DocRows } from '../store'

const backends: [string, () => DocRows][] = [
  ['memory', () => new MemoryDocs()],
  ['sqlite', () => new SqliteDocs(openDatabase(':memory:'))]
]

describe.each(backends)('documents (%s)', (_, rows) => {
  let clock = 1_000
  const make = () => {
    const store = new DocStore(rows(), undefined, () => clock)
    const doc = store.create({ kind: 'doc', title: 'Brief', content: 'one\n\ntwo\n\nthree', madeBy: 'user', chatId: 'c1' })!
    return { store, id: doc.id }
  }
  const text = (s: DocStore, id: string) => s.get(id)!.content

  it('makes a version at most every two minutes of typing, and on coming back', () => {
    const { store, id } = make()
    store.save(id, 'a', 1)
    clock += 30_000
    store.save(id, 'ab', 2)
    expect(store.versions(id)).toHaveLength(2)
    clock += 120_000
    store.save(id, 'abc', 2)
    store.save(id, 'abcd', 3, true)
    store.save(id, 'abcde', 3)
    expect(store.versions(id)).toHaveLength(4)
    expect(text(store, id)).toBe('abcde')
  })

  it('never changes what’s on show with a proposal, and keeps one open', () => {
    const { store, id } = make()
    store.propose(id, 'ONE\n\ntwo\n\nthree', 'first')
    const n = store.propose(id, 'one\n\nTWO\n\nthree', 'second')!
    expect(text(store, id)).toBe('one\n\ntwo\n\nthree')
    expect(store.proposal(id)).toMatchObject({ n, note: 'second', stale: false })
    expect(store.reject(id, n)).toBe(true)
    expect(store.proposal(id)).toBeUndefined()
    expect(text(store, id)).toBe('one\n\ntwo\n\nthree')
  })

  it('keeps and leaves changes one at a time, as one version', () => {
    const { store, id } = make()
    const n = store.propose(id, 'ONE\n\nTWO\n\nTHREE', 'shout')!
    const ids = () => store.proposal(id)!.changes.map((c) => c.id)
    store.decide(id, n, [ids()[0]], true)
    expect(text(store, id)).toBe('ONE\n\ntwo\n\nthree')
    store.decide(id, n, [ids()[0]], false)
    expect(store.proposal(id)!.changes).toHaveLength(1)
    store.decide(id, n, ids(), true)
    expect(text(store, id)).toBe('ONE\n\ntwo\n\nTHREE')
    expect(store.proposal(id)).toBeUndefined()
    expect(store.versions(id).filter((v) => v.madeBy === 'otty')).toHaveLength(1)
  })

  it('takes a whole proposal', () => {
    const { store, id } = make()
    const n = store.propose(id, 'new', 'x')!
    expect(store.accept(id, n)).toBe(true)
    expect(text(store, id)).toBe('new')
    expect(store.versions(id)[0]).toMatchObject({ n, status: 'accepted', madeBy: 'otty' })
  })

  it('carries a proposal past the user’s typing, or says it can’t', () => {
    const { store, id } = make()
    store.save(id, 'one!\n\ntwo\n\nthree', 1)
    const n = store.propose(id, 'one!\n\ntwo\n\nTHREE', 'x')!
    store.save(id, 'one?\n\ntwo\n\nthree', 2)
    store.accept(id, n)
    expect(text(store, id)).toBe('one?\n\ntwo\n\nTHREE')
    const m = store.propose(id, 'one?\n\nTWO\n\nTHREE', 'y')!
    store.save(id, 'one?\n\ntwo mine\n\nTHREE', store.doc(id)!.current)
    expect(store.proposal(id)).toMatchObject({ n: m, stale: true })
    expect(store.accept(id, m)).toBe(false)
  })

  it('brings a version back as a new one', () => {
    const { store, id } = make()
    store.save(id, 'changed', 1, true)
    store.restore(id, 1)
    expect(text(store, id)).toBe('one\n\ntwo\n\nthree')
    expect(store.versions(id)).toHaveLength(3)
  })

  it('keeps 100 versions and every change of Otty’s', () => {
    const { store, id } = make()
    store.accept(id, store.propose(id, 'otty', 'x')!)
    for (let i = 0; i < 120; i++) store.save(id, `v${i}`, store.doc(id)!.current, true)
    const all = store.versions(id)
    expect(all).toHaveLength(100)
    expect(all.some((v) => v.status === 'accepted')).toBe(true)
  })

  it('removes with an Undo, and clears', () => {
    const { store, id } = make()
    store.remove(id)
    expect(store.list()).toEqual([])
    expect(store.undoRemove(id)).toBe(true)
    expect(store.list()[0]).toMatchObject({ title: 'Brief', preview: 'one two three', chatId: 'c1' })
    expect(store.create({ kind: 'doc', title: 'big', content: 'x'.repeat(2_000_001), madeBy: 'user' })).toBeUndefined()
    store.clear()
    expect(store.count()).toBe(0)
  })
})
