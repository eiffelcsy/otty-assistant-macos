import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmCard } from '../../../shared/types'
import type { PickedFolder } from '../../settings'

let picked: PickedFolder[] = []
vi.mock('../../settings', () => ({ getStored: () => ({ folders: picked }), saveFolders: (f: PickedFolder[]) => (picked = f) }))

const { changeFiles, recoverFiles, undoFiles } = await import('../../chat/folders')
const { MemoryFileChanges } = await import('../changes')
const { MemoryLedger } = await import('../../ledger')
const { setFolderChange } = await import('..')

let root: string
let changes = new MemoryFileChanges()
const cards: ConfirmCard[] = []
const turn = (answer: (card: ConfirmCard) => boolean) => ({
  confirm: async (card: ConfirmCard) => (cards.push(card), answer(card)),
  disk: { changes, kept: join(root, '..', `${root.split('/').at(-1)}-kept`) },
  chatId: 'c',
  answerId: 'a'
})
const args = { folder: 'notes', note: 'tidy', changes: [{ kind: 'move', from: 'a.txt', to: 'Old/a.txt' }] }

beforeEach(() => {
  root = join(realpathSync(mkdtempSync(join(tmpdir(), 'otty-chat-'))), 'Notes')
  mkdirSync(root)
  writeFileSync(join(root, 'a.txt'), 'A')
  picked = [{ id: 'f', path: root, name: 'Notes', change: true }]
  changes = new MemoryFileChanges()
  cards.length = 0
})
afterEach(() => rmSync(join(root, '..'), { recursive: true, force: true }))

describe('changing files from a chat', () => {
  it('asks once with every change, does it, and Undo puts it back', async () => {
    const out = await changeFiles(turn(() => true), args)
    expect(cards.map((c) => c.kind)).toEqual(['files'])
    expect(cards[0].files!.map((f) => f.text)).toEqual(['Move a.txt to Old/a.txt', 'New folder Old'])
    expect(out).toMatchObject({ status: 'done', result: 'Changed files in Notes: moved 1, made 1 folders.' })
    expect(readFileSync(join(root, 'Old/a.txt'), 'utf8')).toBe('A')
    expect(await undoFiles(turn(() => true).disk, out.undo!.ref)).toEqual({ ok: true, said: '' })
    expect(existsSync(join(root, 'Old'))).toBe(false)
  })

  it('does nothing when skipped', async () => {
    expect((await changeFiles(turn(() => false), args)).status).toBe('denied')
    expect(existsSync(join(root, 'a.txt'))).toBe(true)
  })

  it('refuses in a Look only folder unless the user allows it on the card', async () => {
    picked[0].change = false
    expect((await changeFiles(turn((c) => c.kind !== 'folder'), args)).result).toContain('Look only')
    expect(cards.map((c) => c.kind)).toEqual(['folder'])
    expect(existsSync(join(root, 'a.txt'))).toBe(true)
    // A yes that didn't come with the grant changes nothing.
    expect((await changeFiles(turn(() => true), args)).status).toBe('denied')
    const allowed = await changeFiles(turn((c) => (c.folderId && setFolderChange(c.folderId, true), true)), args)
    expect(allowed.status).toBe('done')
  })

  it('stops if the folder is taken back while the card waits', async () => {
    const out = await changeFiles(turn(() => ((picked = []), true)), args)
    expect(out.status).toBe('denied')
    expect(existsSync(join(root, 'a.txt'))).toBe(true)
  })

  it('gives a batch Otty quit during its Undo', async () => {
    const ledger = new MemoryLedger()
    ledger.start({ at: 1, tool: 'change_files', chatId: 'c', answerId: 'a', summary: 'Changing files', undo: 'files' })
    await changeFiles(turn(() => true), args)
    recoverFiles(ledger, changes)
    expect(ledger.list()[0]).toMatchObject({ status: 'done', ref: expect.stringMatching(/^a\./) })
  })
})
