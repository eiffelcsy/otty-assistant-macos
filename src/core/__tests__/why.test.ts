import { pageCard } from '../cards'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Memory } from '../../shared/types'
import { MemoryLedger, SqliteLedger, type ActionRow, type Agreed } from '../ledger'
import { MemoryStore } from '../memory'
import type { RunEvent } from '../runs/log'
import { openDatabase } from '../store/db'
import { MAX_STEPS, whenShort, why, type MemoryRecord, type WhySources } from '../why'

const memory = (id: number, text: string, extra: Partial<Memory> = {}): Memory => ({ id, text, kind: 'about', origin: 'told', status: 'active', confidence: 1, createdAt: 10, updatedAt: 10, ...extra })
const row = (id: number, extra: Partial<ActionRow> = {}): ActionRow => ({ id, at: id * 100, tool: 'plan_event', summary: `Added ${id}`, status: 'done', undo: 'event', ref: `e${id}`, ...extra })

function sources(o: { rows?: ActionRow[]; memories?: MemoryRecord[]; events?: RunEvent[]; chats?: [string, string][] }): WhySources {
  const chats = new Map(o.chats ?? [])
  return {
    action: (id) => o.rows?.find((r) => r.id === id),
    memory: (id) => o.memories?.find((m) => m.memory.id === id),
    event: (id) => o.events?.find((e) => e.id === id),
    runEvents: (id) => o.events?.filter((e) => e.runId === id) ?? [],
    chatTitle: (id) => chats.get(id)
  }
}

const asked: RunEvent = { id: 1, at: 50, kind: 'asked', runKind: 'chat', runId: 'a1', chatId: 'c', detail: '' }
const agreed: Agreed = { how: 'card', at: 90, words: 'You pressed Add it' }

describe('why', () => {
  it('walks a change back to what the user asked, with what it read and when they said yes', () => {
    const s = sources({ rows: [row(1, { cause: 1, agreed, chatId: 'c', answerId: 'a1', because: { looked: ['calendar_events'], pages: ['bbc.co.uk'] } })], events: [asked], chats: [['c', 'Trip to Kyoto']] })
    const steps = why(s, 'action', '1')
    expect(steps.map((x) => x.line)).toEqual(['Added 1', 'You pressed Add it', 'Otty read bbc.co.uk', 'Otty looked at your calendar', 'You asked in “Trip to Kyoto”'])
    expect(steps.at(-1)!.open).toEqual({ chatId: 'c', messageId: 'a1' })
  })

  it('says it can’t tell once the chat is deleted', () => {
    const s = sources({ memories: [{ memory: memory(1, 'Likes tea', { origin: 'inferred' }) }] })
    expect(why(s, 'memory', '1').at(-1)!.line).toBe('Otty can’t tell any more: that chat was deleted.')
  })

  it('goes through a look-up and its timer to the chat that asked', () => {
    const events: RunEvent[] = [
      asked,
      { id: 2, at: 60, kind: 'asked', runKind: 'job', runId: 'j', cause: 1, chatId: 'c', detail: 'Ferries' },
      { id: 3, at: 70, kind: 'timer', runKind: 'job', runId: 'j', cause: 2, detail: 'Ferries' }
    ]
    expect(why(sources({ events, chats: [['c', 'Kyoto']] }), 'run', 'j').map((x) => x.line)).toEqual(['Its time came', 'Otty started looking into “Ferries”', 'You asked in “Kyoto”'])
  })

  it('never loops, never runs past twelve steps, and always ends at the user or says it can’t', async () => {
    const event = fc.record({ kind: fc.constantFrom<RunEvent['kind']>('asked', 'timer', 'wake', 'answered', 'finished'), runKind: fc.constantFrom<RunEvent['runKind']>('chat', 'job', 'morning'), cause: fc.option(fc.integer({ min: 0, max: 30 }), { nil: undefined }) })
    await fc.assert(
      fc.property(fc.array(event, { maxLength: 30 }), fc.array(fc.integer({ min: 0, max: 20 }), { maxLength: 20 }), (raw, ids) => {
        const events = raw.map((e, id): RunEvent => ({ ...e, id, at: id, runId: 'r', chatId: 'c', detail: 'x' }))
        const memories = ids.map((_, id) => ({ memory: memory(id, `m${id}`) }))
        const rows = [row(1, { cause: 0, agreed, because: { memories: ids, pages: ids.map(String), looked: ids.map((i) => `calendar_${i}`) } })]
        for (const chats of [[['c', 'T']], []] as [string, string][][]) {
          const steps = why(sources({ rows, events, memories, chats }), 'action', '1')
          expect(steps.length).toBeLessThanOrEqual(MAX_STEPS)
          expect(steps.at(-1)!.line).toMatch(/^(You |Otty can’t tell)/)
        }
      })
    )
  })
})

