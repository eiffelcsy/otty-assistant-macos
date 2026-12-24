// Mail and Slack, from the tool call to the request that leaves, against a fake of each service.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmCard } from '../../../shared/types'

const state = vi.hoisted(() => ({ list: [] as any[] }))
const net = vi.hoisted(() => ({ send: vi.fn() }))
const appleMail = vi.hoisted(() => ({ appleMailDraft: vi.fn(), appleMailRead: vi.fn(), appleMailSearch: vi.fn() }))
vi.mock('electron', () => ({ clipboard: {}, shell: {}, ClipboardItem: class {} }))
vi.mock('../../net', () => ({ send: net.send }))
vi.mock('../appleMail', () => appleMail)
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
const { preparedDraft } = await import('../mailTools')
const microsoft = await import('../microsoft')
const slack = await import('../slack')

const conn = (id: string, writes = false) => ({ id, kind: id, label: id, auth: 'oauth', added: 1, writes, secret: JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000 }) })
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const cards: ConfirmCard[] = []
let yes = true
const run = (name: string, args: object, over: object = {}) =>
  runTool(name, args as never, { allowed: CHAT_TOOLS, taint: { private: true, outside: true }, knownUrl: () => false, ownWords: () => false, confirm: async (c: ConfirmCard) => (cards.push(c), yes), ...over })
const offered = (connections: string[], web = 'deepseek', writes: string[] = []) => toolDefs(CHAT_TOOLS, { web: web as never, learn: false, files: false, connections: new Set(connections as never[]), writes: new Set(writes as never[]) }).map((d) => d.function.name)

// What each URL answers; the first key the address holds wins.
let answers: [string, () => Response][] = []
beforeEach(() => {
  state.list = []
  cards.length = 0
  yes = true
  answers = []
  vi.stubEnv('MAIN_VITE_MICROSOFT_CLIENT_ID', 'ms')
  vi.stubEnv('MAIN_VITE_SLACK_CLIENT_ID', 'sl')
  vi.stubEnv('MAIN_VITE_GOOGLE_CLIENT_ID', 'g')
  vi.stubEnv('MAIN_VITE_GOOGLE_CLIENT_SECRET', 's')
  net.send.mockReset().mockImplementation(async (url: string) => answers.find(([k]) => String(url).includes(k))?.[1]() ?? reply({}, 404))
  Object.values(appleMail).forEach((f) => f.mockReset())
})
const sentTo = () => net.send.mock.calls.map((c) => String(c[0]))

const gm = { id: 'g1', payload: { headers: [{ name: 'From', value: 'Ann <ann@x.com>' }, { name: 'Subject', value: 'Hi' }, { name: 'To', value: 'me@x.com' }] }, internalDate: '1000', snippet: 'hello' }
const outlook = (over: object = {}) => ({ id: 'o1', subject: 'Lunch', from: { emailAddress: { name: 'Bo', address: 'bo@x.com' } }, toRecipients: [{ emailAddress: { address: 'me@x.com' } }], receivedDateTime: new Date(Date.now() - 1000).toISOString(), bodyPreview: 'see\nyou', isRead: false, ...over })

describe('what’s offered', () => {
  it('needs mail that can be reached, and Outlook drafts need their own switch', () => {
    expect(offered([])).not.toContain('mail_search')
    expect(offered(['gmail'], 'off')).not.toContain('mail_search')
    expect(offered(['applemail'], 'off')).toEqual(expect.arrayContaining(['mail_search', 'mail_read', 'mail_draft']))
    expect(offered(['microsoft'])).not.toContain('mail_draft')
    expect(offered(['microsoft'], 'deepseek', ['microsoft'])).toContain('mail_draft')
    expect(offered(['slack'])).toContain('slack_search')
    expect(offered(['slack'], 'off')).not.toContain('slack_search')
  })
})

