import type { ChatEvent, DocRef } from '../../shared/types'
import { splitBlocks } from '../../shared/docs/blocks'
import { sheetNote, proposeSheet, type Known } from './sheetDocs'
import { maskSecrets } from '../../shared/secrets'
import type { DocStore } from '../docs/store'
import type { Thread } from '../store'
import { text, type ToolOutcome } from '../tools'
import type { Answer } from './turn'

// A chat and its documents (D-118): what goes with a question, and what the model's edit_document may do.

/** Past this, only the outline and the block in hand are sent, and Otty can't suggest changes to the whole. */
const WHOLE = 30_000

/** The document a chat's next question is about. */
export interface DocAsk {
  id: string
  /** The words of the block the user is in, for a long document. */
  focus?: string
}

export interface DocTurn {
  note: string
  id: string
  /** The version the model was shown: its suggestion is measured from there. */
  version: number
  content: string
}

/** The chat's document: the one open beside it, else the one it changed last. */
export function docTurn(store: DocStore, chatId: string, open?: DocAsk): DocTurn | null {
  const mine = store.list().filter((d) => d.chatId === chatId)
  const found = mine.find((d) => d.id === open?.id) ?? mine[0]
  const view = found && store.get(found.id)
  if (!view) return null
  const { doc, body: content } = view
  const long = content.length > WHOLE
  const sheet = doc.kind === 'sheet'
  const shown = sheet
    ? sheetNote(content, long)
    : long
    ? [...splitBlocks(content).filter((b) => b.startsWith('#')), ...(open?.focus ? ['The part I’m on:', open.focus.slice(0, 8_000)] : [])].join('\n\n')
    : content
  const how = long
    ? sheet ? 'It’s too big to send whole, so only its first rows are below. Don’t call edit_document; say what to change in your answer.' : 'It’s too long to send whole, so only its headings are below. Don’t call edit_document; give new wording in your answer.'
    : sheet ? 'It’s a sheet. To change it, call edit_document with kind sheet, this id and the whole new sheet as JSON. “value” is what a formula comes to now.' : 'To change it, call edit_document with this id and the whole new document.'
  // A line of the document can't close the block early.
  const body = maskSecrets(shown.replace(/^\[End of document\]$/gm, '[End of Document]')).text
  return {
    id: doc.id,
    version: doc.current,
    content,
    note: `[The document open beside this chat: “${doc.title.replace(/[[\]]/g, '')}”, id ${doc.id}. ${how}]\n[Document]\n${body}\n[End of document]`
  }
}

const bad = (result: string): ToolOutcome => ({ result, status: 'error' })

/** The model's words are checked here: it can make a document, or suggest changes to one of this chat's. */
export function editDocument(
  { store, thread, answer, tell, seen, known }: { store: DocStore; thread: Thread; answer: Answer; tell: (e: ChatEvent) => void; seen: DocTurn | null; known?: Known },
  args: Record<string, unknown>
): ToolOutcome {
  const content = text(args, 'content').trim()
  if (!content) return bad('A document needs some content.')
  const id = text(args, 'id')
  const say = (ref: DocRef) => {
    answer.docs = [...(answer.docs ?? []).filter((d) => d.id !== ref.id), ref]
    tell({ type: 'doc', id: answer.id, doc: ref })
  }
  if ((id ? store.doc(id)?.kind : text(args, 'kind')) === 'sheet') return proposeSheet({ store, chatId: thread.id, say, known: known ?? (() => new Set()), seen }, args)
  if (!id) {
    const title = text(args, 'title').trim() || (content.match(/^#\s+(.+)$/m)?.[1] ?? 'Untitled')
    const doc = store.create({ kind: 'doc', title, content, madeBy: 'otty', chatId: thread.id })
    if (!doc) return bad('That document is too long to keep.')
    say({ id: doc.id, title: doc.title, kind: doc.kind })
    return { result: `Made “${doc.title}”.`, status: 'done', undo: { ref: doc.id, label: `Remove “${doc.title}”` } }
  }
  const doc = store.doc(id)
  if (!doc || doc.chatId !== thread.id) return bad('That document isn’t open in this chat.')
  const before = seen?.id === id ? seen.content : (store.get(id)?.body ?? '')
  if (before.length > WHOLE) return bad('That document is too long to change as a whole. Give the new wording in your answer.')
  const n = store.propose(id, content, text(args, 'note'), seen?.id === id ? seen.version : undefined)
  if (n === undefined) return bad('Nothing is different from the document as it is.')
  say({ id, title: doc.title, kind: doc.kind, proposal: n })
  return { result: `Changes to “${doc.title}” shown to the user as changes to accept.`, status: 'done', undo: { ref: `${id}:${n}`, label: `Leave out the changes to “${doc.title}”` } }
}

/** Undo from the Logbook or Try again: the document it made goes, or the changes it suggested are left. */
export function undoDocument(store: DocStore, ref: string): boolean {
  const [id, n] = ref.split(':')
  return n === undefined ? store.remove(id) : store.reject(id, Number(n))
}
