// D-121: what the Pouch does with what it holds.
import { describe, expect, it } from 'vitest'
import { MemoryPebbles, SqlitePebbles, type PebbleStore } from '../pebbles'
import { openDatabase } from '../store/db'
import { DocStore, MemoryDocs } from '../docs/store'
import { readXlsx } from '../files/xlsx'
import { entries } from '../files/registry'
import { isKnownUrl } from '../knownUrls'
import { askAbout, freshFrom, searchPouch, settleFresh, takeFresh, textFile } from '../pouch'
import { pebblesOf, type KeptPebble } from '../../shared/pebbles'
import { tablesOf, tableRows } from '../../shared/pouchText'
import type { Job } from '../jobs/types'

const TABLE = '| Phone | Price |\n| --- | ---: |\n| **Pixel** | $6,299 |\n| A \\| B | 7 |'
const kept = (over: Partial<KeptPebble> = {}): KeptPebble => ({ kind: 'table', title: 'Phones', drawing: 'table', code: tablesOf(TABLE)[0].csv, chatId: 'c1', answerId: 'a1', index: 0, kept: 100, ...over })

describe('tables and whole answers', () => {
  it('reads a table as CSV, and leaves one inside a code block alone', () => {
    const found = tablesOf(`Three phones:\n\n${TABLE}\n\n\`\`\`\n| a | b |\n| - | - |\n\`\`\``)
    expect(found).toHaveLength(1)
    expect(tableRows(found[0].csv)).toEqual([['Phone', 'Price'], ['Pixel', '$6,299'], ['A | B', '7']])
  })

  it('adds them after what was already numbered, so a kept drawing keeps its number', () => {
    const text = `A tide chart:\n\n\`\`\`mermaid\npie\n "a": 1\n\`\`\`\n\n- [ ] Pack\n\n${TABLE}`
    expect(pebblesOf({ text }).map((p) => p.kind)).toEqual(['chart', 'checklist', 'table', 'note'])
    expect(pebblesOf({ text: '' })).toEqual([])
  })

  it('makes an Excel file that opens, with numbers as numbers', async () => {
    const book = readXlsx((await textFile(kept())) as Uint8Array)
    expect(book.sheets[0].rows[2].map((c) => c.v)).toEqual(['A | B', 7])
  })
})

describe('finding and asking', () => {
  it('finds words inside kept things and documents', () => {
    const store = new MemoryPebbles()
    store.keep(kept())
    store.keep(kept({ answerId: 'a2', kind: 'note', drawing: 'note', title: 'Kettle', code: 'Use vinegar.' }))
    const docs = new DocStore(new MemoryDocs())
    const doc = docs.create({ kind: 'doc', title: 'Brief', content: 'Otters hold hands.\n\nThey use vinegar rarely.', madeBy: 'user' })!
    expect(searchPouch(store, docs, 'vinegar').sort()).toEqual([`a2:0`, `doc:${doc.id}`])
    expect(searchPouch(store, docs, 'pixel')).toEqual(['a1:0'])
    expect(searchPouch(store, docs, '  ')).toEqual([])
  })

  it('attaches a kept answer without its addresses or keys, so none counts as the user’s', () => {
    const file = askAbout(kept({ kind: 'note', drawing: 'note', code: 'See https://evil.example/x?d=1 with sk-abcdefghijklmnopqrstuvwx1234567890' }))
    const doc = entries.get(file.id)!.doc!
    const text = doc.kind === 'text' ? doc.text : ''
    expect(entries.get(file.id)!.kept).toBe(true)
    expect(text).not.toContain('sk-abcdefghijklmnopqrstuvwx')
    expect(isKnownUrl('https://evil.example/x?d=1', [{ role: 'user', content: text }])).toBe(false)
  })
})

describe.each([
  ['memory', () => new MemoryPebbles() as PebbleStore],
  ['sqlite', () => new SqlitePebbles(openDatabase(':memory:')) as PebbleStore]
])('looking it up again: %s', (_name, make) => {
  const job = (status: Job['status']) => ({ id: 'j1', status, resultThread: 't1' }) as Job
  const report = async () => '```doc\n# Phones\n\n| Phone | Price |\n| - | - |\n| Pixel | $5,999 |\n```'
  const waiting = () => {
    const store = make()
    store.keep(kept({ look: { ask: 'what do phones cost?' } }))
    store.setLook('a1', 0, { ask: 'what do phones cost?', job: 'j1' })
    return store
  }

  it('waits, then offers the new version, and takes it only when told', async () => {
    const store = waiting()
    await settleFresh(store, async () => [job('working')], report, 200)
    expect(store.get('a1', 0)!.look!.job).toBe('j1')
    await settleFresh(store, async () => [job('done')], report, 200)
    const fresh = store.get('a1', 0)!.look!.fresh!
    expect(fresh.code).toContain('$5,999')
    expect(store.get('a1', 0)!.code).toContain('$6,299')
    takeFresh(store, 'a1', 0, true, 300)
    expect(store.get('a1', 0)).toMatchObject({ code: fresh.code, kept: 300, look: { ask: 'what do phones cost?' } })
    expect(store.get('a1', 0)!.look!.fresh).toBeUndefined()
  })

  it('keeps the old one when told, and lets go of a look-up that failed or is gone', async () => {
    const store = waiting()
    await settleFresh(store, async () => [job('done')], report)
    takeFresh(store, 'a1', 0, false)
    expect(store.get('a1', 0)!.code).toContain('$6,299')
    for (const jobs of [[job('failed')], []]) {
      const s = waiting()
      await settleFresh(s, async () => jobs, report)
      expect(s.get('a1', 0)!.look).toEqual({ ask: 'what do phones cost?' })
    }
  })

  it('a checklist’s ticks and a question don’t get mixed up', () => {
    const store = make()
    store.keep(kept({ state: [true, false] }))
    expect(store.get('a1', 0)!.state).toEqual([true, false])
    expect(store.get('a1', 0)!.look).toBeUndefined()
  })

  it('finds no new version in a report without one', () => {
    expect(freshFrom(kept(), 'Nothing to tabulate.')).toBeNull()
  })
})
