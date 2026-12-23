import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setSettingsBackend } from '../../settings'
import { activeProvider } from '..'
import type { ChatRequest } from '../types'

// D-25: with no Best model, an ordinary request is byte for byte what it was before there was one. The fixtures were
// written by the code from before the change.

const req: ChatRequest = {
  system: 'You are Otty.',
  messages: [
    { role: 'user', content: 'What is on this page?' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'calculate', arguments: '{"steps":["1+1"]}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: '2' },
    { role: 'user', content: 'Thanks. And now?' }
  ],
  tools: [{ type: 'function', function: { name: 'calculate', description: 'Sums', parameters: { type: 'object', properties: {} } } }],
  serverSearch: true
}

async function sent(baseUrl: string, model: string, extra: object = {}): Promise<string> {
  setSettingsBackend({
    read: () => JSON.stringify({ baseUrl, model, apiKeys: { deepseek: { enc: 'k' }, claude: { enc: 'k' } }, ...extra }),
    write: () => {},
    setAside: () => {},
    keychain: { available: () => true, lock: (s) => s, unlock: (s) => s },
    systemLanguages: () => ['en'],
    packaged: () => true,
    loginItem: null
  })
  let body = ''
  vi.stubGlobal('fetch', (_url: unknown, init: RequestInit) => {
    body = init.body as string
    return Promise.resolve(new Response('{}', { status: 400 }))
  })
  await (async () => {
    for await (const _event of activeProvider({ kind: 'question' }).stream(req, new AbortController().signal)) continue
  })().catch(() => {})
  return body
}

afterEach(() => vi.unstubAllGlobals())

describe.each([
  ['deepseek', 'https://api.deepseek.com', 'deepseek-flash'],
  ['claude', 'https://api.anthropic.com', 'claude-sonnet-5-5']
])('an ordinary request to %s', (name, baseUrl, model) => {
  it('is unchanged with no Best model', async () => {
    const file = join(__dirname, 'fixtures', `${name}-request.json`)
    const body = await sent(baseUrl, model, { bestModel: null })
    if (!existsSync(file)) writeFileSync(file, body)
    expect(body).toBe(readFileSync(file, 'utf8'))
  })
})
