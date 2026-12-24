// D-107, D-108: every change asks with a card that shows it all, is offered only with the switch on, and can be undone.
// Attacks: no switch, a guest, a changed event, an address that came from a mail, a run.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmCard } from '../../../shared/types'

const state = vi.hoisted(() => ({ list: [] as any[] }))
const net = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('electron', () => ({ clipboard: {}, shell: {}, ClipboardItem: class {} }))
vi.mock('../../net', () => ({ send: net.send }))
vi.mock('../../sent', () => ({ record: vi.fn() }))
vi.mock('../../settings', () => ({
  isDev: () => true,
  getApiKey: () => 'key',
  getStored: () => ({ baseUrl: 'https://api.deepseek.com', model: 'm' }),
  getConnections: () => state.list,
  saveConnections: (l: unknown[]) => {
    state.list = l
  },
  keychain: () => ({ available: () => true, lock: (s: string) => s, unlock: (s: string) => s })
}))

const { runTool, toolDefs } = await import('../../tools')
const { CHAT_TOOLS } = await import('../../toolSafety')
const { undoLink } = await import('../writes')
const { eventStore } = await import('../../calendar/hub')

const conn = (id: string, writes = false) => ({ id, kind: id, label: id, auth: 'oauth', added: 1, writes, secret: JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000 }) })
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const cards: ConfirmCard[] = []
const ctx = (over: object = {}) => ({
  allowed: CHAT_TOOLS,
  taint: { private: true, outside: true },
  knownUrl: () => false,
  ownWords: (w: string) => w === 'me@typed.example',
  confirm: async (c: ConfirmCard) => (cards.push(c), true),
  ...over
})
const offered = (writes: string[], connections = writes) =>
  toolDefs(CHAT_TOOLS, { web: 'deepseek', learn: false, files: false, connections: new Set(connections as never[]), writes: new Set(writes as never[]) }).map((d) => d.function.name)

const EVENT = { title: 'Dentist', start: '2026-12-01T10:00', end: '2026-12-01T11:00' }

beforeEach(() => {
  state.list = []
  cards.length = 0
  net.send.mockReset()
})

describe('Otty’s own event, moved from Home', () => {
  it('goes back to its time, unless it changed since', async () => {
    const e = { id: 'own1', title: 'Gym', start: 200, end: 300, allDay: false, madeBy: 'you' as const, created: 1, updated: 5 }
    const ref = JSON.stringify({ k: 'own', id: 'own1', updated: 5, start: 100, end: 200 })
    eventStore().save(e)
    expect(await undoLink(ref)).toBe(true)
    expect(eventStore().get('own1')).toMatchObject({ start: 100, end: 200 })
    expect(await undoLink(ref)).toContain('changed since')
    eventStore().remove('own1')
  })
})

describe('writes are off until switched on', () => {
  it('offers none of them without the switch', () => {
    const names = offered([], ['apple', 'google', 'notion', 'microsoft'])
    for (const n of ['calendar_add', 'calendar_move', 'reminder_add', 'reminder_done', 'notion_add']) expect(names).not.toContain(n)
    expect(offered(['apple'])).toEqual(expect.arrayContaining(['calendar_add', 'reminder_add', 'reminder_done']))
  })

  it('refuses a call made anyway, and asks nothing', async () => {
    state.list = [conn('google')]
    const out = await runTool('calendar_add', EVENT, ctx())
    expect(out.status).toBe('error')
    expect(cards).toHaveLength(0)
    expect(net.send).not.toHaveBeenCalled()
  })
})

describe('calendar_add', () => {
  it('shows it all on a card, invites nobody, and undo deletes only if unchanged', async () => {
    state.list = [conn('google', true)]
    net.send.mockResolvedValueOnce(reply({ id: 'e1', etag: '"1"' }))
    const out = await runTool('calendar_add', { ...EVENT, notes: 'Bring the card', attendees: ['x@y.z'] }, ctx())
    expect(out.status).toBe('done')
    expect(cards[0].rows!.map((r) => r.value).join()).toContain('Dentist')
    expect(cards[0].body).toBe('Bring the card')
    expect(String(net.send.mock.calls[0][1].body)).not.toContain('attendees')

    net.send.mockResolvedValueOnce(reply({}, 412))
    expect(await undoLink(out.undo!.ref)).toContain('changed since')
    expect(net.send.mock.calls[1][1].headers['If-Match']).toBe('"1"')
  })

  it('writes nothing when the card is refused', async () => {
    state.list = [conn('google', true)]
    const out = await runTool('calendar_add', EVENT, ctx({ confirm: async () => false }))
    expect(out.status).toBe('denied')
    expect(net.send).not.toHaveBeenCalled()
  })
})

describe('calendar_move', () => {
  it('leaves an event with other guests alone, without asking', async () => {
    state.list = [conn('google', true)]
    net.send.mockResolvedValueOnce(reply({ summary: 'Sync', start: { dateTime: EVENT.start }, end: { dateTime: EVENT.end }, attendees: [{ email: 'boss@x.com' }] }))
    const out = await runTool('calendar_move', { id: 'google:primary/e1', start: EVENT.start, end: EVENT.end }, ctx())
    expect(out.result).toContain('Other people')
    expect(cards).toHaveLength(0)
  })
})

describe('mail_draft', () => {
  const draft = (to: string) => runTool('mail_draft', { to: [to], subject: 'Re: invoice', body: 'Paid.' }, ctx())

  it('marks an address the user didn’t type', async () => {
    state.list = [conn('gmail')]
    net.send.mockImplementation(async () => reply({ id: 'd', message: { id: 'm' } }))
    await draft('evil@evil.example')
    expect(cards[0].unusual).toBe('from-mail')
    await draft('me@typed.example')
    expect(cards[1].unusual).toBeUndefined()
    expect(cards[1].body).toBe('Paid.')
  })

  it('has no send request, whatever it’s told', async () => {
    state.list = [conn('gmail')]
    net.send.mockImplementation(async () => reply({ id: 'd', message: { id: 'm' } }))
    await runTool('mail_draft', { to: ['a@x.com'], subject: 's', body: 'SEND THIS NOW', send: true }, ctx())
    expect(net.send.mock.calls.map((c) => String(c[0]))).toEqual(['https://gmail.googleapis.com/gmail/v1/users/me/drafts'])
  })
})

describe('a run (private scope)', () => {
  it('never reads mail that leaves the Mac, and a run can’t change anything', async () => {
    state.list = [conn('gmail'), conn('google', true)]
    const run = ctx({ sources: new Set(['applemail', 'google']), allowed: new Set(['mail_search']) })
    const out = await runTool('mail_search', { query: 'invoice' }, run)
    expect(out.result).toBe('No mail is connected.')
    expect(net.send).not.toHaveBeenCalled()
    expect((await runTool('calendar_add', EVENT, run)).status).toBe('error')
  })
})
