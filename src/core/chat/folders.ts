import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { t } from '../../shared/i18n'
import type { ConfirmCard } from '../../shared/types'
import { allowChangesCard, filesCard, folderCard } from '../cards'
import type { DocStore } from '../docs/store'
import { folderNamed, folders } from '../folders'
import { apply, plan, prune, undoBatch, undoneLine, type Disk, type FileChanges, type Plan } from '../folders/changes'
import { exportAs } from '../folders/export'
import { Refused } from '../folders/guard'
import type { Ledger } from '../ledger'
import { dataFolder } from '../store'
import { declined, text, type MacHands, type ToolOutcome } from '../tools'

// A chat's changes to the user's folders (D-109): the card first, then the batch, and how to put it back.

export const disk = (changes: FileChanges, mac?: MacHands): Disk => ({ changes, kept: join(dataFolder(), 'kept'), ...(mac?.trash ? { trash: mac.trash } : {}) })

export const askFolder = (confirm: (card: ConfirmCard) => Promise<boolean>, name: string): Promise<boolean> => confirm(folderCard(name.trim()))

/** "Moved 12, made 3 new folders". */
function counts(done: Plan['steps'], made: number): string {
  const n = (kind: string) => done.filter((s) => s.kind === kind).length
  return [
    n('create') && `created ${n('create')}`,
    n('change') && `rewrote ${n('change')}`,
    n('move') && `moved ${n('move')}`,
    n('trash') && `put ${n('trash')} in the Trash`,
    made && `made ${made} folders`
  ]
    .filter(Boolean)
    .join(', ')
}

export interface FilesTurn {
  confirm: (card: ConfirmCard) => Promise<boolean>
  disk: Disk
  docs?: DocStore
  chatId: string
  answerId: string
}

export async function changeFiles({ confirm, disk, docs, chatId, answerId }: FilesTurn, args: Record<string, unknown>): Promise<ToolOutcome> {
  const bad = (result: string): ToolOutcome => ({ result, status: 'error' })
  const name = text(args, 'folder')
  if (!folderNamed(name) && !(await askFolder(confirm, name))) return declined
  let folder = folderNamed(name)
  if (!folder) return bad(`There is no folder called that. The folders are: ${folders().map((f) => `“${f.name}”`).join(', ') || 'none'}.`)
  if (!folder.change && !(await confirm(allowChangesCard(folder.id, folder.name)))) {
    return { result: `“${folder.name}” is set to Look only, so nothing was changed. The user can allow changes in Settings › Connections.`, status: 'denied' }
  }
  // Read again: the card's button is what changes it.
  folder = folderNamed(name)
  if (!folder?.change) return { result: 'That folder is still Look only, so nothing was changed.', status: 'denied' }

  const fromDocument = async (wanted: string, path: string) => {
    const mine = docs?.list().filter((d) => d.chatId === chatId) ?? []
    const doc = mine.find((d) => d.id === wanted || d.title.toLowerCase() === wanted.toLowerCase())
    const view = doc && docs!.get(doc.id)
    if (!view) throw new Refused('There is no document by that name in this chat.')
    return exportAs(path, view.doc.title, view.body)
  }
  const planned = await plan(folder.path, args.changes, fromDocument)
  const left = planned.errors.length ? `\nNot done:\n${planned.errors.slice(0, 20).join('\n')}` : ''
  if (!planned.steps.length) return bad(`Nothing was changed.${left}`)
  if (!(await confirm(filesCard(folder.name, text(args, 'note'), planned)))) return declined
  // The folder can be taken back while the card waits.
  const still = folderNamed(name)
  if (!still?.change || still.path !== folder.path) return { result: 'The user took that folder back, so nothing was changed.', status: 'denied' }

  const batch = `${answerId}.${randomUUID().slice(0, 8)}`
  const done = await apply(disk, folder, planned.steps, batch)
  await prune(disk).catch((err) => console.error('Could not tidy kept copies', err))
  const stopped = done.failed ? `\nStopped at ${done.failed} The rest wasn’t done.` : ''
  if (!done.done.length) return bad(`Nothing was changed.${stopped}${left}`)
  return {
    // The first sentence is what the Logbook shows.
    result: `Changed files in ${folder.name}: ${counts(done.done, done.folders)}.${stopped}${left}`,
    status: 'done',
    undo: { ref: batch, label: t('Put the files in {folder} back', { folder: folder.name }) }
  }
}

/** Undo for one batch. `said` is what it couldn't put back. False when nothing could be. */
export async function undoFiles(disk: Disk, batch: string): Promise<{ ok: boolean; said: string }> {
  const out = await undoBatch(disk, batch, (id) => folders().find((f) => f.id === id)?.path)
  return { ok: !out.tooOld && (out.back > 0 || !out.left.length), said: undoneLine(out) }
}

/** A batch Otty quit in the middle of still gets its Undo. Run once at launch. */
export function recoverFiles(ledger: Ledger, changes: FileChanges): void {
  const rows = ledger.list().filter((r) => r.tool === 'change_files')
  const taken = new Set(rows.map((r) => r.ref))
  const batches = new Set(changes.list().map((r) => r.id.slice(0, r.id.lastIndexOf(':'))))
  for (const row of rows.filter((r) => r.status === 'running' && r.answerId)) {
    const batch = [...batches].find((b) => b.startsWith(`${row.answerId}.`) && !taken.has(b))
    if (!batch) continue
    taken.add(batch)
    ledger.finish(row.id, { status: 'done', ref: batch, summary: t('Changed files in a folder, and stopped part way.'), undoLabel: t('Put the files back') })
  }
}
