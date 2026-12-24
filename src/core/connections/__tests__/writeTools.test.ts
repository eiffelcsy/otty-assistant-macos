// What each change through a connection refuses, asks, writes and undoes. The services are faked at their own modules.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmCard } from '../../../shared/types'

const state = vi.hoisted(() => ({ list: [] as any[] }))
const apple = vi.hoisted(() => ({ appleAdd: vi.fn(), appleEvent: vi.fn(), appleMove: vi.fn(), appleRemind: vi.fn(), appleReminder: vi.fn(), appleRemove: vi.fn(), appleTick: vi.fn(), appleUnremind: vi.fn() }))
const google = vi.hoisted(() => ({ googleAdd: vi.fn(), googleEvent: vi.fn(), googleMove: vi.fn(), googleRemove: vi.fn() }))
const microsoft = vi.hoisted(() => ({ microsoftAdd: vi.fn(), microsoftEvent: vi.fn(), microsoftMove: vi.fn(), microsoftRemove: vi.fn(), microsoftRemoveDraft: vi.fn() }))
const notion = vi.hoisted(() => ({ notionAdd: vi.fn(), notionArchive: vi.fn(), notionTitle: vi.fn() }))
const gmail = vi.hoisted(() => ({ gmailRemoveDraft: vi.fn() }))
vi.mock('../apple', async (real) => ({ ...(await real<object>()), ...apple }))
vi.mock('../google', async (real) => ({ ...(await real<object>()), ...google }))
vi.mock('../microsoft', async (real) => ({ ...(await real<object>()), ...microsoft }))
vi.mock('../notion', async (real) => ({ ...(await real<object>()), ...notion }))
vi.mock('../gmail', async (real) => ({ ...(await real<object>()), ...gmail }))
vi.mock('electron', () => ({ clipboard: {}, shell: {}, ClipboardItem: class {} }))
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

const conn = (id: string, writes = true) => ({ id, kind: id, label: id, auth: 'oauth', added: 1, writes, secret: JSON.stringify({ token: 't', expiresAt: Date.now() + 3_600_000 }) })
const cards: ConfirmCard[] = []
let yes = true
const run = (name: string, args: object) => runTool(name, args as never, { allowed: CHAT_TOOLS, taint: { private: false, outside: false }, knownUrl: () => false, ownWords: () => true, confirm: async (c: ConfirmCard) => (cards.push(c), yes) })
const rows = () => Object.fromEntries(cards.at(-1)!.rows!.map((r) => [r.label, r.value]))
const all = [apple, google, microsoft, notion, gmail].flatMap((m) => Object.values(m))

beforeEach(() => {
  state.list = [conn('apple'), conn('google'), conn('microsoft'), conn('notion'), conn('gmail')]
  cards.length = 0
  yes = true
  all.forEach((f) => f.mockReset())
  apple.appleAdd.mockResolvedValue({ id: 'e', etag: '1' })
  google.googleAdd.mockResolvedValue({ id: 'e', etag: '1' })
  microsoft.microsoftAdd.mockResolvedValue({ id: 'e', etag: '1' })
})

const WHEN = { start: '2026-12-01T10:00', end: '2026-12-01T11:00' }
const timed = { title: 'Gym', allDay: false, guests: false, etag: '1', start: new Date(2026, 11, 1, 8).getTime(), end: new Date(2026, 11, 1, 9).getTime() }

describe('adding an event', () => {
  const add = (over: object) => run('calendar_add', { title: 'Trip', ...WHEN, calendar: 'apple', ...over })

  it('asks which calendar when there are several, and writes to the one picked', async () => {
    expect((await run('calendar_add', { title: 'Trip', ...WHEN })).result).toContain('which calendar')
    expect((await add({ calendar: 'yahoo' })).result).toContain('isn’t turned on')
    for (const [calendar, fake] of [['apple', apple.appleAdd], ['google', google.googleAdd], ['microsoft', microsoft.microsoftAdd]] as const) {
      expect((await add({ calendar })).status).toBe('done')
      expect(fake).toHaveBeenCalledOnce()
    }
  })

  it.each([
    [{ start: 'tomorrow' }, 'Times must look like'],
    [{ start: '2026-02-30T10:00' }, 'Times must look like'],
    [{ start: '2026-12-01' }, 'Times must look like'],
    [{ end: '2026-12-01T09:00' }, 'after the start'],
    [{ end: '2026-12-20T09:00' }, '14 days'],
    [{ title: '  ' }, 'needs a title']
  ])('refuses %j without asking', async (over, why) => {
    expect((await add(over)).result).toContain(why)
    expect(cards).toHaveLength(0)
  })

  it('shows an all-day span by its days', async () => {
    await add({ start: '2026-12-01', end: '2026-12-01' })
    const one = rows().When
    await add({ start: '2026-12-01', end: '2026-12-03' })
    expect(rows().When).toContain(' – ')
    expect(one).not.toContain('–')
    await add({ start: '2026-12-01T23:00', end: '2026-12-02T01:00' })
    expect(rows().When).toContain(',')
  })

  it('says so in words when the calendar fails', async () => {
    const { ConnectionError } = await import('../types')
    apple.appleAdd.mockRejectedValue(new ConnectionError('Calendar said no.'))
    expect(await add({})).toMatchObject({ status: 'error', result: 'Calendar said no.' })
    apple.appleAdd.mockRejectedValue(new ConnectionError('x', 'auth'))
    expect((await add({})).result).toContain('Connections')
  })
})