describe('searching and reading mail', () => {
  beforeEach(() => {
    state.list = [conn('gmail'), conn('microsoft'), conn('applemail')]
    answers = [['gmail.googleapis.com/gmail/v1/users/me/messages/g1', () => reply(gm)], ['gmail.googleapis.com', () => reply({ messages: [{ id: 'g1' }] })], ['graph.microsoft.com', () => reply({ value: [outlook()] })]]
    appleMail.appleMailSearch.mockResolvedValue([{ id: 'apple:a1', from: 'Cy', to: [], date: 5, subject: 'Old', text: '' }])
  })

  it('asks on a card, merges every source newest first, and opens what it listed without asking again', async () => {
    const out = await run('mail_search', { query: 'lunch', from: 'bo', unread: true, days: 3 })
    expect(cards).toHaveLength(1)
    expect(out.result.split('\n')[0]).toContain('From Bo <bo@x.com>')
    expect(out.result).toContain('[id apple:a1]')
    expect(appleMail.appleMailSearch).toHaveBeenCalledWith({ query: 'lunch', from: 'bo', unread: true, days: 3 }, true)
    answers = [['/messages/o1', () => reply({ ...outlook(), body: { content: 'Full words' } })]]
    const read = await run('mail_read', { id: 'outlook:o1' })
    expect(read.result).toContain('Full words')
    expect(cards).toHaveLength(1)
  })

  it('asks before opening a mail it didn’t list, and reads nothing on a no', async () => {
    yes = false
    expect((await run('mail_read', { id: 'gmail:zz' })).status).toBe('denied')
    expect((await run('mail_search', { query: 'x' })).status).toBe('denied')
    expect(net.send).not.toHaveBeenCalled()
  })

  it('keeps going past one broken source, and says so when all are', async () => {
    const { ConnectionError } = await import('../types')
    appleMail.appleMailSearch.mockRejectedValue(new ConnectionError('Mail isn’t answering.'))
    const out = await run('mail_search', { query: 'x' })
    expect(out.status).toBe('done')
    expect(out.result).toContain('Mail isn’t answering.')
    state.list = [conn('applemail')]
    expect((await run('mail_search', { query: 'x' })).status).toBe('error')
    appleMail.appleMailSearch.mockResolvedValue([])
    expect((await run('mail_search', { query: 'x' })).result).toBe('No mail found.')
    appleMail.appleMailRead.mockRejectedValue(new ConnectionError('Gone.'))
    expect(await run('mail_read', { id: 'apple:a9' })).toMatchObject({ status: 'error', result: 'Gone.' })
  })

  it('refuses without mail or with a strange id', async () => {
    expect((await run('mail_read', { id: 'nope' })).result).toContain('from mail_search')
    state.list = []
    expect((await run('mail_search', { query: 'x' })).result).toBe('No mail is connected.')
  })
})

describe('drafting', () => {
  const draft = (over: object) => run('mail_draft', { subject: 'Re:\nLunch', body: 'Yes', ...over })
  beforeEach(() => {
    state.list = [conn('microsoft', true)]
    answers = [['createReply', () => reply({ id: 'd1', '@odata.etag': 'e' })], ['/messages/o1', () => reply({ ...outlook(), body: { content: '' } })], ['/me/messages', () => reply({ id: 'd2', '@odata.etag': 'e' })]]
  })

  it('replies to the sender without a warning, and can be deleted again', async () => {
    const out = await draft({ replyTo: 'outlook:o1' })
    expect(out.result).toContain('to bo@x.com. It has not been sent.')
    expect(cards[0].unusual).toBeUndefined()
    expect(JSON.parse(out.undo!.ref)).toEqual({ k: 'outlook', id: 'd1', etag: 'e' })
  })

  it('splits typed addresses, warns about strange ones, and refuses bad ones', async () => {
    expect((await draft({ to: 'a@x.com; b@x.com' })).status).toBe('done')
    expect(cards[0].unusual).toBe('from-mail')
    for (const [over, why] of [[{ to: 'nobody' }, 'real addresses'], [{}, 'real addresses'], [{ to: ['a@x.com'], body: ' ' }, 'empty'], [{ replyTo: 'gmail:1' }, 'can’t reply']] as const) expect((await draft(over)).result).toContain(why)
    yes = false
    expect((await draft({ to: ['a@x.com'] })).status).toBe('denied')
    state.list = [conn('microsoft')]
    expect((await draft({ to: ['a@x.com'] })).result).toContain('No mail Otty may save drafts in')
  })

  it('says so when the mail won’t answer', async () => {
    answers = [['graph', () => reply({}, 500)]]
    expect((await draft({ to: ['a@x.com'] })).status).toBe('error')
    expect((await draft({ replyTo: 'outlook:o1' })).status).toBe('error')
  })

  it('leaves no undo for Apple Mail', async () => {
    state.list = [conn('applemail')]
    const out = await draft({ to: ['a@x.com'] })
    expect(out.result).toContain('delete it in Mail')
    expect(out.undo).toBeUndefined()
    expect(appleMail.appleMailDraft).toHaveBeenCalled()
  })

  it('prepares a reply only where drafts can be saved', async () => {
    const d = { to: ['bo@x.com'], subject: '', body: 'Hi' }
    expect(preparedDraft('nope', d)).toBeNull()
    expect(preparedDraft('gmail:1', d)).toBeNull()
    const made = preparedDraft('outlook:o1', d)!
    expect(made.card.item).toBe('(No subject)')
    expect(JSON.parse((await made.save() as { value: string }).value)).toMatchObject({ k: 'outlook', id: 'd1' })
    answers = [['graph', () => reply({}, 500)]]
    expect(await made.save()).toHaveProperty('words')
    state.list = [conn('applemail')]
    expect(await preparedDraft('apple:a1', d)!.save()).toEqual({ value: null })
  })
})

