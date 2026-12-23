import { BrowserWindow, shell } from 'electron'
import type { DocExportKind, DocExtras, DocKind } from '../../shared/types'
import { docFacts } from '../../shared/doc'
import { deckFromSlides, emptyDeck, serializeDeck } from '../../shared/docs/deck'
import { t } from '../../shared/i18n'
import { sheetFromCsv, writeSheet } from '../../shared/docs/sheet'
import { openable } from '../../core/files/library'
import { docStore } from '../../core/docs/hub'
import { chat } from '../core'
import { exportDoc } from '../docExport'
import { handle } from './check'

// D-118: the document pages. A window sends ids and what the user typed; main looks everything else up.
export function registerDocs(): void {
  let lastSaved: string | null = null

  handle('docs:list', () => docStore().list())
  handle('docs:get', (_e, id: string) => docStore().get(id) ?? null)
  handle('docs:save', (_e, id: string, body: string, base: number, done?: boolean) => docStore().save(id, body, base, done === true) ?? null)
  // No ids with Leave: suggestions that can no longer be placed are put away.
  handle('docs:decide', (_e, id: string, n: number, changeIds: string[], keep: boolean) => (changeIds.length || keep ? docStore().decide(id, n, changeIds, keep) : docStore().reject(id, n)))
  handle('docs:versions', (_e, id: string) => docStore().versions(id))
  handle('docs:version', (_e, id: string, n: number) => docStore().version(id, n) ?? null)
  handle('docs:restore', (_e, id: string, n: number) => docStore().restore(id, n))
  handle('docs:rename', (_e, id: string, title: string) => docStore().rename(id, title))
  handle('docs:create', (_e, kind: DocKind, answerId?: string | null, index?: number | null) => {
    if (!answerId) return docStore().create({ kind, title: '', content: kind === 'slides' ? emptyDeck() : '', madeBy: 'user' })?.id ?? null
    // A look-up's report, made into a document: the words come from the chat, never from the window.
    const found = chat.pebbleAt(answerId, index ?? 0)
    // A deck in an answer (```slides), opened to be edited.
    if (kind === 'slides' && found?.pebble.drawing === 'slides') {
      const deck = deckFromSlides(found.pebble.code)
      return docStore().create({ kind, title: deck.slides[0]?.title ?? '', content: serializeDeck(deck), madeBy: 'otty', chatId: found.chatId })?.id ?? null
    }
    if (kind !== 'doc' || found?.pebble.drawing !== 'doc') return null
    return docStore().create({ kind, title: docFacts(found.pebble.code).title, content: found.pebble.code, madeBy: 'otty', chatId: found.chatId })?.id ?? null
  })
  // The words come from what main read, never from the window.
  handle('docs:from-file', (_e, fileId: string) => {
    const file = openable(fileId)
    if (!file) return { error: t('Attach the file again to open it as a sheet.') }
    const made = 'csv' in file ? sheetFromCsv(file.csv) : file.content
    const content = made === 'big' || made === null ? null : typeof made === 'string' ? made : writeSheet(made)
    const doc = content === null ? undefined : docStore().create({ kind: 'sheet', title: file.name.replace(/\.\w+$/, ''), content, madeBy: 'user', chatId: file.chatId })
    return doc ? { id: doc.id } : { error: t('Too big to open as a sheet. The limit is 10 sheets, 1,000 rows and 52 columns.') }
  })
  handle('docs:remove', (_e, id: string) => docStore().remove(id))
  handle('docs:undo-remove', (_e, id: string) => docStore().undoRemove(id))
  handle('docs:export', (e, id: string, how: DocExportKind, extras?: DocExtras) => {
    const view = docStore().get(id)
    return view ? exportDoc(view, how, extras ?? {}, BrowserWindow.fromWebContents(e.sender), (path) => (lastSaved = path)) : 'failed'
  })
  handle('docs:reveal', () => {
    if (lastSaved) shell.showItemInFolder(lastSaved)
  })
  handle('docs:chat', (_e, id: string, create: boolean, focus?: string) => chat.docChat(id, create, focus ?? undefined))
}
