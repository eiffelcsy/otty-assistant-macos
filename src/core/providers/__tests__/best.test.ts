import { afterEach, describe, expect, it, vi } from 'vitest'
import { getApiKey, setSettingsBackend, update } from '../../settings'
import { setLocalOnly } from '../../net'
import { activeProfile, activeProvider } from '..'

// D-25: which service a request goes to, whose key it carries, and what happens when the Best model can't answer.

const CLAUDE = { baseUrl: 'https://api.anthropic.com', apiFormat: 'auto', model: 'claude-opus-5-5' }
const openAiStyle = (baseUrl: string) => ({ baseUrl, apiFormat: 'auto', model: 'big' })

function setUp(settings: object, status: (url: URL) => number = () => 200) {
  let file = JSON.stringify({ baseUrl: 'https://api.deepseek.com', model: 'small', apiKeys: { deepseek: { enc: 'deep' } }, ...settings })
  setSettingsBackend({
    read: () => file,
    write: (text) => void (file = text),
    setAside: () => {},
    keychain: { available: () => true, lock: (s) => s, unlock: (s) => s },
    systemLanguages: () => ['en'],
    packaged: () => true,
    loginItem: null
  })
  setLocalOnly(() => activeProfile().web === 'off')
  const sent: { host: string; auth: string | null; model: string }[] = []
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const to = new URL(url)
    sent.push({ host: to.host, auth: new Headers(init.headers).get('authorization'), model: JSON.parse(init.body as string).model })
    const code = status(to)
    const ok = JSON.stringify({ choices: [{ message: { content: `from ${to.host}` } }] })
    return Promise.resolve(new Response(code === 200 ? ok : 'no', { status: code }))
  })
  return sent
}

const ask = (hard: boolean) => activeProvider({ kind: 'check' }, { hard }).complete({ messages: [{ role: 'user', content: 'hi' }] })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the Best model', () => {
  it('takes only hard work, with its own service’s key', async () => {
    const sent = setUp({ bestModel: openAiStyle('https://api.openai.com/v1'), apiKeys: { deepseek: { enc: 'deep' }, openai: { enc: 'open' } } })
    await ask(false)
    await ask(true)
    expect(sent).toEqual([
      { host: 'api.deepseek.com', auth: 'Bearer deep', model: 'small' },
      { host: 'api.openai.com', auth: 'Bearer open', model: 'big' }
    ])
  })

  it.each([
    ['there is no key for it', CLAUDE, () => 200],
    ['it is out of credit', openAiStyle('https://best.example/v1'), (u: URL) => (u.host === 'best.example' ? 402 : 200)],
    ['it has no such model', openAiStyle('https://best.example/v1'), (u: URL) => (u.host === 'best.example' ? 404 : 200)]
  ])('leaves it to the usual model when %s', async (_why, bestModel, status) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const sent = setUp({ bestModel }, status)
    expect((await ask(true)).text).toBe('from api.deepseek.com')
    expect(sent.at(-1)?.host).toBe('api.deepseek.com')
  })

  it('never goes online while the usual model is on this Mac', async () => {
    const sent = setUp({ baseUrl: 'http://localhost:11434/v1', bestModel: openAiStyle('https://best.example/v1') })
    await ask(true)
    expect(sent.map((s) => s.host)).toEqual(['localhost:11434'])
  })

  it('never lends one custom address’s key to another, or overwrites it', async () => {
    const mine = { baseUrl: 'https://mine.example/v1', apiKeys: { custom: { enc: Buffer.from('mine').toString() } } }
    const sent = setUp({ ...mine, bestModel: openAiStyle('https://other.example/v1') })
    await ask(true)
    expect(sent).toEqual([{ host: 'other.example', auth: null, model: 'big' }])
    update({ bestModel: { baseUrl: 'https://other.example/v1', apiFormat: 'auto', model: 'big' }, bestApiKey: 'theirs' })
    expect(getApiKey()).toBe('mine')
  })
})
