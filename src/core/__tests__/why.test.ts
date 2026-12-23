import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Memory } from '../../shared/types'
import { MemoryLedger, SqliteLedger, type ActionRow, type Agreed } from '../ledger'
import { MemoryStore } from '../memory'
import type { RunEvent } from '../runs/log'
import { openDatabase } from '../store/db'
import { MAX_STEPS, why, type MemoryRecord, type WhySources } from '../why'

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
