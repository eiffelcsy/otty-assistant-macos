import { mkdtempSync, readFileSync, rmSync, statSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { databaseKey, getApiKey, getPublic, setSettingsBackend, update } from '../../core/settings'
import { nodeSettings } from '../settings'

const folder = mkdtempSync(join(tmpdir(), 'otty-node-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))
const dbKey = 'ab'.repeat(32)

describe('the Node shell’s settings', () => {
  it('takes both keys from the environment and writes neither', () => {
    setSettingsBackend(nodeSettings(folder, { dbKey, apiKey: 'sk-from-env' }))
    update({ baseUrl: 'https://models.example/v1', apiKey: 'sk-typed' })
    expect(databaseKey()).toEqual({ key: dbKey })
    expect(getApiKey()).toBe('sk-from-env')
    expect(getPublic()).toMatchObject({ hasApiKey: true, keychain: false, savedKeys: [] })
    const file = join(folder, 'settings.json')
    expect(readFileSync(file, 'utf8')).not.toMatch(new RegExp(`sk-|${dbKey}`))
    expect(statSync(file).mode & 0o777).toBe(0o600)
  })

  it('lends the key to the chosen address only', () => {
    setSettingsBackend(nodeSettings(folder, { dbKey, apiKey: 'sk-from-env' }))
    expect(getApiKey('https://elsewhere.example/v1')).toBeNull()
    expect(getApiKey('https://api.openai.com/v1')).toBeNull()
  })

  it('refuses to lock anything', () => {
    const k = nodeSettings(folder, { dbKey, apiKey: null }).keychain
    expect(k.available()).toBe(false)
    expect(() => k.lock('secret')).toThrow(/Keychain isn’t available/)
  })
})