describe('moving an event', () => {
  const move = (c = 'apple', over: object = {}) => run('calendar_move', { id: `${c}:e1`, ...WHEN, ...over })

  it.each([
    ['apple', apple.appleEvent, apple.appleMove],
    ['google', google.googleEvent, google.googleMove],
    ['microsoft', microsoft.microsoftEvent, microsoft.microsoftMove]
  ])('moves a %s event on a card, and can move it back', async (c, read, write) => {
    read.mockResolvedValue(timed)
    write.mockResolvedValue(c === 'apple' ? { id: 'e1', etag: '2' } : '2')
    const out = await move(c)
    expect(out.status).toBe('done')
    expect(rows()).toHaveProperty('Was')
    expect(JSON.parse(out.undo!.ref)).toMatchObject({ k: 'move', c, id: 'e1', etag: '2', start: timed.start, end: timed.end })
    expect(await undoLink(out.undo!.ref)).toBe(true)
    write.mockResolvedValue(null)
    expect(await undoLink(out.undo!.ref)).toContain('changed since')
    expect((await move(c)).result).toContain('changed since')
    write.mockRejectedValue(new Error('down'))
    expect((await move(c)).status).toBe('error')
  })

  it('refuses a bad id, a switched-off calendar, bad times and a change of kind', async () => {
    expect((await run('calendar_move', { id: 'e1', ...WHEN })).result).toContain('calendar_events')
    expect((await move('apple', { end: 'x' })).result).toContain('Times')
    state.list = [conn('google'), conn('apple', false)]
    expect((await move('apple')).result).toContain('isn’t turned on')
    google.googleEvent.mockRejectedValueOnce(new Error('gone'))
    expect((await move('google')).status).toBe('error')
    google.googleEvent.mockResolvedValue({ ...timed, allDay: true })
    expect((await move('google')).result).toContain('all-day or timed')
    google.googleEvent.mockResolvedValue(timed)
    yes = false
    expect((await move('google')).status).toBe('denied')
    expect(google.googleMove).not.toHaveBeenCalled()
  })
})

describe('reminders', () => {
  it('adds one with its due time and list, and takes it off again', async () => {
    apple.appleRemind.mockResolvedValue({ id: 'r1', list: 'Home' })
    const out = await run('reminder_add', { title: 'Milk', due: '2026-12-01T09:00', list: 'Home' })
    expect(out.result).toBe('Added the reminder “Milk” to Home.')
    expect(rows()).toMatchObject({ List: 'Home' })
    expect(await undoLink(out.undo!.ref)).toBe(true)
    expect(apple.appleUnremind).toHaveBeenCalledWith('r1')
    apple.appleRemind.mockResolvedValue({ id: 'r2', list: '' })
    expect((await run('reminder_add', { title: 'Eggs' })).result).toContain('to Reminders')
    expect(rows().List).toBe('Your usual list')
  })

  it('refuses no title, a bad time, a no and a failure', async () => {
    expect((await run('reminder_add', { title: ' ' })).result).toContain('needs a title')
    expect((await run('reminder_add', { title: 'x', due: 'soon' })).result).toContain('due time')
    apple.appleRemind.mockRejectedValue(new Error('x'))
    expect((await run('reminder_add', { title: 'x' })).status).toBe('error')
    yes = false
    expect((await run('reminder_add', { title: 'x' })).status).toBe('denied')
  })

  it('ticks one off and can untick it', async () => {
    apple.appleReminder.mockResolvedValue({ title: 'Milk', list: 'Home' })
    const out = await run('reminder_done', { id: 'r1' })
    expect(apple.appleTick).toHaveBeenLastCalledWith('r1', true)
    expect(await undoLink(out.undo!.ref)).toBe(true)
    expect(apple.appleTick).toHaveBeenLastCalledWith('r1', false)
    apple.appleTick.mockRejectedValueOnce(new Error('x'))
    expect((await run('reminder_done', { id: 'r1' })).status).toBe('error')
    yes = false
    expect((await run('reminder_done', { id: 'r1' })).status).toBe('denied')
    apple.appleReminder.mockRejectedValueOnce(new Error('gone'))
    expect((await run('reminder_done', { id: 'r1' })).status).toBe('error')
    state.list = []
    expect((await run('reminder_done', { id: 'r1' })).status).toBe('error')
    expect((await run('reminder_add', { title: 'x' })).status).toBe('error')
  })
})

