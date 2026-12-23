import { t } from '../../shared/i18n'
import type { RewindItem, RewindSheetPlan } from '../../shared/types'
import { canUndo, type ActionRow } from '../ledger'
import { actionLabel, type MemoryRecord, type WhySources } from '../why'
import { dayKey } from '../logbook/words'

// Rewind (D-116): what undoing one change, a look-up, a day, a chat's tail or a memory would take with it, following
// `because` both ways until nothing more turns up. Pure over its sources; `run.ts` does it.

export type RewindTarget =
  | { kind: 'action'; id: number }
  | { kind: 'run'; id: string }
  | { kind: 'day'; day: string }
  | { kind: 'from'; chatId: string; answers: string[] }
  | { kind: 'memory'; id: number }

export interface PlanSources extends WhySources {
  actions(): ActionRow[]
  memories(): MemoryRecord[]
  /** A look-up that can still be stopped. */
  live(jobId: string): boolean
  /** Whether what a row made is as Otty left it. */
  state(row: ActionRow): 'same' | 'changed' | 'gone'
}

const counts = (r: ActionRow) => r.status === 'done' && !r.undoneAt && r.tool !== 'rewind'
/** The row that made or changed a memory, which is what Otty learned rather than something it did. */
const learnt = (r: ActionRow): number | null => (r.tool === 'remember' && r.ref ? Number(r.ref) : null)

function seeds(s: PlanSources, target: RewindTarget, rows: ActionRow[]): ActionRow[] {
  switch (target.kind) {
    case 'action':
      return rows.filter((r) => r.id === target.id)
    case 'day':
      return rows.filter((r) => dayKey(r.at) === target.day)
    case 'from':
      return rows.filter((r) => r.chatId === target.chatId && r.answerId !== undefined && target.answers.includes(r.answerId))
    case 'run': {
      const events = new Set(s.runEvents(target.id).map((e) => e.id))
      const came = (cause: number | undefined) => {
        const seen = new Set<number>()
        for (let id = cause; id !== undefined && !seen.has(id); id = s.event(id)?.cause) {
          if (events.has(id)) return true
          seen.add(id)
        }
        return false
      }
      return rows.filter((r) => r.jobId === target.id || (r.undo === 'job' && r.ref === target.id) || came(r.cause))
    }
    case 'memory':
      return rows.filter((r) => learnt(r) === target.id)
  }
}

/** `keep` are the keys of memories the user unticked: they stay, and nothing is followed from them. */
export function planRewind(s: PlanSources, target: RewindTarget, keep: ReadonlySet<string> = new Set()): Omit<RewindSheetPlan, 'title'> {
  const rows = s.actions().filter(counts)
  const records = s.memories()
  const known = new Map(records.map((m) => [m.memory.id, m]))
  const chosen = new Map(seeds(s, target, rows).map((r) => [r.id, r]))
  const built = new Set<number>()
  /** Every memory that would go, the kept ones too, so they're still listed with their tick off. */
  const mems = new Set<number>(target.kind === 'memory' && known.has(target.id) ? [target.id] : [])
  const gone = (id: number) => mems.has(id) && !keep.has(`mem:${id}`)

  for (let before = -1; before !== chosen.size + mems.size; ) {
    before = chosen.size + mems.size
    for (const r of chosen.values()) {
      const m = learnt(r)
      if (m !== null && known.has(m)) mems.add(m)
    }
    const taken = (ids: number[] | undefined) => Boolean(ids?.some((id) => chosen.has(id) && !keep.has(`mem:${learnt(chosen.get(id)!)}`)))
    for (const { memory, because } of records) if (because?.memories?.some(gone) || taken(because?.actions)) mems.add(memory.id)
    for (const r of rows) {
      if (chosen.has(r.id) || !r.because?.memories?.some(gone)) continue
      chosen.set(r.id, r)
      built.add(r.id)
    }
  }

  const plan: Omit<RewindSheetPlan, 'title'> = { undo: [], cannot: [], learned: [], built: [], changed: [] }
  const item = (r: ActionRow): RewindItem => ({ id: `act:${r.id}`, label: actionLabel(r, s), at: r.at, rowId: r.id })
  for (const r of chosen.values()) {
    if (learnt(r) !== null) continue
    if (!canUndo(r) || (r.undo === 'job' && !s.live(r.ref!))) plan.cannot.push(item(r))
    else {
      const state = s.state(r)
      if (state === 'changed') plan.changed.push(item(r))
      else if (state === 'same') (built.has(r.id) ? plan.built : plan.undo).push(item(r))
    }
  }
  for (const id of mems) {
    const { memory } = known.get(id)!
    // The first change to it among those being undone, so undoing it puts back what was there before.
    const written = [...chosen.values()].filter((r) => learnt(r) === id).sort((a, b) => a.at - b.at || a.id - b.id)
    const row = written[0]
    const it: RewindItem = { id: `mem:${id}`, label: t('“{text}”', { text: memory.text }), at: row?.at ?? memory.createdAt, memoryId: id, ...(row ? { rowId: row.id } : {}) }
    // Edited by the user since Otty wrote it: left, unless the memory itself is what they asked to remove.
    if (row && !(target.kind === 'memory' && target.id === id) && memory.updatedAt > written[written.length - 1].at + 1_000) plan.changed.push(it)
    else plan.learned.push(it)
  }
  for (const list of [plan.undo, plan.cannot, plan.learned, plan.built, plan.changed]) list.sort((a, b) => b.at - a.at || (b.rowId ?? 0) - (a.rowId ?? 0))
  return plan
}
