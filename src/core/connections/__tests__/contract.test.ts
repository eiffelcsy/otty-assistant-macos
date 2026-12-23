// The contract every connection keeps (D-107): a sign-in that ran out, one refresh, a busy or broken service, offline,
// web off, and no token in what's said.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { send } from '../../net'
import { canvasDue } from '../canvas'
import { gmailSearch } from '../gmail'
import { googleEvents } from '../google'
import type { Auth } from '../http'
import { microsoftEvents } from '../microsoft'
import { notionSearch } from '../notion'
import { slackSearch } from '../slack'

vi.mock('../../net', () => ({ send: vi.fn() }))
const sendMock = vi.mocked(send)
const TOKEN = 'tok-secret-123'
const answer = (status: number, body = '{}', headers: Record<string, string> = {}) => () => Promise.resolve(new Response(body, { status, headers }))

const SERVICES: [string, (auth: Auth) => Promise<unknown>, boolean][] = [
  ['Google Calendar', (a) => googleEvents(a, 0, 1), true],
  ['Gmail', (a) => gmailSearch(a, { query: 'x' }), true],
  ['Microsoft', (a) => microsoftEvents(a, 0, 1), true],
  ['Slack', (a) => slackSearch(a, 'x'), true],
  ['Notion', (a) => notionSearch(a as string, 'x'), false],
  ['Canvas', (a) => canvasDue('https://c.example', a as string, 0, 1), false]
]

const failure = async (p: Promise<unknown>): Promise<Error & { kind: string }> => p.then(() => Promise.reject(new Error('did not fail')), (e) => e)
const clean = (e: Error) => expect(e.message).not.toContain(TOKEN)

beforeEach(() => {
  sendMock.mockReset()
})

describe.each(SERVICES)('%s', (_name, read, refreshes) => {
  const auth = (): Auth => (refreshes ? async () => TOKEN : TOKEN)

  it('says to sign in again after a 401, having refreshed once where it can', async () => {
    sendMock.mockImplementation(answer(401))
    const e = await failure(read(auth()))
    expect(e.kind).toBe('auth')
    expect(sendMock).toHaveBeenCalledTimes(refreshes ? 2 : 1)
    clean(e)
  })

  it('waits a short Retry-After once, and says so when it’s long', async () => {
    sendMock.mockImplementation(answer(429, '{}', { 'retry-after': '60' }))
    const e = await failure(read(auth()))
    expect(e.message).toContain('busy')
    expect(sendMock).toHaveBeenCalledTimes(1)
    sendMock.mockReset().mockImplementation(answer(429, '{}', { 'retry-after': '0' }))
    await failure(read(auth()))
    expect(sendMock).toHaveBeenCalledTimes(2)
  })

  it('offline, and refused by “web off”, are “can’t reach”', async () => {
    sendMock.mockImplementation(async () => {
      throw new Error(`web is off ${TOKEN}`)
    })
    const e = await failure(read(auth()))
    expect(e.kind).toBe('network')
    clean(e)
  })

  it('a broken answer is said plainly', async () => {
    sendMock.mockImplementation(answer(200, '<html>oops'))
    const e = await failure(read(auth()))
    expect(e.kind).toBe('bad')
    clean(e)
  })
})
