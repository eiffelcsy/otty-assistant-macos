import { chat, eventStore, jobs, ledger, runs } from '../core'
import { chatStore } from '../../core/store'
import { docStore } from '../../core/docs/hub'
import { memoryStore } from '../../core/memory'
import { planRewind, type PlanSources, type RewindTarget } from '../../core/rewind/plan'
import { runRewind } from '../../core/rewind/run'
import type { ActionRow } from '../../core/ledger'
import { whenShort, why } from '../../core/why'
import { t, uiLocale } from '../../shared/i18n'
import type { RewindKind, WhyKind } from '../../shared/types'
import { handle } from './check'

// Why, and Rewind (D-116). A window sends an id and the memories it unticked; everything else is looked up here, and
// the plan is worked out again before anything runs.

/** Every row there is: a rewind must not miss one. */
const ALL = 100_000

async function sources(): Promise<PlanSources> {
  const chats = new Map((await chatStore().list({ limit: 5_000 }).catch(() => [])).map((c) => [c.id, c.title]))
  chats.set(chat.threadId, chats.get(chat.threadId) ?? chat.title)
  const rows = ledger().list(ALL)
  const memories = memoryStore().records()
  const all = await jobs.all()
  const live = new Set(all.filter((j) => j.status !== 'done' && j.status !== 'failed').map((j) => j.id))
  return {
    actions: () => rows,
    action: (id) => rows.find((r) => r.id === id),
    memories: () => memories,
    memory: (id) => memories.find((m) => m.memory.id === id),
    event: (id) => runs().log.get(id),
    runEvents: (id) => runs().log.forRun(id),
    chatTitle: (id) => chats.get(id),
    live: (id) => live.has(id),
    state
  }
}

/** Edits a second or more after Otty's own write are the user's. */
const edited = (x: { created?: number; createdAt?: number; updated?: number; updatedAt?: number }) => (x.updated ?? x.updatedAt ?? 0) - (x.created ?? x.createdAt ?? 0) > 1_000

function state(row: ActionRow): 'same' | 'changed' | 'gone' {
  if (row.undo === 'event') {
    const event = eventStore().get(row.ref!)
    return !event ? 'gone' : edited(event) ? 'changed' : 'same'
  }
  if (row.undo === 'doc') {
    const [id, n] = row.ref!.split(':')
    const doc = docStore().doc(id)
    if (!doc) return 'gone'
    if (n !== undefined) return docStore().version(id, Number(n))?.status === 'proposed' ? 'same' : 'changed'
    return edited(doc) ? 'changed' : 'same'
  }
  return 'same'
}

function target(kind: RewindKind, id: string): { target: RewindTarget; title: string } | null {
  if (kind === 'action') return { target: { kind, id: Number(id) }, title: t('Undo this and what came from it') }
  if (kind === 'memory') return { target: { kind, id: Number(id) }, title: t('Remove it and what rests on it') }
  if (kind === 'run') return { target: { kind, id }, title: t('Undo this look-up’s changes') }
  if (kind === 'from') {
    const answers = chat.answersFrom(id)
    return answers.length ? { target: { kind, chatId: chat.threadId, answers }, title: t('Rewind from here') } : null
  }
  const [y, m, d] = id.split('-').map(Number)
  const day = new Date(y, m - 1, d)
  if (!Number.isFinite(day.getTime())) return null
  const name = day.toDateString() === new Date().toDateString() ? t('today') : day.toLocaleDateString(uiLocale() ?? 'en-GB', { weekday: 'long', day: 'numeric', month: 'short' })
  return { target: { kind, day: id }, title: t('Rewind {day}', { day: name }) }
}

async function plan(kind: RewindKind, id: string, keep: string[]) {
  const what = target(kind, id)
  return what && { ...what, plan: planRewind(await sources(), what.target, new Set(keep)) }
}

export function registerWhy(): void {
  handle('why:get', async (_e, kind: WhyKind, id: string) => {
    const s = await sources()
    // A receipt knows what it made, not the ledger's row.
    const row = kind === 'action' && !/^\d+$/.test(id) ? s.actions().find((r) => `${r.undo}:${r.ref}` === id) : undefined
    return why(s, kind, row ? String(row.id) : id).map((step) => ({ ...step, when: whenShort(step.at) }))
  })
  handle('rewind:plan', async (_e, kind: RewindKind, id: string, keep: string[]) => {
    const p = await plan(kind, id, keep)
    return p ? { title: p.title, ...p.plan } : null
  })
  handle('rewind:run', async (_e, kind: RewindKind, id: string, keep: string[]) => {
    const p = await plan(kind, id, keep)
    if (!p) return null
    const store = memoryStore()
    return runRewind({ change: (rowId, tell) => chat.undoChange(rowId, tell), remembers: (m) => Boolean(store.get(m)), forget: (m) => store.remove(m) }, p.target, p.plan, new Set(keep))
  })
}
