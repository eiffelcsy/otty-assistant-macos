import { t } from '../../shared/i18n'
import type { Capture, ChatMessage, HomeLanguage, RewindPlan, Twist } from '../../shared/types'
import type { Ledger } from '../ledger'
import type { SessionDeps, SessionHooks } from '../llm'
import { undo } from '../memory'
import { undoLink } from '../connections/writes'
import { undoDocument } from './docs'
import { disk, undoFiles } from './folders'
import { turnNote, withNote } from '../language'
import type { Message } from '../providers'
import { questionWhat } from '../sent'
import type { Thread } from '../store'
import { contentText, safely, TWIST, UNDO_NOTE, userContent, type Answer, type Turn } from './turn'

// Try again and Edit on the latest turn (D-36), split from `llm.ts`: what it would take back, taking back what the
// user ticked, and the question sent again unchanged, so the cache holds.

/** What Try again or Edit would take back, from the ledger (D-46), or the answers' own fields for older chats. */
export async function planOf(chatId: string, answers: Answer[], ledger: Ledger | null, live: (jobId: string) => Promise<boolean> | boolean): Promise<RewindPlan> {
  const rows = ledger?.forAnswers(chatId, answers.map((a) => a.id)).filter((r) => r.status === 'done' && !r.undoneAt)
  // D-46: what the ledger wrote down. A chat answered before it had one keeps the answer's own fields.
  if (rows?.length) {
    const memories = rows.filter((r) => r.undo === 'memory' && r.ref).map((r) => ({ id: `memory:${r.answerId}:${r.ref}`, label: r.undoLabel ?? r.summary }))
    const reminders = rows.filter((r) => r.undo === 'reminder' && r.ref).map((r) => ({ id: `reminder:${r.ref}`, label: r.undoLabel ?? r.summary }))
    const jobs = []
    for (const r of rows) if (r.undo === 'job' && r.ref && (await live(r.ref))) jobs.push({ id: `job:${r.ref}`, label: r.undoLabel ?? r.summary })
    const docs = rows.filter((r) => r.undo === 'doc' && r.ref).map((r) => ({ id: `doc:${r.ref}`, label: r.undoLabel ?? r.summary }))
    const links = rows.filter((r) => r.undo === 'link' && r.ref).map((r) => ({ id: `link:${r.id}`, label: r.undoLabel ?? r.summary }))
    const files = rows.filter((r) => r.undo === 'files' && r.ref).map((r) => ({ id: `files:${r.ref}`, label: r.undoLabel ?? r.summary }))
    const steps = rows.some((r) => r.tool.startsWith('step:')) ? ['Steps you ran from the card stay done.'] : []
    const lasting = rows.filter((r) => r.undo === 'none' && !r.tool.startsWith('step:')).map((r) => r.summary)
    return { undo: [...memories, ...reminders, ...jobs, ...docs, ...links, ...files], lasting: [...lasting, ...steps] }
  }
  const undo: RewindPlan['undo'] = []
  const lasting: string[] = []
  for (const a of answers) {
    for (const n of a.memories ?? []) if (!n.undone) undo.push({ id: `memory:${a.id}:${n.memoryId}`, label: UNDO_NOTE[n.action](n.text) })
    for (const j of a.jobs ?? []) if (await live(j.id)) undo.push({ id: `job:${j.id}`, label: t('Stop looking into “{title}”', { title: j.title }) })
    lasting.push(...(a.lasting ?? []))
    if (a.steps?.steps.some((st) => st.done && st.action)) lasting.push('Steps you ran from the card stay done.')
  }
  return { undo, lasting }
}