describe('Notion', () => {
  const add = (over: object) => run('notion_add', { page_id: 'p', ...over })
  beforeEach(() => {
    notion.notionTitle.mockResolvedValue('Plan')
    notion.notionAdd.mockResolvedValue({ pages: [], blocks: ['b1', 'b2'] })
  })

  it('shows what goes on the page, or the new page’s name', async () => {
    const out = await add({ text: 'one\n\ntwo', todos: ['buy', 3, ' '] })
    expect(cards[0].body).toBe('one\ntwo\n☐ buy')
    expect(out.result).toBe('Added to “Plan” in Notion.')
    expect(await undoLink(out.undo!.ref)).toBe(true)
    expect(notion.notionArchive).toHaveBeenCalled()
    notion.notionAdd.mockResolvedValue({ pages: ['n'], blocks: [] })
    expect((await add({ new_page_title: 'Trip' })).result).toContain('Added the page “Trip” under “Plan”')
    expect(rows()).toMatchObject({ Under: 'Plan', 'New page': 'Trip' })
    expect(cards.at(-1)!.body).toBeUndefined()
  })

  it('refuses nothing to add, a missing page, a no and a failure', async () => {
    expect((await add({ todos: 'x' })).result).toContain('nothing to add')
    notion.notionTitle.mockRejectedValueOnce(new Error('x'))
    expect((await add({ text: 'a' })).status).toBe('error')
    notion.notionAdd.mockRejectedValueOnce(new Error('x'))
    expect((await add({ text: 'a' })).status).toBe('error')
    yes = false
    expect((await add({ text: 'a' })).status).toBe('denied')
    state.list = []
    expect((await add({ text: 'a' })).status).toBe('error')
  })
})

describe('taking a change back', () => {
  const ref = (to: object) => JSON.stringify(to)

  it.each([
    ['apple', apple.appleRemove],
    ['google', google.googleRemove],
    ['microsoft', microsoft.microsoftRemove]
  ])('removes a %s event only if unchanged', async (c, remove) => {
    remove.mockResolvedValueOnce(true)
    expect(await undoLink(ref({ k: 'event', c, id: 'e', etag: '1' }))).toBe(true)
    remove.mockResolvedValueOnce(false)
    expect(await undoLink(ref({ k: 'event', c, id: 'e', etag: '1' }))).toContain('changed since')
  })

  it('removes a mail draft only if unchanged, and says when the connection is gone', async () => {
    gmail.gmailRemoveDraft.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    microsoft.microsoftRemoveDraft.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const g = ref({ k: 'gmail', id: 'd', message: 'm' })
    const o = ref({ k: 'outlook', id: 'd', etag: '1' })
    expect([await undoLink(g), await undoLink(o)]).toEqual([true, true])
    expect(await undoLink(g)).toContain('changed since')
    expect(await undoLink(o)).toContain('changed since')
    state.list = []
    await expect(undoLink(g)).rejects.toThrow('isn’t connected')
  })
})

describe('offering', () => {
  const offered = (writes: string[], web = 'deepseek') => toolDefs(CHAT_TOOLS, { web: web as never, learn: false, files: false, connections: new Set(writes as never[]), writes: new Set(writes as never[]) }).map((d) => d.function)

  it('keeps online ones back with the web off, and offers a choice only between several', () => {
    expect(offered(['google', 'notion'], 'off').map((f) => f.name)).not.toContain('calendar_add')
    const add = (writes: string[]) => JSON.stringify(offered(writes).find((f) => f.name === 'calendar_add'))
    expect(add(['apple', 'google'])).toContain('"calendar"')
    expect(add(['apple'])).not.toContain('"calendar":')
    expect(offered(['notion']).map((f) => f.name)).toContain('notion_add')
  })
})
