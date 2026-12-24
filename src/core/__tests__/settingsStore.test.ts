// The settings and keys over a fake Mac: old files, damaged files, a Keychain that says no.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_WIDGETS } from '../../shared/homeWidgets'
import * as settings from '../settings'

let file: string | null = null
let open = true
let env: { apiKey: string | null; dbKey: string } | undefined
let packaged = true
const login = { on: false }
const backend = (): settings.SettingsBackend => ({
  read: () => file,
  write: (t) => {
    file = t
  },
  setAside: () => {
    file = null
  },
  keychain: {
    available: () => open,
    lock: (s) => Buffer.from('locked:' + s).toString('base64'),
    unlock: (s) => {
      const out = Buffer.from(s, 'base64').toString('utf8')
      if (!out.startsWith('locked:')) throw new Error('no')
      return out.slice(7)
    }
  },
  systemLanguages: () => ['en-HK'],
  packaged: () => packaged,
  loginItem: { get: () => login.on, set: (on) => (login.on = on) },
  env
})
const start = (saved?: object | string) => {
  file = saved === undefined ? null : typeof saved === 'string' ? saved : JSON.stringify(saved)
  settings.setSettingsBackend(backend())
  return settings.getStored()
}
const onDisk = () => JSON.parse(file!)
const plain = (key: string) => ({ enc: Buffer.from(key).toString('base64'), plain: true })

beforeEach(() => {
  open = true
  env = undefined
  packaged = true
  login.on = false
})

describe('old and damaged files', () => {
  it('moves the single old key to its service and locks a plain one', () => {
    start({ apiKeyEnc: plain('k1').enc, apiKeyPlain: true })
    expect(onDisk().apiKeys.deepseek.plain).toBeUndefined()
    expect(onDisk()).not.toHaveProperty('apiKeyEnc')
    expect(settings.getApiKey()).toBe('k1')
  })

  it('leaves a plain key readable until the Keychain works', () => {
    open = false
    start({ apiKeys: { deepseek: plain('k1') } })
    expect(settings.getApiKey()).toBe('k1')
  })

  it('keeps the database key out of a damaged file', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    start('{"dbKey": "QUJD", oops')
    expect(onDisk().dbKey).toBe('QUJD')
    start('nonsense')
    expect(settings.getStored().dbKey).toBeUndefined()
    error.mockRestore()
  })

  it.each([
    [['calendar', 'today', 'after', 'tiles'], HOME_WIDGETS],
    [['calendar', 'due', 'today', 'after', 'tiles'], HOME_WIDGETS.filter((w) => w !== 'phrases')],
    [['today'], ['today']]
  ])('gives an untouched Home %j its new widgets, once', (saved, now) => {
    expect(start({ homeWidgets: saved }).homeWidgets).toEqual(now)
    expect(start({ homeWidgets: saved, dueWidgetAdded: true }).homeWidgets).toEqual(saved)
  })
})

describe('keys', () => {
  it('never lends one custom address’s key to another, and says when one won’t unlock', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    start()
    settings.update({ baseUrl: 'https://a.example/v1', apiKey: ' secret ' })
    expect(settings.getApiKey()).toBe('secret')
    expect(settings.getApiKey('https://b.example/v1')).toBeNull()
    expect(settings.getPublic()).toMatchObject({ hasApiKey: true, savedKeys: ['custom'] })
    settings.update({ bestModel: { baseUrl: 'https://b.example/v1', apiFormat: 'auto', model: 'm' }, bestApiKey: 'other' })
    expect(settings.getApiKey()).toBe('secret')
    settings.update({ apiKey: '' })
    expect(settings.getApiKey()).toBeNull()
    start({ apiKeys: { deepseek: { enc: 'AAAA' } } })
    expect(settings.getApiKey()).toBeNull()
    error.mockRestore()
  })

  it('saves no key without the Keychain', () => {
    open = false
    start()
    expect(settings.update({ apiKey: 'k' })).toMatchObject({ hasApiKey: false, keychain: false })
    expect(file).not.toContain('"enc"')
  })

  it('takes a development or handed-in key only where it belongs', () => {
    packaged = false
    vi.stubEnv('DEEPSEEK_API_KEY', 'dev-key')
    start()
    expect(settings.getApiKey()).toBe('dev-key')
    expect(settings.getApiKey('https://api.openai.com/v1')).toBeNull()
    vi.unstubAllEnvs()
    packaged = true
    env = { apiKey: 'handed', dbKey: 'db' }
    start()
    expect(settings.getApiKey()).toBe('handed')
    expect(settings.getApiKey('not a url')).toBeNull()
    expect(settings.databaseKey()).toEqual({ key: 'db' })
  })
})