/** Runs the undos the user ticked. Only a reminder this turn's ledger rows name: the renderer can't remove any other. */
export async function undoChosen({ deps, hooks }: { deps: SessionDeps; hooks: SessionHooks }, chatId: string, answers: Answer[], wanted: Set<string>): Promise<void> {
  for (const a of answers) {
    for (const n of a.memories ?? []) {
      if (n.undone || !wanted.has(`memory:${a.id}:${n.memoryId}`)) continue
      safely(undefined, () => void undo(deps.memory(), n))
      deps.ledger()?.markUndone(chatId, 'memory', String(n.memoryId))
    }
    for (const j of a.jobs ?? []) {
      if (!wanted.has(`job:${j.id}`)) continue
      await hooks.withdrawJob?.(j.id).catch((err) => console.error('Could not stop a look', err))
      deps.ledger()?.markUndone(chatId, 'job', j.id)
    }
  }
  for (const r of deps.ledger()?.forAnswers(chatId, answers.map((a) => a.id)) ?? []) {
    const store = deps.docs?.()
    if (!store || r.undo !== 'doc' || !r.ref || r.undoneAt || !wanted.has(`doc:${r.ref}`)) continue
    undoDocument(store, r.ref)
    deps.ledger()?.markUndone(chatId, 'doc', r.ref)
  }
  for (const r of deps.ledger()?.forAnswers(chatId, answers.map((a) => a.id)) ?? []) {
    if (r.undo !== 'link' || !r.ref || r.undoneAt || !wanted.has(`link:${r.id}`)) continue
    try {
      if ((await undoLink(r.ref)) === true) deps.ledger()?.markUndone(chatId, 'link', r.ref)
    } catch (err) {
      console.error('Could not undo a change', (err as Error).name)
    }
  }
  // Newest batch first, so each file is put back the way it was changed.
  for (const r of (deps.ledger()?.forAnswers(chatId, answers.map((a) => a.id)) ?? []).reverse()) {
    if (!deps.fileChanges || r.undo !== 'files' || !r.ref || r.undoneAt || !wanted.has(`files:${r.ref}`)) continue
    if ((await undoFiles(disk(deps.fileChanges(), deps.mac), r.ref)).ok) deps.ledger()?.markUndone(chatId, 'files', r.ref)
  }
  const reminders = (deps.ledger()?.forAnswers(chatId, answers.map((a) => a.id)) ?? []).filter((r) => r.undo === 'reminder' && r.ref && !r.undoneAt)
  for (const ref of reminders.flatMap((r) => (wanted.has(`reminder:${r.ref}`) ? [r.ref!] : []))) {
    try {
      await deps.mac.unremind(ref)
      deps.ledger()?.markUndone(chatId, 'reminder', ref)
    } catch (err) {
      console.error('Could not remove a reminder', err)
    }
  }
}

/** Saved chats keep no pictures, so a snip from before a restart can't come back. */
export const keptCaptures = (captures: Capture[]): Capture[] => captures.filter((c) => c.context.kind === 'text' || c.context.dataUrl)

/** A failed question from before a restart, put together again from what the chat shows. Its files are gone, so the model is told. */
export function askedAgain(user: Extract<ChatMessage, { role: 'user' }>, home: HomeLanguage | null): Message {
  const files = user.files?.length ? `[These files can’t be read any more: ${user.files.map((f) => f.name).join(', ')}. Ask the user to attach them again if they’re needed.]` : ''
  const note = [turnNote(user.language ?? 'en', home), files].filter(Boolean).join('\n')
  return { role: 'user', content: withNote(userContent(user.text, keptCaptures(user.captures), user.app), note) }
}

/** Try again: the stored question, sent as it was, with a twist's note after it (D-58). */
export function againTurn(user: Extract<ChatMessage, { role: 'user' }>, asked: Thread['history'][number], answers: Answer[], home: HomeLanguage | null, twist?: Twist): Turn {
  const typed = user.text
  // Line by line, because words added to the question are each in their own place (D-115).
  const outside = typed.split('\n\n').reduce((all, words) => all.replace(words, ''), contentText(asked.role === 'user' ? asked.content : ''))
  if (twist && asked.role === 'user') asked.content = withNote(asked.content, TWIST[twist])
  return {
    typed,
    prompt: '',
    captures: user.captures,
    app: user.app,
    files: [],
    language: user.language ?? 'en',
    home,
    hidden: user.hidden ?? 0,
    sent: questionWhat({
      files: (user.files ?? []).map((f) => f.name),
      highlights: user.captures.filter((c) => c.context.kind === 'text').length,
      pictures: user.captures.filter((c) => c.context.kind === 'image').length,
      hidden: (user.hidden ?? 0) + (user.files ?? []).reduce((n, f) => n + (f.hidden ?? 0), 0)
    }),
    resend: { used: answers[0]?.used ?? [], outside }
  }
}
