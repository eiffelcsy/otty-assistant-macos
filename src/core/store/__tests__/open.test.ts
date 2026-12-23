import { existsSync, mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'otty-store-'))
const setDatabaseFailed = vi.fn()
vi.mock('../../settings', () => ({ getStored: () => ({ keepChats: 'forever' }), setDatabaseFailed, setDataLocked: vi.fn(), databaseKey: () => ({ none: 'no-keychain' }) }))

it('with a damaged database, says so and leaves the old chats.json for next time', async () => {
  writeFileSync(join(dir, 'otty.db'), 'not a database, and long enough to be read as one'.repeat(20))
  writeFileSync(join(dir, 'chats.json'), '[]')
  const { chatStore, closeStore, setDataFolder } = await import('..')
  setDataFolder(dir)
  expect(await chatStore().list()).toEqual([])
  expect(setDatabaseFailed).toHaveBeenCalledOnce()
  expect(existsSync(join(dir, 'chats.json'))).toBe(true)
  closeStore()
})