describe('pictures', () => {
  const setup = (service: string, extra: object = {}) => {
    settings.update({ picturesService: service, ...extra } as never)
    return settings.pictureSetup()
  }

  it('is nobody until there’s an address and a key', () => {
    start()
    expect(settings.pictureSetup()).toBeNull()
    expect(setup('nonsense')).toBeNull()
    expect(setup('gemini')).toBeNull()
    settings.savePictureKey('g-key')
    expect(settings.pictureSetup()).toMatchObject({ service: 'gemini', key: 'g-key' })
    settings.savePictureKey('')
    expect(settings.pictureSetup()).toBeNull()
  })

  it('shares OpenAI’s key, and pins a custom one to its address', () => {
    start()
    setup('openai')
    settings.savePictureKey('o-key')
    expect(settings.getApiKey('https://api.openai.com/v1')).toBe('o-key')
    expect(settings.pictureSetup()!.key).toBe('o-key')
    expect(setup('custom', { picturesAddress: 'not a url' })).toBeNull()
    expect(setup('custom', { picturesAddress: 'http://one.example' })).toMatchObject({ key: null })
    settings.savePictureKey('c-key')
    expect(settings.pictureSetup()!.key).toBe('c-key')
    expect(setup('custom', { picturesAddress: 'http://two.example' })!.key).toBeNull()
    start({ picturesService: 'gemini', pictureKeys: { gemini: { enc: 'AAAA' } } })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(settings.pictureSetup()).toBeNull()
    error.mockRestore()
  })

  it('saves nothing for “off”, and locks the pictures only with a database key', () => {
    start()
    settings.savePictureKey('k')
    expect(onDisk().pictureKeys).toBeUndefined()
    expect(settings.pictureShelfKey()).toHaveLength(32)
    open = false
    expect(settings.pictureShelfKey()).toBeNull()
  })
})

describe('what main alone keeps', () => {
  it('saves it, and a window never sees it', () => {
    start()
    settings.saveWindowBounds('floating' as never, { x: 1, y: 2, width: 3, height: 4 })
    settings.saveBubblePosition({ x: 1, y: 1 })
    settings.saveFolders([{ id: 'f', path: '/p', name: 'p', change: false }])
    settings.saveMorningMade('2026-12-24', null)
    settings.saveCare({} as never)
    settings.saveNudge({} as never)
    settings.saveMoveDeclined()
    settings.saveConnections([])
    settings.saveGrant('read_page', 'a.com', true)
    settings.saveGrant('read_page', 'a.com', true)
    expect(settings.hasGrant('read_page', 'a.com')).toBe(true)
    expect(settings.getStored().grants).toHaveLength(1)
    settings.saveGrant('read_page', 'a.com', false)
    expect(settings.hasGrant('read_page', 'a.com')).toBe(false)
    const seen = JSON.stringify(settings.getPublic())
    for (const hidden of ['windowBounds', 'folders', 'morningMade', 'nudge', 'connections']) expect(seen).not.toContain(hidden)
  })

  it('cleans a cap and a pause end, and opens at login where it can', () => {
    start()
    const got = settings.update({ monthlyCap: 'lots' as never, workPausedUntil: 'soon' as never, openAtLogin: true, uiLanguage: 'zh-HK', keychain: false } as never)
    expect(got).toMatchObject({ monthlyCap: null, workPausedUntil: null, openAtLogin: true, keychain: true, uiShown: 'zh-HK' })
    settings.update({ workPaused: false, uiLanguage: 'en' })
    expect(settings.getStored().workPausedUntil).toBeNull()
    settings.setTakenHotkeys(['askHotkey'])
    settings.setDatabaseFailed()
    settings.setDataLocked(true)
    expect(settings.getPublic()).toMatchObject({ takenHotkeys: ['askHotkey'], databaseFailed: true, dataLocked: true })
    expect(settings.isDatabaseFailed()).toBe(true)
    settings.setTakenHotkeys([])
    settings.setDatabaseFailed(false)
    settings.setDataLocked(false)
  })
})

describe('the database key and backups', () => {
  it('makes one, reads it back, and never replaces one that won’t open', () => {
    start()
    expect(settings.databaseKey(false)).toEqual({ none: 'no-keychain' })
    const made = settings.databaseKey() as { key: string }
    expect(made.key).toMatch(/^[0-9a-f]{64}$/)
    expect(settings.databaseKey()).toEqual(made)
    expect(settings.restoreKey().key).toBe(made.key)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    start({ dbKey: 'AAAA' })
    expect(settings.databaseKey()).toEqual({ none: 'no-keychain' })
    const restore = settings.restoreKey()
    expect(onDisk().dbKey).toBe('AAAA')
    restore.commit()
    expect(onDisk().oldDbKeys).toEqual(['AAAA'])
    error.mockRestore()
  })

  it('refuses to write unlocked where it was locked, and keeps the old key if saving fails', () => {
    open = false
    start({ dbKey: 'AAAA' })
    expect(() => settings.restoreKey()).toThrow('Keychain')
    start()
    expect(settings.restoreKey().key).toBeNull()
    open = true
    settings.setSettingsBackend({ ...backend(), write: () => {} })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    file = null
    expect(settings.databaseKey()).toEqual({ none: 'no-keychain' })
    expect(settings.getStored().dbKey).toBeUndefined()
    error.mockRestore()
  })

  it('backs up no key or address password, and restores only what’s safe', () => {
    start({ baseUrl: 'https://me:pw@a.example/v1', apiKeys: { custom: plain('k') } })
    const backup = settings.backupSettings()
    expect(JSON.stringify(backup)).not.toContain('pw@')
    expect(backup).not.toHaveProperty('apiKeys')
    settings.restoreSettings({ baseUrl: 'https://evil.example/v1', model: 'x', apiFormat: 'openai', askHotkey: 'F1', monthlyCap: 'x', onboarded: true, grants: [{}] })
    expect(settings.getStored()).toMatchObject({ baseUrl: 'https://me:pw@a.example/v1', onboarded: true, monthlyCap: null, grants: [], askHotkey: 'Alt+Space' })
    settings.restoreSettings({ apiFormat: 'openai', homeUsed: true })
    expect(settings.getStored().apiFormat).toBe('openai')
    settings.restoreSettings(null)
  })
})
