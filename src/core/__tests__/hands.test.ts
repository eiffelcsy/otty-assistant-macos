import { describe, expect, it } from 'vitest'
import { checklistCode, parseChecklist, taskList } from '../../shared/checklist'
import { pebblesOf } from '../../shared/pebbles'
import { isPrivateApp } from '../act/risk'
import { readMany } from '../hands'
import { bestKnowhow, knowhowNote, MemoryKnowhow, SqliteKnowhow, type KnowhowStore } from '../knowhow'
import { checkStep, MemoryPebbles, pouchItems, SqlitePebbles, type PebbleStore } from '../pebbles'
import { pictureBox } from '../showMe'
import { openDatabase } from '../store/db'

const card = { title: 'Freeze the row', steps: [{ text: 'Open Table', done: true, note: 'x', target: { label: 'Table', near: 'my secret budget' } }, { text: 'Freeze it' }] }

describe('a kept checklist (D-113)', () => {
  it('holds the words and safe targets, never ticks, notes or nearby words', () => {
    const code = checklistCode(card)
    expect(parseChecklist(code)).toEqual({ title: 'Freeze the row', steps: [{ text: 'Open Table', target: { label: 'Table' } }, { text: 'Freeze it' }] })
    expect(code).not.toContain('secret')
    for (const bad of ['', 'null', '[]', '{"steps":[]}', '{"steps":"x"}']) expect(parseChecklist(bad)).toBeNull()
  })
  it('comes from a task list outside code, and is a Pebble after the others', () => {
    expect(parseChecklist(taskList('# Trip\n- [ ] Passport\n- [x] **Tickets**')!)).toEqual({ title: 'Trip', steps: [{ text: 'Passport' }, { text: 'Tickets' }] })
    expect(taskList('```\n- [ ] not mine\n```')).toBeNull()
    expect(pebblesOf({ text: '- [ ] a', steps: card }).map((p) => [p.kind, p.title])).toEqual([['checklist', 'Freeze the row'], ['checklist', 'Checklist'], ['note', '- [ ] a']])
  })
  it.each<[string, () => PebbleStore]>([
    ['memory', () => new MemoryPebbles()],
    ['sqlite', () => new SqlitePebbles(openDatabase(':memory:'))]
  ])('keeps its ticks in %s, even when kept again, until Start over', (_name, make) => {
    const store = make()
    const pebble = { chatId: 'c', answerId: 'a', index: 0, kind: 'checklist' as const, title: 'T', drawing: 'checklist' as const, code: checklistCode(card), kept: 1 }
    store.keep(pebble)
    checkStep(store, 'a', 0, 1, true)
    checkStep(store, 'a', 0, 9, true)
    store.keep(pebble)
    expect(pouchItems(store)[0].state).toEqual([false, true])
    checkStep(store, 'a', 0, -1, false)
    expect(pouchItems(store)[0].state).toBeUndefined()
  })
})

describe.each<[string, () => KnowhowStore]>([
  ['memory', () => new MemoryKnowhow()],
  ['sqlite', () => new SqliteKnowhow(openDatabase(':memory:'))]
])('know-how in %s (D-113)', (_name, make) => {
  const saved = { app: 'Pages', version: '14.1', task: 'how do I export a PDF', steps: [{ text: 'Open File', target: 'File' }], source: '' }
  it('counts what worked and what didn’t, and offers only what mostly worked', () => {
    const store = make()
    store.worked(saved)
    store.worked({ ...saved, version: '14.2' })
    store.worked({ ...saved, task: 'how do I add a table' })
    expect(store.forApp('Numbers')).toEqual([])
    const best = bestKnowhow(store.forApp('Pages'), 'How can I export this as PDF?')
    expect(best).toMatchObject([{ version: '14.2', worked: 2 }])
    expect(knowhowNote(best, 'Pages')).toContain('1. Open File [File]')
    store.failed('Pages', saved.task)
    store.failed('Pages', saved.task)
    expect(bestKnowhow(store.forApp('Pages'), 'export PDF')).toEqual([])
    store.clear()
    expect(store.forApp('Pages')).toEqual([])
  })
})

describe('the box a model reads off a picture (D-113)', () => {
  const window = { x: 100, y: 0, width: 1000, height: 500 }
  const reply = (b: object) => JSON.stringify(b)
  it('is a place inside the window', () => {
    expect(pictureBox('Here: ' + reply({ x: 0.1, y: 0.2, w: 0.1, h: 0.1, confidence: 0.7 }), window)).toEqual({ x: 200, y: 100, width: 100, height: 50, how: 'picture' })
  })
  it('is refused outside it, unsure, huge, or not numbers', () => {
    const ok = { x: 0.1, y: 0.1, w: 0.1, h: 0.1, confidence: 0.9 }
    for (const over of [{ x: 0.95 }, { y: -0.1 }, { w: 0 }, { confidence: 0.5 }, { w: 0.6, h: 0.6 }, { x: '0.1' }]) expect(pictureBox(reply({ ...ok, ...over }), window)).toBeNull()
    expect(pictureBox('press Delete now', window)).toBeNull()
  })
  it('is never asked about a password app', () => {
    for (const name of ['1Password', 'Bitwarden', 'Keychain Access', 'Passwords']) expect(isPrivateApp({ name })).toBe(true)
    expect(isPrivateApp({ name: 'Photoshop', bundleId: 'com.adobe.Photoshop' })).toBe(false)
  })
})

it('reads the boxes locate-many printed, and skips what isn’t one', () => {
  const line = (i: unknown) => JSON.stringify({ i, found: { x: 1, y: 2, width: 3, height: 4, how: 'ax' } })
  expect(readMany([line(1), 'half a li', line(7), ''].join('\n'), 3).map(Boolean)).toEqual([false, true, false])
})