describe('what is written down', () => {
  it.each([
    ['memory', () => new MemoryLedger()],
    ['sqlite', () => new SqliteLedger(openDatabase(':memory:'))]
  ])('%s ledger keeps the cause, the yes and what it rested on', (_name, make) => {
    const ledger = make()
    const id = ledger.start({ at: 1, tool: 'plan_event', summary: 's', undo: 'event', cause: 4, because: { pages: ['a.com'] } })
    ledger.finish(id, { status: 'done', agreed })
    expect(ledger.get(id)).toMatchObject({ cause: 4, because: { pages: ['a.com'] }, agreed })
  })

  it('a memory keeps what it rests on, and that isn’t an edit', () => {
    const store = new MemoryStore(openDatabase(':memory:'))
    const { id } = store.add({ text: 'Likes trains', origin: 'told' }, 100)
    store.setBecause(id, { memories: [3] })
    expect(store.records()[0]).toMatchObject({ because: { memories: [3] }, memory: { updatedAt: 100 } })
  })
})

describe('why, for the trails that run short', () => {
  const line = (over: Partial<ActionRow>, s = sources({})) => why({ ...s, action: () => row(1, over) }, 'action', '1')[0].line

  it('words a look-up and a memory without repeating what the model was told', () => {
    const s = sources({ memories: [{ memory: memory(4, 'likes tea') }], events: [{ ...asked, id: 9, runId: 'j', detail: 'Fares' }] })
    expect(line({ tool: 'start_job', ref: 'j' }, s)).toBe('Started looking into “Fares”')
    expect(line({ tool: 'schedule_job', ref: 'gone', summary: 'Scheduled' }, s)).toBe('Scheduled')
    expect(line({ tool: 'remember', ref: '4' }, s)).toBe('Noted “likes tea”')
    expect(line({ tool: 'remember', ref: undefined }, s)).toBe('Noted something about you')
    expect(line({ tool: 'forget', ref: '4' }, s)).toBe('Forgot something it knew')
  })

  it.each([
    ['reminders_due', 'your reminders'], ['canvas_due', 'Canvas'], ['notion_page', 'Notion'], ['mail_read', 'your mail'], ['slack_search', 'Slack'],
    ['list_folder', 'a folder you picked'], ['read_file', 'a file in this chat'], ['recall_chats', 'earlier chats'], ['search_web', 'searched the web'], ['other', 'looked something up']
  ])('says where it looked for %s', (tool, words) => {
    const steps = why(sources({ rows: [row(1, { because: { looked: [tool, tool] } })] }), 'action', '1')
    expect(steps.filter((x) => x.line.includes(words))).toHaveLength(1)
  })

  it('says how a memory came to be, and what it came with', () => {
    const of = (m: Memory, because?: MemoryRecord['because'], s: Parameters<typeof sources>[0] = {}) => why(sources({ ...s, memories: [{ memory: m, because }] }), 'memory', String(m.id)).map((x) => x.line)
    expect(of(memory(1, 'a', { origin: 'settings' }))[1]).toContain('Notebook')
    expect(of(memory(1, 'a', { origin: 'observed' }))[1]).toContain('noticed it')
    expect(of(memory(1, 'a'), { actions: [1, 99], chatId: 'c' }, { rows: [row(1)], chats: [['c', 'Trip']] })).toEqual(['Noted “a”', 'Added 1', 'You asked in “Trip”'])
  })

  it('walks a run back to what started it, and is empty for an unknown id', () => {
    const of = (events: RunEvent[], id = 'r') => why(sources({ events }), 'run', id).map((x) => x.line)
    expect(of([{ ...asked, runId: 'r', runKind: 'recipe' }])).toContain('You started this in Plans')
    expect(of([{ ...asked, runId: 'r', runKind: 'morning' }])).toContain('You turned this on in Settings')
    expect(of([])).toEqual([])
    expect(why(sources({}), 'memory', '5')).toEqual([])
    expect(why(sources({}), 'action', '5')).toEqual([])
  })

  it('gives the day only when it wasn’t today', () => {
    const now = new Date(2026, 11, 24, 15).getTime()
    expect(whenShort(now - 60_000, now)).not.toContain('Dec')
    expect(whenShort(now - 86_400_000, now)).toContain('23 Dec')
  })
})

describe('a page card for something that isn’t an address', () => {
  it('shows it as it came, cut short', () => {
    const card = pageCard('open', `not a url ${'x'.repeat(200)}`)
    expect(card).toMatchObject({ kind: 'open', yes: 'Open it' })
    expect((card as { host: string }).host).toHaveLength(80)
  })
})
