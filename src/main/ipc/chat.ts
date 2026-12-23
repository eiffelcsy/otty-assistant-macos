import type { AnswerLanguage, Capture, FileProgress, PanelOpenPayload, SendOptions, Twist } from '../../shared/types'
import { chatStore, forgetReplaced } from '../../core/store'
import { recallIndex } from '../../core/recall'
import { getStored, saveCare } from '../../core/settings'
import { discardFile, pickFiles, readFile, registerFiles } from '../files'
import { explainTerm } from '../../core/chat/background'
import { hiddenLines } from '../../core/hiddenLines'
import { memoryStore } from '../../core/memory'
import { isSecret } from '../../core/memory/guard'
import { phraseStore } from '../../core/phrases'
import { slipStore } from '../../core/slips'
import { knowhowStore } from '../../core/knowhow'
import { chat, deleteChat, forgetAllChats, keepPebble, pebbles, resetChat, stuckOnStep, offers } from '../core'
import { chatReady } from '../controls'
import { getPanel, getQuick, showPanelByBubble } from '../windows'
import { BrowserWindow } from 'electron'
import { handle, on } from './check'

/** Recent chats shows this many; search reaches the rest. */
const RECENT_CHATS = 500

export function registerChat(): void {
  handle('chat:send', (_e, text: string, captures: Capture[], opts?: SendOptions) => {
    if (opts?.fresh) resetChat()
    void chat.send(text, captures, opts?.app ?? null, { language: opts?.language, action: opts?.action, files: opts?.files })
  })
  handle('chat:stop', () => chat.stop())
  handle('chat:reset', () => resetChat())
  on('chat:ready', (e) => chatReady(e.sender.id))
  handle('chat:confirm', (_e, id: string, allow: boolean, always?: boolean) => chat.respondConfirm(id, allow, always))
  handle('chat:undo-receipt', (_e, answerId: string, at: number) => chat.undoReceipt(answerId, at))
  handle('chat:open-receipt', (_e, answerId: string, at: number) => chat.openReceipt(answerId, at))
  handle('chat:rewind-plan', (_e, id: string) => chat.rewindPlan(id))
  handle('chat:rewind', (_e, id: string, undo: string[], mode: 'retry' | 'edit', twist?: Twist | null) => chat.rewind(id, undo, mode, twist ?? undefined))
  handle('chat:learn', (_e, on: boolean) => chat.setLearn(on))
  handle('chat:explain', (_e, term: string, around: string, language?: AnswerLanguage) => explainTerm(term, around, language ?? undefined))

  handle('chats:list', async () => (await chatStore().list({ limit: RECENT_CHATS })).map((c) => ({ ...c, ...(chat.draftOf(c.id) ? { draft: chat.draftOf(c.id) } : {}) })))
  on('chat:draft', (_e, text: string, from: string) => chat.setDraft(text, from))
  handle('chats:open', (_e, id: string, focusMessageId?: string) => chat.open(id, focusMessageId ?? undefined))
  handle('chats:search', (_e, q: string) => chatStore().search(q.slice(0, 200)))
  handle('chats:meaning', (_e, q: string) => (getStored().rememberChats ? recallIndex().closeInMeaning(q.slice(0, 200)) : []))
  handle('chats:delete', (_e, id: string) => deleteChat(id))
  handle('chats:clear', () => forgetAllChats())

  handle('steps:run', (_e, answerId: string, index: number, sure?: boolean) => chat.runStep(answerId, index, sure === true))
  handle('steps:start', (_e, answerId: string, on: boolean) => chat.startFirstStep(answerId, on))
  handle('steps:show', (_e, answerId: string, index: number) => chat.showStep(answerId, index))
  handle('steps:look', (_e, answerId: string, index: number, yes: boolean) => chat.lookStep(answerId, index, yes))
  handle('steps:spots', (_e, answerId: string) => chat.stepSpots(answerId))
  handle('steps:press', (_e, answerId: string, index: number, sure?: boolean) => chat.pressStep(answerId, index, sure === true))
  handle('steps:guide', (_e, answerId: string) => chat.guideMe(answerId))
  handle('steps:show-stop', () => chat.stopShowing())
  handle('steps:tick', (_e, answerId: string, index: number, done: boolean) => chat.tickStep(answerId, index, done))
  handle('steps:check', (_e, answerId: string, index: number) => stuckOnStep(answerId, index, true))
  handle('steps:stuck', (_e, answerId: string, index: number) => stuckOnStep(answerId, index))

  handle('pebbles:keep', (_e, answerId: string, index: number, keep: boolean) => keepPebble(answerId, index, keep))
  handle('pebbles:kept', (_e, answerId: string) => pebbles().keptIn(answerId))

  handle('memory:list', () => memoryStore().list())
  handle('memory:add', (_e, text: string) => {
    // Passwords, keys and codes are never kept, even typed here.
    if (text.trim() && !isSecret(text)) memoryStore().add({ text, origin: 'settings' })
    return memoryStore().list()
  })
  handle('memory:update', (_e, id: number, change: Record<string, unknown>) => {
    const text = typeof change.text === 'string' ? change.text : undefined
    const status = change.status === 'active' || change.status === 'paused' ? change.status : undefined
    if (text === undefined || (text.trim() && !isSecret(text))) memoryStore().update(id, { text, status })
    return memoryStore().list()
  })
  handle('memory:remove', (_e, id: number) => {
    memoryStore().remove(id)
    return memoryStore().list()
  })
  // "Forget everything" covers what else Otty keeps about the user's words.
  handle('memory:clear', () => {
    memoryStore().clear()
    slipStore().clear()
    phraseStore().clear()
    // D-113: know-how is something Otty knows too.
    knowhowStore().clear()
    offers().clear()
    // D-105b: breaks, when days end and what was put off.
    saveCare({ firstSeen: Date.now() })
    // A database a restore kept aside holds the old notes too.
    forgetReplaced()
  })
  handle('memory:undo', (_e, answerId: string, memoryId: number) => chat.undoMemory(answerId, memoryId))
  handle('memory:open', () => {
    getQuick()?.hide()
    getPanel()?.webContents.send('panel:open', { context: null, notice: 'open-memory' } satisfies PanelOpenPayload)
    showPanelByBubble()
  })

  handle('files:pick', (e) => pickFiles(BrowserWindow.fromWebContents(e.sender)))
  handle('files:register', (_e, paths: unknown) => registerFiles(paths))
  handle('files:read', (e, id: string) => readFile(id, (page, total) => e.sender.send('files:progress', { id, page, total } satisfies FileProgress)))
  handle('files:discard', (_e, id: string) => discardFile(id))
  handle('hidden:show', (_e, id: string) => hiddenLines(id))
}