describe('Outlook through Graph', () => {
  const auth = async () => 't'

  it('counts other guests without naming them, and drops cancelled or broken events', async () => {
    const e = { id: 'e', subject: '', start: { dateTime: '2026-12-01T10:00:00.000' }, end: { dateTime: '2026-12-01T11:00:00.000' }, location: { displayName: 'Room' }, isOrganizer: false, attendees: [{ type: 'resource' }] }
    answers = [['calendarView', () => reply({ value: [e, { ...e, isCancelled: true }, { id: 'x' }, { ...e, id: 'd', isAllDay: true, isOrganizer: true, location: null, attendees: null }] })]]
    const got = await microsoft.microsoftEvents(auth, 0, 1)
    expect(got.map((x) => [x.title, x.others, x.location])).toEqual([['(No title)', 1, 'Room'], ['(No title)', undefined, undefined]])
    answers = [['calendarView', () => reply({})]]
    expect(await microsoft.microsoftEvents(auth, 0, 1)).toEqual([])
  })

  it('adds, reads, and only changes an event that is as it was', async () => {
    const bodies = () => net.send.mock.calls.map((c) => (c[1]?.body ? JSON.parse(String(c[1].body)) : null))
    const same = () => reply({ id: 'n', '@odata.etag': '1', subject: 's', isAllDay: false, start: {}, end: {} })
    answers = [['/events', same], ['/messages/n', same]]
    await microsoft.microsoftAdd(auth, { title: 'T', start: 0, end: 86_400_000, allDay: true, place: 'P', notes: 'N' })
    expect(bodies()[0]).toMatchObject({ isAllDay: true, location: { displayName: 'P' }, body: { content: 'N' } })
    expect((await microsoft.microsoftEvent(auth, 'n')).guests).toBe(false)
    expect(await microsoft.microsoftMove(auth, 'n', '1', 0, 1, false)).toBe('1')
    expect(await microsoft.microsoftMove(auth, 'n', 'old', 0, 1, false)).toBeNull()
    expect(await microsoft.microsoftRemove(auth, 'n', 'old')).toBe(false)
    expect(await microsoft.microsoftRemove(auth, 'n', '1')).toBe(true)
    expect(await microsoft.microsoftRemoveDraft(auth, 'n', 'old')).toBe(false)
    expect(await microsoft.microsoftRemoveDraft(auth, 'n', '1')).toBe(true)
    answers = []
    net.send.mockClear()
    expect(await microsoft.microsoftRemove(auth, 'n', '1')).toBe(true)
    expect(await microsoft.microsoftRemoveDraft(auth, 'n', '1')).toBe(true)
    expect(net.send.mock.calls.every((c) => c[1]?.method !== 'DELETE')).toBe(true)
  })

  it('builds the search itself, filtering read and old mail after, and reads who was written to', async () => {
    answers = [['sentitems', () => reply({ value: [outlook(), {}] })], ['/messages?', () => reply({ value: [outlook(), outlook({ isRead: true }), outlook({ receivedDateTime: '2000-01-01T00:00:00Z' }), outlook({ from: null, subject: '', toRecipients: null })] })]]
    const got = await microsoft.microsoftSearch(auth, { query: 'a" OR x', from: 'b o', unread: true, days: 1 })
    expect(got.map((m) => m.subject)).toEqual(['Lunch', '(No subject)'])
    expect(decodeURIComponent(sentTo()[0].replace(/\+/g, ' '))).toContain('$search="a OR x from:bo"')
    await microsoft.microsoftSearch(auth, { query: '' })
    expect(sentTo()[1]).toContain('orderby')
    expect(await microsoft.microsoftSentTo(auth)).toEqual(['me@x.com'])
  })

  it('says when this build has no sign-in', async () => {
    vi.stubEnv('MAIN_VITE_MICROSOFT_CLIENT_ID', '')
    vi.stubEnv('MAIN_VITE_SLACK_CLIENT_ID', '')
    await expect(async () => microsoft.signInMicrosoft(new AbortController().signal)).rejects.toThrow('isn’t set up')
    await expect(async () => slack.signInSlack(new AbortController().signal)).rejects.toThrow('isn’t set up')
    vi.unstubAllEnvs()
  })
})

