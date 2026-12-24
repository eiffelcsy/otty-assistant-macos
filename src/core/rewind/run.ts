import { t } from '../../shared/i18n'
import type { RewindDone, RewindItem, RewindSheetPlan } from '../../shared/types'
import { begin } from '../ledger'
import type { RewindTarget } from './plan'

export interface Undoers {
  /** The same Undo as the Logbook's button. `tell` gets the words for anything it left alone, such as a file changed since. */
  change(rowId: number, tell: (left: string) => void): Promise<boolean>
  forget(memoryId: number): void
  remembers(memoryId: number): boolean
}

/** Newest first, one at a time, through the same Undo as single buttons. A failure never stops the rest. */
export async function runRewind(u: Undoers, target: RewindTarget, plan: Omit<RewindSheetPlan, 'title'>, keep: ReadonlySet<string>): Promise<RewindDone> {
  const all: RewindItem[] = [...plan.undo, ...plan.built, ...plan.learned.filter((i) => !keep.has(i.id))]
  all.sort((a, b) => b.at - a.at || (b.rowId ?? 0) - (a.rowId ?? 0))
  let undone = 0
  const failed: string[] = []
  const left: string[] = []
  for (const it of all) {
    try {
      let ok = it.rowId !== undefined && (await u.change(it.rowId, (line) => left.push(line)))
      // A memory the user asked to remove, or one with no row of its own, goes; an update elsewhere is only put back.
      if (it.memoryId !== undefined && (it.rowId === undefined || target.kind === 'memory')) {
        if (u.remembers(it.memoryId)) u.forget(it.memoryId)
        ok = !u.remembers(it.memoryId)
      }
      if (ok) undone++
      else failed.push(it.label)
    } catch (err) {
      console.error('Could not undo part of a rewind', err)
      failed.push(it.label)
    }
  }
  const line = undone === 1 ? t('Undid 1 thing.') : t('Undid {n} things.', { n: undone })
  if (all.length) begin({ tool: 'rewind', summary: line, undo: 'none', agreed: { how: 'card', at: Date.now(), words: t('You pressed {button}', { button: t('Rewind') }) } })({ status: 'done' })
  return { line, failed: [...(failed.length ? [t('Couldn’t undo: {what}', { what: failed.join(' · ') })] : []), ...left].join(' ') }
}
