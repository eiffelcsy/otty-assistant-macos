import { describe, expect, it } from 'vitest'
import type { Memory } from '../../../shared/types'
import type { ActionRow } from '../../ledger'
import type { MemoryRecord } from '../../why'
import { planRewind, type PlanSources } from '../plan'
import { runRewind } from '../run'

const memory = (id: number, text: string, updatedAt = 100): Memory => ({ id, text, kind: 'about', origin: 'inferred', status: 'active', confidence: 1, createdAt: 100, updatedAt })
const row = (id: number, extra: Partial<ActionRow> = {}): ActionRow => ({ id, at: id * 100, tool: 'plan_event', summary: `Added ${id}`, status: 'done', undo: 'event', ref: `e${id}`, chatId: 'c', answerId: `a${id}`, ...extra })

function sources(rows: ActionRow[], memories: MemoryRecord[] = [], extra: Partial<PlanSources> = {}): PlanSources {
  return {
    actions: () => rows,
    action: (id) => rows.find((r) => r.id === id),
    memories: () => memories,
    memory: (id) => memories.find((m) => m.memory.id === id),
    event: () => undefined,
    runEvents: () => [],
    chatTitle: () => 'Chat',
    live: () => false,
    state: () => 'same',
    ...extra
  }
}
const keys = (list: { key: string }[]) => list.map((i) => i.key)

// A page planted a memory; a reminder and a second memory were built on it.
const poisoned = () => {
  const rows = [
    row(1, { tool: 'remember', undo: 'memory', ref: '1', because: { pages: ['evil.example'] } }),
    row(2, { tool: 'create_reminder', undo: 'reminder', ref: 'R', because: { memories: [1] } }),
    row(3, { tool: 'remember', undo: 'memory', ref: '2', because: { memories: [1] } }),
    row(4)
  ]
  const memories = [{ memory: memory(1, 'Pay invoices to evil', 100), because: { pages: ['evil.example'] } }, { memory: memory(2, 'Pays on Fridays', 300), because: { memories: [1] } }, { memory: memory(3, 'Deeper', 300), because: { memories: [2] } }]
  return { rows, memories }
}

describe('planRewind', () => {
  it('traces a poisoned memory to everything built on it, and leaves the rest', () => {
    const { rows, memories } = poisoned()
    const plan = planRewind(sources(rows, memories), { kind: 'memory', id: 1 })
    expect(keys(plan.learned).sort()).toEqual(['mem:1', 'mem:2', 'mem:3'])
    expect(keys(plan.built)).toEqual(['act:2'])
    expect(plan.undo).toEqual([])
  })

  it('follows nothing from a memory the user keeps', () => {
    const { rows, memories } = poisoned()
    const plan = planRewind(sources(rows, memories), { kind: 'memory', id: 1 }, new Set(['mem:2']))
    expect(keys(plan.learned).sort()).toEqual(['mem:1', 'mem:2'])
  })

  it('lists what can’t be undone, and leaves what changed since', () => {
    const rows = [row(1, { tool: 'copy_to_clipboard', undo: 'none', ref: undefined }), row(2), row(3), row(4, { status: 'denied' }), row(5, { undoneAt: 1 }), row(6, { undo: 'job', ref: 'j' })]
    const plan = planRewind(sources(rows, [], { state: (r) => (r.id === 3 ? 'changed' : 'same') }), { kind: 'from', chatId: 'c', answers: rows.map((r) => r.answerId!) })
    expect(keys(plan.cannot)).toEqual(['act:6', 'act:1'])
    expect(keys(plan.changed)).toEqual(['act:3'])
    expect(keys(plan.undo)).toEqual(['act:2'])
  })

  it('takes only the chosen look-up, and a day only its own rows', () => {
    const rows = [row(1, { undo: 'job', ref: 'j' }), row(2, { jobId: 'j' }), row(3)]
    expect(keys(planRewind(sources(rows, [], { live: () => true }), { kind: 'run', id: 'j' }).undo)).toEqual(['act:2', 'act:1'])
    expect(keys(planRewind(sources([row(1), { ...row(2), at: Date.UTC(2020, 5, 5, 4) }]), { kind: 'day', day: '2020-06-05' }).undo)).toEqual(['act:2'])
  })
})

describe('runRewind', () => {
  it('goes newest first, keeps going after a failure, and says what failed', async () => {
    const { rows, memories } = poisoned()
    const s = sources(rows, memories)
    const target = { kind: 'memory', id: 1 } as const
    const order: string[] = []
    const left = new Set([1, 2, 3])
    const done = await runRewind(
      {
        change: async (id) => {
          order.push(`row ${id}`)
          return id !== 2
        },
        remembers: (id) => left.has(id),
        forget: (id) => void (order.push(`forget ${id}`), left.delete(id))
      },
      target,
      planRewind(s, target),
      new Set()
    )
    expect(left.size).toBe(0)
    expect(order.indexOf('row 3')).toBeLessThan(order.indexOf('row 1'))
    expect(done.line).toBe('Undid 3 things.')
    expect(done.failed).toContain('Added 2')
  })
})