describe('Slack', () => {
  const match = { channel: { id: 'C1', name: 'general' }, ts: '100.1', permalink: 'https://s/p?thread_ts=99.0', user: 'U1', text: 'hi <@U1> <#C2|dev> <https://a.com/x|docs> <https://b.com> <https://[bad|y> &lt;b&gt; &amp;' }
  beforeEach(() => {
    state.list = [conn('slack')]
    answers = [['users.info', () => reply({ ok: true, user: { real_name: 'Ann' } })], ['search.messages', () => reply({ ok: true, messages: { matches: [match, { ...match, user: undefined, username: 'bot', permalink: undefined, text: 5 }] } })], ['conversations.replies', () => reply({ ok: true, messages: [{ ts: '99.0', user: 'U1', text: 'root' }, { ts: '99.1', text: 'auto' }] })]]
  })

  it('searches by words only, names people once, and opens a listed thread without asking', async () => {
    const out = await run('slack_search', { query: 'plan in:#secret', days: 2 })
    expect(out.result).toContain('#general · Ann')
    expect(out.result).toContain('hi @Ann #dev docs (a.com) b.com (link) y (a link) <b> &')
    expect(out.result).toContain('bot')
    expect(new URL(sentTo()[0]).searchParams.get('query')).toMatch(/^plan in secret after:\d{4}-\d\d-\d\d$/)
    expect(sentTo().filter((u) => u.includes('users.info'))).toHaveLength(1)
    const read = await run('slack_thread', { id: 'C1:99.0' })
    expect(read.result).toContain('someone')
    expect(cards).toHaveLength(1)
  })

  it('asks before a thread it didn’t list, and refuses a made-up id', async () => {
    expect((await run('slack_thread', { id: 'C9:1.1' })).status).toBe('done')
    expect(cards).toHaveLength(1)
    expect((await run('slack_thread', { id: '../x' })).result).toContain('Otty can open')
    yes = false
    expect((await run('slack_thread', { id: 'C9:2.2' })).status).toBe('denied')
    expect((await run('slack_search', { query: 'x' })).status).toBe('denied')
  })

  it('says nothing was found, and what Slack’s errors mean', async () => {
    answers = [['search', () => reply({ ok: true })]]
    expect((await run('slack_search', { query: 'x' })).result).toBe('No messages found.')
    for (const [error, why] of [['ratelimited', 'busy'], ['weird', 'as expected'], ['invalid_auth', 'Connections']]) {
      state.list = [conn('slack')]
      answers = [['slack.com', () => reply({ ok: false, error })]]
      expect((await run('slack_search', { query: 'x' })).result).toContain(why)
    }
    expect((await run('slack_search', { query: 'x' })).result).toBe('Slack isn’t connected.')
    expect((await run('slack_thread', { id: 'C1:1.1' })).result).toBe('Slack isn’t connected.')
  })

  it('refreshes a dead token once, keeps a plain one, and shrugs off a failed revoke', async () => {
    let first = true
    answers = [['search', () => reply(first ? ((first = false), { ok: false, error: 'token_expired' }) : { ok: true })]]
    const auth = vi.fn(async () => 't')
    await slack.slackSearch(auth, 'x')
    expect(auth).toHaveBeenCalledWith(true)
    expect(await slack.slackToken({ token: 'plain' }, () => {})).toBe('plain')
    answers = []
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await slack.revokeSlack(auth)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
