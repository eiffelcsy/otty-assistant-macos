import { randomUUID } from 'crypto'
import { pebblesOf, type Pebble } from '../shared/pebbles'
import type { AnswerLanguage, AppInfo, Capture, ChatEvent, ChatMessage, ConfirmCard, EditDraft, FoundTarget, Grant, MemoryNote, PressOffer, RewindPlan, SendOptions, Step, StepApp, StepCard, StepSpot, StepTarget, Twist, MailApp } from '../shared/types'
import { capturedText } from '../shared/captures'
import { questionWhat } from './sent'
import { windowPictureCard, receiptFor, teachCard } from './cards'
import { guide } from './guide'
import { grantFor } from './policy'
import { pictureBox, picturePrompt, riskyTarget, showMe } from './showMe'
import { findWords, type HandsWindow } from './hands'
import { isPrivateApp } from './act/risk'
import type { RoutineStore } from './routines/store'
import { routineCard, routineNamed } from './routines/card'
import { bestKnowhow, knowhowNote, taskWords, type Knowhow, type KnowhowStore } from './knowhow'
import { cleanFields } from './calendar/fields'
import type { EventStore } from './calendar/store'
import { tablesIn, type Table } from '../shared/table'
import { buildChart } from './chart'
import { dataRunner } from './sandbox/data'
import { makePicture, pictureService, type Pictures } from './chat/picture'
import type { PictureData } from '../shared/pictures'
import { mathTier } from '../shared/math'
import { t } from '../shared/i18n'
import { serviceAt, serviceById } from '../shared/services'
import { maskSecrets } from '../shared/secrets'
import { HOW_TO, turnHints } from './hints'
import type { Repeat } from '../shared/repeat'
import type { ChatStore, Thread, WriteFrom } from './store'
import { fileBudget, fitFiles, sampleText } from './files/budget'
import { takeFiles } from './files/registry'
import { dropChat, dropMessage, hasFiles, keep, keepSheet, readKept } from './files/library'
import type { StoredSettings } from './settings'
import { resolveLanguage, turnNote, withNote } from './language'
import { actionPrompt, systemPrompt, titlePrompt } from './prompts'
import { termsToWarm } from './explainCache'
import { MemorySlips, pairsFrom, slipLang, slipNote, type SlipStore } from './slips'
import type { RecallHit, RecallQuery } from './recall'
import { declined, currentSetup, text as textArg, toolDefs, type MacHands, type ToolOutcome } from './tools'
import { CHAT_TOOLS, isLasting, isOutside, type RunTaint, safetyOf } from './toolSafety'
import { onlyOwnWords } from './ownWords'
import { ownToolNames } from './connections/tools'
import { undoLink } from './connections/writes'
import { appleMailOpen } from './connections/appleMail'
import { runLoop } from './loop'
import { begin, canUndo, type Agreed, type Ledger } from './ledger'
import { denDid } from './den'
import { buildForChat } from './chat/features'
import type { FeatureStore } from './features/store'
import { count } from './usage'
import type { ToolContext } from './tools'
import { happened, spent } from './runs/log'
import { instantAnswer } from './math'
import type { ActResult } from './act/types'
import { isRisky } from './act/risk'
import { stepCard } from './act/card'
import { forget as forgetMemory, observe, remember, undo, type LearnTurn, type MemoryStore } from './memory'
import { isKnownUrl, withoutUrls } from './knownUrls'
import { FriendlyError, type Message, type Profile, type Provider, type SentTag } from './providers'
import { cleanTitle, explainTerm } from './chat/background'
import { asOneQuestion, contentText, JOINED_NOTE, mergeContent, hiddenNote, hideKeys, memoryNote, newThread, safely, titleFor, UNDO_NOTE, userContent, type Answer, type Turn } from './chat/turn'
import { offerJob, planEvent } from './chat/offers'
import { answerMismatch } from './check/answer'
import { askFolder, changeFiles, disk, undoFiles } from './chat/folders'
import type { FileChanges } from './folders/changes'
import { planTools, undoPlan, type PlanEngines } from './chat/plans'
import { cleanGoal } from './goals/clean'
import { validTime } from '../shared/plans'
import { docTurn, editDocument, undoDocument, type DocAsk } from './chat/docs'
import { sheetTables } from './chat/sheetDocs'
import { numbersIn } from '../shared/docs/sheet'
import type { DocStore } from './docs/store'
import { againTurn, askedAgain, keptCaptures, planOf, undoChosen } from './chat/rewind'
import { habitLine, spokenLine } from './say'

// The conversation: what's sent, what comes back and what's saved. Talking to the model service is `providers/`.

const MAX_TOOL_ROUNDS = 6

/** Answers running at once. A fourth stops the oldest that isn't on show. */
const MAX_TURNS = 3

/** An answer in progress. It belongs to its chat, so moving to another chat leaves it running. */
interface LiveTurn {
  record?: ToolContext['record']
  thread: Thread
  answerId: string
  abort: AbortController
  answer: Answer
  /** Each waiting card's answer. `why` says why it ended, when it wasn't the user's choice. */
  confirms: Map<string, (ok: boolean, why?: string, always?: boolean) => void>
  /** The confirm card on show, so coming back to the chat shows it again. */
  asking?: { confirmId: string; card: ConfirmCard }
  /** The receipt of a card just allowed, which gets its Undo once the tool says how (D-60). */
  undoable?: { at: number; kind: 'reminder' | 'job' | 'event' | 'link' | 'files' | 'recipe' | 'goal'; open?: MailApp }
  /** The user pressed Stop, as opposed to the turn giving way to a new question. */
  stopped?: boolean
  /** What the user added since the last request (D-115), and who to tell when more arrives. */
  joins: Join[]
  arrived(): void
}

/** Words added to a turn under way, as they'll be sent. */
interface Join {
  content: Message['content'] & {}
  typed: string
  /** What came with them: a highlight's or a file's text. */
  outside: string
  /** A picture, highlight or file, which is the user's own data. */
  brought: boolean
  sent: string
}

/** A guide a correction interrupted: its card is re-planned in place, and the guide carries on. */
interface Replan {
  answerId: string
  note: string
}

/** What a job needs from the chat that started it. */
export interface JobRequest {
  /** Chosen here, so the answer can point at the job it started. */
  id: string
  title: string
  brief: string
  sourceThread: string
  /** Addresses in the brief that the chat already knew. The brief itself is the model's words, so it proves nothing. */
  seedUrls: string[]
  language: AnswerLanguage
  /** Run it then, not now (ms since epoch). */
  dueAt?: number
  /** And again after that (D-34). Only ever from a card the user agreed to. */
  repeat?: Repeat
  /** The question's event in the log (D-100). */
  cause?: number
  /** A deep look (ROADMAP 4.6). */
  deep?: boolean
}

export interface SessionHooks {
  /** D-110: recipes and goals. Left out, the chat can't make them. */
  plans?: PlanEngines
  /** A question typed or a quick action, for "Otty could do this for you". */
  onAsked?(typed: string, action?: string): void
  /** An answer started or ended. `unseen` means it finished in a chat that isn't on show. */
  onTurn?(unseen: boolean): void
  /** Starts a job. The user has already agreed. Resolves to words for the model, if it couldn't start. */
  startJob?(job: JobRequest): Promise<string | null>
  /** One line for the job card about what a look like this costs and where it stops. */
  jobCost?(deep?: boolean): Promise<string>
  /** True once this month's limit is reached (D-33): then nothing is fetched ahead in the background. */
  overCap?(): boolean
  /** Whether a look this chat started is still to do or under way, so Try again can offer to stop it (D-36). */
  jobLive?(id: string): Promise<boolean>
  /** Takes back a look whose answer is being replaced: gone if it never started, stopped if it had. */
  withdrawJob?(id: string): Promise<void>
  /** The first answer in the home language, so the message box can start offering the language button. */
  onHomeUsed?(): void
  /** A short line for the pool to say about this chat (D-91). Whoever plugs it in decides whether it's said. */
  onSpoken?(chatId: string, line: string): void
  /** Something Otty made was taken back, as `event:<id>` and the like (D-105). */
  onUndone?(ref: string): void
  /** D-123: the user said yes to being watched. False when Otty can't just now. */
  onTeach?(): boolean
}



/** Everything a chat session reaches outside itself (D-45). The app's are in `sessionDeps.ts`. */
export interface SessionDeps {
  /** D-123: what the user showed Otty. Left out, there are none. */
  routines?: () => RoutineStore
  /** D-113: steps that worked before. Left out, nothing is kept or offered. */
  knowhow?: () => KnowhowStore
  settings(): StoredSettings
  chats(): ChatStore
  pruneChats(): Promise<number>
  memory(): MemoryStore
  /** Who makes pictures, and where they're kept (D-120). Left out, none can be made. */
  pictures?: Pictures
  /** Mistakes that keep coming back. Left out, none are kept. */
  slips?(): SlipStore
  profile(): Profile
  provider(sent: SentTag, opts?: { hard?: boolean }): Provider
  /** What Otty changed (D-46), or null when nothing keeps it. */
  ledger(): Ledger | null
  /** Looks through earlier chats (D-112). Left out, `recall_chats` can't. */
  recall?(question: string, q: RecallQuery): Promise<RecallHit[]>
  /** Keeps a message's hidden lines in memory, for "Otty hid 1 key" (D-40). */
  keepHidden(id: string, lines: string[]): void
  /** How this chat's tools reach the Mac: open a page, copy, add a reminder. */
  mac: MacHands
  /** D-109: what was changed in the user's folders. Left out, files can't be changed. */
  fileChanges?: () => FileChanges
  /** D-55: the user's own features. Left out, none can be built. */
  features?(): FeatureStore
  /** D-73: Otty's own calendar. Always the database's, whatever "Remember my chats" says. */
  eventStore(): EventStore
  /** D-118: Otty docs. Left out, a chat has no documents. */
  docs?(): DocStore
  /** Whether chats are being saved: false when a write failed (a full disk), true again once one works. */
  saving?(works: boolean): void
  /** "Always for this site". Left out, every card asks every time. */
  grants?: { has(tool: Grant['tool'], host: string): boolean; add(tool: Grant['tool'], host: string): void; since?(tool: Grant['tool'], host: string): number | undefined }
}

/** A real problem: worth thinking about, and worth the Best model (D-25). */
const isHard = (turn: Turn): boolean => turn.action === 'working' || mathTier(turn.typed, turn.captures.length > 0) === 'problem'

/** D-116: a button the user pressed themselves. */
const pressed = (button: string): Agreed => ({ how: 'card', at: Date.now(), words: t('You pressed {button}', { button }) })

export class ChatSession {
  /** The chat on show. */
  private thread = newThread()
  /** Answers in progress, by chat. */
  private live = new Map<string, LiveTurn>()
  /** Each chat's last turn, so a stopped one can finish cleaning up before the next adds to its history. */
  private queues = new Map<string, Promise<void>>()
  /** Chats the user deleted while a turn was still running: that turn must not write them back. */
  private forgotten = new Set<string>()
  /** Chats with rows a failed save left out. The next save writes them whole. */
  private unsaved = new Set<string>()
  /** What went wrong with a step, for the model to hear with the next question. */
  private stepNotes = new Map<string, string[]>()
  /**
   * Tables attached or highlighted in each chat, newest first, for make_chart (D-35). Kept in memory only, like the
   * files themselves: after a restart, Otty asks for the file again rather than charting from a summary.
   */
  private tables = new Map<string, Table[]>()
  /** Words left in a chat's message box, by chat (D-62). Memory only: a restart starts each box empty. */
  private drafts = new Map<string, string>()
  /** A failed or stopped question, exactly as it was sent: it's out of the history, and Try again puts it back. */
  private dropped = new Map<string, Message>()

  private replans = new Map<string, Replan>()

  /** D-118: the document open beside a chat, by chat. */
  private docAsk = new Map<string, DocAsk>()
  /** Chats named after their document, so no title is written over it. */
  private titled = new Set<string>()

  constructor(
    private emit: (e: ChatEvent) => void,
    private hooks: SessionHooks = {},
    private deps: SessionDeps
  ) {}

  get title(): string {
    return this.thread.title
  }

  get threadId(): string {
    return this.thread.id
  }

  /** Only the chat on show reaches the windows. */
  private tell(thread: Thread, e: ChatEvent): void {
    if (thread.id === this.thread.id) this.emit(e)
  }

  /** Cards waiting for an answer, for the Logbook's Needs you (D-63). */
  asking(): { threadId: string; heading: string }[] {
    return [...this.live.values()].flatMap((t) => (t.asking ? [{ threadId: t.thread.id, heading: t.asking.card.title }] : []))
  }

  /** Answers in progress, for Activity. */
  running(): { threadId: string; title: string; shown: boolean }[] {
    return [...this.live.values()].map((t) => ({ threadId: t.thread.id, title: t.thread.title, shown: t.thread.id === this.thread.id }))
  }

  /** Whether this chat teaches Otty anything. Memories are still used in its answers either way. */
  private learns(thread: Thread): boolean {
    return Boolean(this.deps.settings().learn) && thread.learn !== false
  }

  /** "Don't learn from this chat". */
  setLearn(on: boolean): void {
    const thread = this.thread
    if (on) delete thread.learn
    else thread.learn = false
    this.persist(thread, { messages: thread.messages.length, history: thread.history.length })
    this.emit({ type: 'learn', on })
  }

  /** The answers from a message onward in the chat on show, for "Rewind from here" (D-116). */
  answersFrom(messageId: string): string[] {
    const at = this.thread.messages.findIndex((m) => m.id === messageId)
    return at < 0 ? [] : this.thread.messages.slice(at).flatMap((m) => (m.role === 'assistant' ? [m.id] : []))
  }

  /** Undo on a Noted line. Only the open chat shows one, so that's where it lives. */
  undoMemory(answerId: string, memoryId: number): void {
    const thread = this.thread
    const at = thread.messages.findIndex((m) => m.id === answerId)
    const answer = thread.messages[at]
    if (answer?.role !== 'assistant') return
    const note = answer.memories?.find((n) => n.memoryId === memoryId && !n.undone)
    if (!note) return
    const undone = safely(note, () => undo(this.deps.memory(), note))
    if (undone.undone) this.deps.ledger()?.markUndone(thread.id, 'memory', String(memoryId))
    answer.memories = answer.memories!.map((n) => (n === note ? undone : n))
    this.persist(thread, { messages: at, history: thread.history.length })
    this.emit({ type: 'memory', id: answerId, note: undone })
  }

  /**
   * The chat on show's latest turn, if `messageId` is its question or answer. Only the latest can be taken back:
   * cutting the history there leaves a prefix of what was sent, so the cache still holds (D-36).
   */
  private latestTurn(messageId: string) {
    const thread = this.thread
    const last = thread.messages.map((m) => m.role).lastIndexOf('user')
    if (last < 0 || this.live.has(thread.id)) return null
    // D-115: what was added to a question sits right after it, and they're taken back together.
    let userAt = last
    while (thread.messages[userAt - 1]?.role === 'user') userAt--
    const asks = thread.messages.slice(userAt, last + 1).filter((m) => m.role === 'user')
    const user = asOneQuestion(asks)
    if (!thread.messages.slice(userAt).some((m) => m.id === messageId)) return null
    // A report that arrived since (D-87) sits after this question in the history, so cutting there would lose it.
    if (thread.messages.slice(userAt + 1).some((m) => m.role === 'assistant' && m.report)) return null
    const answers = thread.messages.slice(userAt + 1).filter((m): m is Answer => m.role === 'assistant')
    // A failed, stopped or never answered question isn't in the history, whose last question is then an earlier turn's.
    const unanswered = answers.every((a) => a.error || a.stopped)
    let historyAt = thread.history.length
    for (let left = unanswered ? 0 : asks.length; left > 0; ) {
      if (--historyAt < 0) return null
      if (thread.history[historyAt].role === 'user') left--
    }
    const dropped = unanswered ? this.dropped.get(thread.id) : undefined
    let asked = unanswered ? (dropped ?? askedAgain(user, this.deps.settings().homeLanguage)) : thread.history[historyAt]
    // Added words that are part of what was sent are put together with the question; a rebuilt one has them already.
    const added = unanswered
      ? dropped
        ? asks.slice(1).map((m) => userContent(m.text, keptCaptures(m.captures), null))
        : []
      : thread.history.slice(historyAt + 1).flatMap((m) => (m.role === 'user' ? [m.content] : []))
    if (added.length && asked.role === 'user') asked = { role: 'user', content: added.reduce(mergeContent, asked.content) }
    return { thread, user, ids: asks.map((m) => m.id), userAt, historyAt, asked, answers }
  }

  /** What Try again or Edit would take back, so the user decides before the answer goes. */
  async rewindPlan(messageId: string): Promise<RewindPlan | null> {
    const turn = this.latestTurn(messageId)
    if (!turn) return null
    return planOf(turn.thread.id, turn.answers, this.deps.ledger(), (id) => this.hooks.jobLive?.(id).catch(() => false) ?? false)
  }

  /**
   * Takes back the latest turn (D-36). Ticked undos run first; then the answer goes from the chat, the history and
   * the saved rows. Try again sends the same question again, byte for byte. Edit removes the question too and
   * hands it back for the box. Nothing runs while the turn is still answering.
   */
  async rewind(messageId: string, undoIds: string[], mode: 'retry' | 'edit', twist?: Twist): Promise<EditDraft | null> {
    const turn = this.latestTurn(messageId)
    if (!turn || (mode === 'retry' && turn.answers.some((a) => a.calc))) return null
    if (this.guiding) this.stopShowing()
    const { thread, user, ids, userAt, historyAt, asked, answers } = turn
    await undoChosen({ deps: this.deps, hooks: this.hooks }, thread.id, answers, new Set(undoIds))
    if (mode === 'edit') for (const id of ids) dropMessage(thread.id, id)
    if (mode === 'edit' && user.text.trim()) this.drafts.set(thread.id, user.text)
    const retry = mode === 'retry'
    thread.messages.length = userAt + (retry ? 1 : 0)
    if (retry) thread.messages[userAt] = user
    thread.history.length = historyAt
    if (retry) thread.history.push(asked)
    this.dropped.delete(thread.id)
    thread.updatedAt = Date.now()
    if (thread.messages.length) this.persist(thread, { messages: thread.messages.length, history: thread.history.length })
    else if (this.deps.settings().rememberChats) void this.deps.chats().delete(thread.id).catch((err) => console.error('Could not remove an emptied chat', err))
    this.show(thread)

    if (mode === 'edit') {
      return { text: user.text, captures: keptCaptures(user.captures), files: (user.files ?? []).map((f) => f.name) }
    }

    const again = againTurn(user, asked, answers, this.deps.settings().homeLanguage, twist)
    const running = (this.queues.get(thread.id) ?? Promise.resolve()).then(() => this.run(thread, again, this.reasoningFor(again)))
    this.queues.set(thread.id, running)
    void running.finally(() => {
      if (this.queues.get(thread.id) === running) this.queues.delete(thread.id)
    })
    return null
  }

  /** Starts a new conversation. The old one stays in Recent chats, and carries on if it's still answering. */
  reset(): void {
    if (this.guiding) this.stopShowing()
    this.thread = newThread()
  }

  /** Reopens a saved chat and shows it. Returns false if it no longer exists. */
  async open(id: string, focusMessageId?: string): Promise<boolean> {
    const turn = this.live.get(id)
    if (turn) {
      this.show(turn.thread, focusMessageId, turn)
      return true
    }
    if (this.thread.id === id) {
      this.show(this.thread, focusMessageId)
      return true
    }
    const saved = await this.deps.chats().get(id)
    if (!saved) return false
    this.show(structuredClone(saved), focusMessageId)
    return true
  }

  /** Opens the chat a look-up started in, at its report if it has arrived, else at its card (D-87). */
  async openWork(threadId: string, jobId: string): Promise<boolean> {
    const thread = this.live.get(threadId)?.thread ?? (this.thread.id === threadId ? this.thread : await this.deps.chats().get(threadId))
    const answers = (thread?.messages ?? []).filter((m): m is Answer => m.role === 'assistant')
    const at = answers.find((m) => m.report?.jobId === jobId) ?? answers.find((m) => m.jobs?.some((j) => j.id === jobId))
    return this.open(threadId, at?.id)
  }

  /** Shows the chat on show again, with its running answer or waiting card: a window that reloaded starts empty. */
  replay(): void {
    const turn = this.live.get(this.thread.id)
    this.show(turn ? turn.thread : this.thread, undefined, turn)
  }

  /**
   * D-90: the brain started again. Shows the chat that was on show; if its answer was under way, the question says so
   * and Try again works. False when it was never saved.
   */
  async interrupted(id: string, line: string | null): Promise<boolean> {
    if (!(await this.open(id))) return false
    const thread = this.thread
    const last = thread.messages.at(-1)
    if (!line || !last) return true
    if (last.role === 'user') thread.messages.push({ id: randomUUID(), role: 'assistant', text: '', tools: [], language: last.language, at: Date.now(), error: line })
    else last.error = line
    // The lost turn was never part of what was sent.
    if (thread.history.at(-1)?.role === 'user') thread.history.pop()
    this.persist(thread, { messages: thread.messages.length - 1, history: thread.history.length })
    this.show(thread)
    return true
  }

  /** Shows a chat that may not be saved, such as a report with "Remember my chats" off. */
  showThread(thread: Thread): void {
    this.show(structuredClone(thread))
  }

  /**
   * D-118: shows a document's own chat and remembers the document is open beside it. `create` starts one, named after
   * the document, for a first question. Returns the chat's id, or null when there's none yet.
   */
  async docChat(docId: string, create: boolean, focus?: string): Promise<string | null> {
    const docs = this.deps.docs?.()
    const doc = docs?.doc(docId)
    if (!docs || !doc) return null
    let id = doc.chatId && (await this.open(doc.chatId)) ? doc.chatId : null
    if (!id && create) {
      this.reset()
      this.thread.title = doc.title
      this.titled.add(this.thread.id)
      id = this.thread.id
      docs.setChat(docId, id)
      this.show(this.thread)
    }
    if (id) this.docAsk.set(id, { id: docId, ...(focus ? { focus } : {}) })
    return id
  }

  private show(thread: Thread, focusMessageId?: string, turn?: LiveTurn): void {
    if (this.guiding && thread.id !== this.thread.id) this.stopShowing()
    this.thread = thread
    const draft = this.drafts.get(thread.id)
    this.emit({
      type: 'load',
      messages: thread.messages,
      focusMessageId,
      ...(draft ? { draft } : {}),
      ...(thread.learn === false ? { learn: false as const } : {}),
      ...(turn ? { streaming: turn.answerId } : {}),
      ...(this.guiding ? { guiding: this.guiding.answerId } : {})
    })
    if (turn?.asking) this.emit({ type: 'confirm', id: turn.answerId, ...turn.asking })
  }

  /** What's typed in the box for the chat on show. Every window hears it, so the other one can pick it up. */
  setDraft(text: string, from?: string): void {
    const id = this.thread.id
    if (text.trim()) this.drafts.set(id, text)
    else this.drafts.delete(id)
    this.emit({ type: 'draft', text, ...(from ? { from } : {}) })
  }

  draftOf(id: string): string | undefined {
    return this.drafts.get(id)
  }

  /** The user deleted this chat (or all of them): stop and never save it again. */
  forget(id: string): void {
    this.forgotten.add(id)
    this.tables.delete(id)
    dropChat(id)
    this.drafts.delete(id)
    this.dropped.delete(id)
    this.stopChat(id)
    if (this.thread.id === id) this.reset()
  }

  /**
   * A look-up's report, added at the end of the chat that asked for it (D-87). It waits for any answer running there,
   * because one history can't take two turns at once, and only appends, so everything already sent stays as it was
   * and the cache holds. False when the chat is gone (deleted, or never saved with "Remember my chats" off).
   */
  async deliverReport(threadId: string, jobId: string, title: string, report: string, language: AnswerLanguage): Promise<boolean> {
    for (;;) {
      if (this.forgotten.has(threadId)) return false
      const running = this.queues.get(threadId)
      if (running) {
        await running.catch(() => {})
        continue
      }
      const thread = this.thread.id === threadId ? this.thread : await this.deps.chats().get(threadId)
      // Something started there, or the chat was opened, while it was being read: look again.
      if (this.queues.has(threadId) || (this.thread.id === threadId && thread !== this.thread)) continue
      if (!thread || this.forgotten.has(threadId)) return false
      const at = Date.now()
      const from = { messages: thread.messages.length, history: thread.history.length }
      const message: Answer = { id: randomUUID(), role: 'assistant', text: report, tools: [], language, at, report: { jobId } }
      thread.messages.push(message)
      // Otty's words, not the user's: the model hears where the report came from if the chat carries on.
      // A report is made of other people's words.
      thread.taint = { private: Boolean(thread.taint?.private), outside: true }
      thread.history.push({ role: 'user', content: `[Otty finished looking into “${withoutUrls(title)}” in the background. Its report follows.]` }, { role: 'assistant', content: report })
      thread.updatedAt = at
      this.tell(thread, { type: 'append', message })
      this.persist(thread, from)
      return true
    }
  }

  /**
   * Saves a turn's rows, if the user keeps chats. Never throws: a failed save (a full disk) shouldn't break the answer.
   * The user is told, and the next save of the chat brings along what this one lost.
   */
  private persist(thread: Thread, from: WriteFrom): void {
    if (!this.deps.settings().rememberChats || this.forgotten.has(thread.id)) return
    this.deps.chats()
      .write(thread, this.unsaved.has(thread.id) ? { messages: 0, history: 0 } : from)
      .then(
        () => {
          this.unsaved.delete(thread.id)
          this.deps.saving?.(true)
        },
        (err) => {
          console.error('Could not save chat', err)
          this.unsaved.add(thread.id)
          this.deps.saving?.(false)
        }
      )
  }

  /** Stops the answer on show. */
  stop(): void {
    this.stopChat(this.thread.id)
  }

  stopChat(id: string, why?: string): void {
    const turn = this.live.get(id)
    if (!turn) return
    turn.stopped = !why
    turn.abort.abort()
    for (const resolve of turn.confirms.values()) resolve(false, why)
    turn.confirms.clear()
    turn.asking = undefined
  }

  /** Stops every answer in progress, for the one stop control. */
  stopAll(): void {
    for (const id of [...this.live.keys()]) this.stopChat(id)
  }

  respondConfirm(id: string, allow: boolean, always = false): void {
    for (const turn of this.live.values()) {
      const resolve = turn.confirms.get(id)
      if (!resolve) continue
      turn.confirms.delete(id)
      turn.asking = undefined
      resolve(allow, undefined, always)
    }
  }

  /** D-110: the time or the steps as the user left them on a waiting card. The tool reads them from the same card. */
  editCard(confirmId: string, edit: { time?: unknown; goal?: unknown }): boolean {
    for (const turn of this.live.values()) {
      const card = turn.asking?.confirmId === confirmId ? turn.asking.card : null
      if (!card) continue
      if (card.plan?.time !== undefined && validTime(edit.time)) card.plan.time = edit.time
      const goal = card.goal && cleanGoal(edit.goal)
      if (goal) card.goal = goal
      return true
    }
    return false
  }

  /** `text` is what the user sees; a quick action swaps in its own prompt for the model. */
  send(
    rawText: string,
    rawCaptures: Capture[],
    app: AppInfo | null,
    opts: Pick<SendOptions, 'language' | 'action' | 'files'> = {}
  ): Promise<void> {
    const { typed: text, captures, hidden, lines: hiddenAt } = hideKeys(rawText, rawCaptures)
    const thread = this.thread
    // D-115: what's sent while an answer is under way joins it. A quick action is a new question, and replaces it.
    const running = this.live.get(thread.id)
    const joining = !opts.action && running && !running.abort.signal.aborted ? running : undefined
    if (!joining) this.stopChat(thread.id, 'you asked something else')
    this.drafts.delete(thread.id)
    if (!joining) this.makeRoom(thread.id)
    const replan = this.interruptGuide(thread)
    const home = this.deps.settings().homeLanguage
    const prepared = takeFiles(opts.files)
    // D-121: a kept thing can hold the web's words, so the chat has read outside words from here on.
    if (prepared.some((p) => p.kept)) thread.taint = { private: true, outside: true }
    const language = resolveLanguage({
      typed: opts.action ? '' : text,
      picked: opts.language,
      action: opts.action,
      selection: capturedText(captures) || undefined,
      fileText: captures.length ? undefined : sampleText(prepared.map((p) => p.doc)),
      home
    })
    if (home && language === home && !this.deps.settings().homeUsed) this.hooks.onHomeUsed?.()
    const prompt = opts.action ? actionPrompt(opts.action, language, home) : text
    const budget = fileBudget(this.deps.profile().contextTokens)
    const fitted = fitFiles(prepared.map((p) => ({ name: p.meta.name, doc: p.doc, image: p.image?.dataUrl })), budget)
    const files = prepared.map((p, i) => ({ ...p.meta, note: fitted[i].note }))
    const userMsg: Extract<ChatMessage, { role: 'user' }> = {
      id: randomUUID(),
      role: 'user',
      text,
      captures,
      app: captures.length ? null : app,
      language,
      at: Date.now(),
      ...(opts.action === 'proofread' ? { action: opts.action } : {}),
      ...(files.length ? { files } : {}),
      ...(hidden ? { hidden } : {}),
      ...(joining || replan ? { joined: true } : {})
    }
    // On the Mac only, for "Otty hid 1 key": never saved, never sent (D-40).
    this.deps.keepHidden(userMsg.id, hiddenAt)
    if (!thread.messages.length) {
      if (!this.titled.has(thread.id)) thread.title = titleFor(text, captures, files[0]?.name)
      const where = captures[0]?.app ?? app
      if (where) thread.app = where.name
    }
    // It sits with the question, before the answer it's changing.
    if (joining) thread.messages.splice(thread.messages.indexOf(joining.answer), 0, userMsg)
    else thread.messages.push(userMsg)
    thread.updatedAt = Date.now()
    this.tell(thread, { type: 'user', ...userMsg })

    fitted.forEach((f, i) => f.long && keep(thread.id, { name: files[i].name, messageId: userMsg.id, pages: f.long }))
    // D-118c: what "Open as a sheet" on a file's card makes the sheet from, in memory like a long file.
    for (const p of prepared) {
      if (p.doc?.kind === 'xlsx') keepSheet(thread.id, p.meta.id, { name: p.meta.name, content: p.doc.sheet })
      else if (p.doc?.kind === 'text' && /\.(csv|tsv)$/i.test(p.meta.name)) keepSheet(thread.id, p.meta.id, { name: p.meta.name, csv: p.doc.text })
    }
    // Let a stopped turn finish cleaning up its own history before this one adds to it.
    const found = [
      ...prepared.flatMap((p) => (p.doc?.kind === 'xlsx' ? p.doc.tables : [])),
      ...tablesIn([
        ...prepared.flatMap((p) => (p.doc?.kind === 'text' ? [{ text: p.doc.text, source: p.meta.name }] : [])),
        ...captures.flatMap((c) => (c.context.kind === 'text' ? [{ text: c.context.text, source: 'the highlighted table' }] : []))
      ])
    ]
    if (found.length) this.tables.set(thread.id, [...found, ...(this.tables.get(thread.id) ?? [])].slice(0, 5))
    const sent = questionWhat({
      files: files.map((f) => f.name),
      highlights: captures.filter((c) => c.context.kind === 'text').length,
      pictures: captures.filter((c) => c.context.kind === 'image').length,
      hidden: hidden + files.reduce((n, f) => n + (f.hidden ?? 0), 0)
    })
    if (joining) {
      const note = [JOINED_NOTE, hiddenNote(hidden), replan?.note].filter(Boolean).join('\n')
      joining.joins.push({
        content: withNote(userContent(prompt, captures, null, fitted), note),
        typed: text,
        outside: [capturedText(captures), ...fitted.map((f) => f.text)].join('\n').trim(),
        brought: captures.length > 0 || files.length > 0,
        sent
      })
      // A card still waiting was about what's being changed, so nothing is done for it.
      for (const resolve of joining.confirms.values()) resolve(false, 'you added something')
      joining.confirms.clear()
      joining.asking = undefined
      this.persist(thread, { messages: thread.messages.indexOf(userMsg), history: thread.history.length })
      joining.arrived()
      return this.queues.get(thread.id) ?? Promise.resolve()
    }
    const turn: Turn = { typed: text, prompt, action: opts.action, captures, app, files: fitted, language, home, hidden, sent, ...(replan ? { note: replan.note } : {}) }
    const queued = (this.queues.get(thread.id) ?? Promise.resolve()).then(() => this.answer(thread, turn))
    this.queues.set(thread.id, queued)
    // Save the question now, so a crash mid-answer keeps it. setImmediate runs after the request has been sent,
    // so the write is never on the way to the first token.
    const at = thread.messages.length - 1
    setImmediate(() => this.persist(thread, { messages: at, history: thread.history.length }))
    return queued.finally(() => {
      if (this.queues.get(thread.id) === queued) this.queues.delete(thread.id)
    })
  }

  /** Stops a guide's pointing when the user speaks up, keeping what's ticked for the model to plan the rest from. */
  private interruptGuide(thread: Thread): Replan | undefined {
    const answerId = this.guiding?.answerId
    const card = answerId ? this.card(answerId, 0)?.card : undefined
    if (!answerId || !card) return this.replans.get(thread.id)
    this.stopShowing()
    const list = (done: boolean) => card.steps.filter((s) => Boolean(s.done) === done).map((s) => `“${withoutUrls(s.text)}”`).join('; ') || 'none'
    const replan = {
      answerId,
      note: `[We’re part way through the steps on your card “${withoutUrls(card.title)}”. Done: ${list(true)}. Still to do: ${list(false)}. If what I say changes what’s left, call show_steps with replaces set, giving only the steps still to do.]`
    }
    this.replans.set(thread.id, replan)
    return replan
  }

  private makeRoom(keep: string): void {
    const others = [...this.live.values()].filter((t) => t.thread.id !== keep && t.thread.id !== this.thread.id)
    if (this.live.size >= MAX_TURNS && others[0]) this.stopChat(others[0].thread.id)
  }

  /** A question that's only a sum is answered right here. Anything else goes to the model. */
  private async answer(thread: Thread, turn: Turn): Promise<void> {
    this.dropped.delete(thread.id)
    const tier = mathTier(turn.typed, turn.captures.length > 0)
    const local = tier === 'expression' && !turn.action && !turn.captures.length && !turn.files.length
    const calc = local ? await instantAnswer(turn.typed).catch(() => null) : null
    if (calc) return this.answerLocally(thread, turn, calc)
    return this.run(thread, turn, this.reasoningFor(turn))
  }

  /** Saved like any answer, so the next question can follow on from it. No request, so it works offline. */
  private answerLocally(thread: Thread, turn: Turn, calc: NonNullable<Answer['calc']>): void {
    const id = randomUUID()
    const text = `**${calc.result}**`
    const answer: Answer = { id, role: 'assistant', text, tools: [], calc, language: turn.language, at: Date.now() }
    const answerAt = thread.messages.push(answer) - 1
    const turnStart = thread.history.length
    thread.history.push({ role: 'user', content: withNote(turn.typed, turnNote(turn.language, turn.home)) })
    thread.history.push({ role: 'assistant', content: `${calc.expression} = ${calc.result}` })
    this.tell(thread, { type: 'start', id, language: turn.language })
    this.tell(thread, { type: 'calc', id, ...calc })
    this.noticeHabits(thread, turn, answer)
    this.tell(thread, { type: 'done', id })
    thread.updatedAt = Date.now()
    this.persist(thread, { messages: answerAt, history: turnStart })
  }

  /** Adds a Noted line to an answer. */
  private note(thread: Thread, answer: Answer, note: MemoryNote): void {
    answer.memories = [...(answer.memories ?? []), note]
    this.tell(thread, { type: 'memory', id: answer.id, note })
  }

  /** Counts this question towards the user's habits. A habit that's new gets shown, like anything else Otty learns. */
  private noticeHabits(thread: Thread, turn: Turn, answer: Answer): void {
    if (!this.learns(thread)) return
    const app = (turn.captures[0]?.app ?? turn.app)?.name ?? null
    const fresh = safely([], () => observe(this.deps.memory(), { app, language: turn.language, action: turn.action, typed: turn.typed }))
    for (const m of fresh) {
      this.note(thread, answer, { memoryId: m.id, text: m.text, action: 'added' })
      this.hooks.onSpoken?.(thread.id, habitLine(m.text))
    }
  }

  /** "Think deeper" means always think. Otherwise only a real problem is worth the wait. */
  private reasoningFor(turn: Turn): 'normal' | undefined {
    return isHard(turn) && !this.deps.settings().thinking ? 'normal' : undefined
  }

  private async run(thread: Thread, turn: Turn, reasoning?: 'normal'): Promise<void> {
    const { prompt: text, captures, app, files, language, home, resend } = turn
    count('questions')
    denDid('question')
    if (captures.some((c) => c.context.kind === 'text')) denDid('highlight')
    if (captures.some((c) => c.context.kind === 'image')) denDid('snip')
    if (files?.length) denDid('file')
    const id = randomUUID()
    const cause = happened({ kind: 'asked', runKind: 'chat', runId: id, chatId: thread.id, detail: '' })
    const abort = new AbortController()
    const history = thread.history
    const answer: Answer = {
      id,
      role: 'assistant',
      text: '',
      tools: [],
      language,
      at: Date.now()
    }
    const answerAt = thread.messages.push(answer) - 1
    const record: NonNullable<ToolContext['record']> = { because: { chatId: thread.id, messageId: id } }
    const live: LiveTurn = { thread, answerId: id, answer, abort, confirms: new Map(), record, joins: [], arrived: () => {} }
    this.live.set(thread.id, live)
    this.hooks.onTurn?.(false)
    let finished = false
    // Set when the history was shortened to fit (D-78); its stored rows are then rewritten from the start.
    let roomed = false

    // reasoning_content is only meaningful within the turn that produced it.
    for (const m of history) if (m.role === 'assistant') delete m.reasoning_content
    // A retry's question is already the last message, so the turn starts there.
    const turnStart = resend ? history.length - 1 : history.length
    let used = resend?.used ?? []
    // D-118: the document this chat is about goes with the question.
    const docs = this.deps.docs?.()
    const doc = docs ? safely(null, () => docTurn(docs, thread.id, this.docAsk.get(thread.id))) : null
    let knows: Knowhow[] = []
    if (!resend) {
      // Saved as sent: nothing already sent may change, or DeepSeek's cache misses from that point on.
      const from = captures[0]?.app ?? app
      const where = from?.name ?? null
      const memory = memoryNote(this.deps.settings().learn ? this.deps.memory() : null, [turn.typed, capturedText(captures)].join(' '), where, history)
      used = memory.used
      const stepNotes = this.stepNotes.get(thread.id) ?? []
      this.stepNotes.delete(thread.id)
      const hints = turn.action ? [] : turnHints({ typed: turn.typed, picture: captures.some((c) => c.context.kind === 'image'), app: where, version: from?.version, web: this.deps.profile().web !== 'off', learn: this.learns(thread), table: this.chatTables(thread.id).length > 0 })
      // D-117: pages the answer can point to.
      const cite = files.some((f) => f.pages) ? '[When you use something from an attached file, cite its page like (p. 12).]' : ''
      const slips = turn.action === 'proofread' && this.learns(thread) ? safely('', () => slipNote(this.deps.slips?.() ?? new MemorySlips(), capturedText(captures))) : ''
      const store = this.deps.settings().learn && where && HOW_TO.test(turn.typed) ? this.deps.knowhow?.() : undefined
      if (store) knows = safely([], () => bestKnowhow(store.forApp(where!), turn.typed))
      const note = [turnNote(language, home), cite, memory.note, slips, hiddenNote(turn.hidden), ...hints, ...stepNotes, knows.length ? knowhowNote(knows, where!) : '', turn.note, doc?.note].filter(Boolean).join('\n')
      history.push({ role: 'user', content: withNote(userContent(text, captures, app, files), note) })
    }
    if (used.length) record.because.memories = used.map((u) => u.memoryId)
    const system = systemPrompt(home, this.deps.profile().web !== 'off', Boolean(this.deps.settings().learn))
    this.tell(thread, { type: 'start', id, language })
    if (used.length) {
      answer.used = used
      this.tell(thread, { type: 'memory-used', id, used })
    }
    // Habits were counted the first time.
    if (!resend) this.noticeHabits(thread, turn, answer)
    if (!resend && this.learns(thread)) this.hooks.onAsked?.(turn.typed, turn.action)

    // What came in from outside this turn, so that nothing in it can become a memory.
    const outside = resend ? resend.outside : [capturedText(captures), ...files.map((f) => f.text), doc?.content ?? ''].join('\n')
    const heard: LearnTurn = {
      typed: turn.typed,
      outside,
      hadOutside: captures.length > 0 || files.length > 0 || Boolean(doc) || Boolean(resend && outside.trim())
    }
    const place = { chatId: thread.id, messageId: id, inferred: 0 }
    const learning = (act: () => ReturnType<typeof remember>) => {
      if (!this.learns(thread)) return { result: 'Not saved: the user turned learning off for this chat. Don’t say it was saved.', status: 'denied' as const }
      const { outcome, note } = safely({ outcome: { result: 'That didn’t work.', status: 'error' as const } }, act)
      if (!note) return outcome
      this.note(thread, answer, note)
      if (note.action !== 'forgotten')
        safely(undefined, () => {
          const actions = this.deps.ledger()?.forAnswers(thread.id, [id]).filter((r) => r.status === 'done' && r.tool !== 'remember' && r.tool !== 'forget').map((r) => r.id) ?? []
          this.deps.memory().setBecause(note.memoryId, { ...record.because, ...(actions.length ? { actions } : {}) })
        })
      return { ...outcome, undo: { ref: String(note.memoryId), label: UNDO_NOTE[note.action](note.text) } }
    }

    // D-41: the user's own data is in this turn's context: a capture or file in this chat, or a memory that matched.
    // D-106: the chat keeps what it has read, so each turn starts with it.
    const taint: RunTaint = {
      private: Boolean(thread.taint?.private) || used.length > 0 || Boolean(doc) || thread.messages.some((m) => m.role === 'user' && (m.captures.length > 0 || Boolean(m.files?.length))),
      // D-113: know-how's labels were read off a screen.
      outside: Boolean(thread.taint?.outside) || knows.length > 0
    }

    // The card offers “Always for this site” by what this turn has read, not the whole chat (D-106), or it never would.
    let readOutside = false
    let readPages = false
    const offers = { cause, confirm: (card: ConfirmCard) => this.askConfirm(live, card), hooks: this.hooks, tell: (e: ChatEvent) => this.tell(thread, e) }
    try {
      const sent = { kind: 'question' as const, chatId: thread.id, group: id, what: turn.sent }
      // D-54: the user's own tools that are on, fixed for this turn.
      const allowed = new Set([...CHAT_TOOLS, ...ownToolNames()])
      // D-119: offered once the chat has a table.
      if (!this.chatTables(thread.id).length) allowed.delete('run_data')
      if (!this.deps.features) allowed.delete('build_feature')
      await runLoop({
        provider: () => this.deps.provider(sent, { hard: isHard(turn) }),
        system,
        history,
        tools: () => toolDefs(allowed, currentSetup(hasFiles(thread.id))),
        context: {
          allowed,
          taint,
          cause: { chatId: thread.id, answerId: id, cause },
          record,
          sent: { chatId: thread.id, group: id },
          confirm: (card, url) => this.askConfirm(live, card, grantFor(card.kind === 'read' ? 'read_page' : card.kind === 'open' ? 'open_url' : '', url, taint), !readOutside),
          granted: (tool, host) => {
            const has = this.deps.grants?.has(tool, host) ?? false
            if (has) record.agreed = { how: 'grant', at: this.deps.grants?.since?.(tool, host) ?? Date.now(), words: t('You said always for {site}', { site: host }) }
            return has
          },
          ownWords: (words) => onlyOwnWords(words, thread.messages.flatMap((m) => (m.role === 'user' ? [m.text] : [])).join('\n')),
          knownUrl: (url) => isKnownUrl(url, history),
          mac: this.deps.mac,
          app: captures[0]?.app ?? app,
          showSteps: (args) => this.showSteps(thread, answer, args, captures[0]?.app ?? app, knows),
          routines: {
            use: (name) => this.useRoutine(thread, answer, name),
            watch: async () => {
              if (!this.hooks.onTeach) return { result: 'Otty can’t watch here.', status: 'error' }
              if (!(await this.askConfirm(live, teachCard()))) return declined
              return this.hooks.onTeach()
                ? { result: 'Otty is watching now. The user presses Done when they’ve finished, and checks the steps before anything is saved.', status: 'done' }
                : { result: 'Otty couldn’t start watching just now, maybe because it’s paused.', status: 'error' }
            }
          },
          makeChart: (args) => this.makeChart(thread, answer, args),
          readFile: (args) => {
            const read = readKept(thread.id, textArg(args, 'file'), textArg(args, 'pages'), textArg(args, 'find'))
            return { result: read.text, status: read.found ? 'done' : 'error' }
          },
          runData: dataRunner(
            () => this.chatTables(thread.id),
            (worked) => {
              answer.worked = [...(answer.worked ?? []), worked].slice(-3)
              this.tell(thread, { type: 'worked', id, worked })
            }
          ),
          recall: this.deps.recall && ((question, between) => this.deps.recall!(question, { ...between, limit: 6, exclude: thread.id })),
          ...(this.deps.pictures
            ? {
                pictureService: () => pictureService(this.deps.pictures!, this.deps.profile().web === 'off'),
                makePicture: (args) =>
                  makePicture(
                    {
                      pictures: this.deps.pictures!,
                      offline: this.deps.profile().web === 'off',
                      chatId: thread.id,
                      answer,
                      signal: abort.signal,
                      show: (picture) => this.tell(thread, { type: 'picture', id, picture })
                    },
                    args
                  )
              }
            : {}),
          ...(this.deps.features
            ? {
                buildFeature: (args: Record<string, unknown>) =>
                  buildForChat(
                    {
                      store: this.deps.features!(),
                      thread,
                      answer,
                      typed: heard.typed,
                      outside: taint.outside || heard.hadOutside,
                      provider: this.deps.provider({ kind: 'feature', chatId: thread.id, group: id, what: '' }, { hard: true }),
                      signal: abort.signal,
                      tell: offers.tell
                    },
                    args
                  )
              }
            : {}),
          startJob: (args) => offerJob(offers, thread, answer, args, language),
          scheduleJob: (args) => offerJob(offers, thread, answer, args, language, true),
          askFolder: (name) => askFolder((card) => this.askConfirm(live, card), name),
          ...(this.deps.fileChanges
            ? {
                changeFiles: (args: Record<string, unknown>) =>
                  changeFiles({ confirm: (card) => this.askConfirm(live, card), disk: disk(this.deps.fileChanges!(), this.deps.mac), docs, chatId: thread.id, answerId: id }, args)
              }
            : {}),
          planEvent: (args) => planEvent((card) => this.askConfirm(live, card), this.deps.eventStore(), thread, answer, args),
          ...(this.hooks.plans
            ? {
                plans: planTools({
                  plans: this.hooks.plans,
                  confirm: offers.confirm,
                  taint,
                  chatId: thread.id,
                  history: thread.history,
                  receipt: (receipt) => {
                    const at = (answer.receipts = [...(answer.receipts ?? []), receipt]).length - 1
                    this.tell(thread, { type: 'receipt', id, at, receipt })
                  }
                })
              }
            : {}),
          ...(docs ? { editDocument: (args: Record<string, unknown>) => editDocument({ store: docs, thread, answer, tell: offers.tell, seen: doc, tables: this.chatTables(thread.id), known: () => this.knownNumbers(thread) }, args) } : {}),
          learn: {
            remember: (args) => learning(() => remember(this.deps.memory(), args, heard, place)),
            forget: (args) => learning(() => forgetMemory(this.deps.memory(), args, heard))
          }
        },
        maxRounds: MAX_TOOL_ROUNDS,
        signal: abort.signal,
        reasoning,
        join: {
          waiting: () => live.joins.length > 0,
          listen: (arrived) => (live.arrived = arrived),
          take: () =>
            live.joins.splice(0).map((j) => {
              // The user's typed words, like any question's, for what may be remembered.
              heard.typed += `\n${j.typed}`
              if (j.brought) {
                heard.hadOutside = true
                heard.outside += `\n${j.outside}`
                taint.private = true
                sent.what = `${sent.what}, ${j.sent}`
              }
              if (answer.text) {
                answer.text += '\n\n'
                this.tell(thread, { type: 'delta', id, text: '\n\n' })
              }
              return j.content
            })
        },
        onRoom: () => {
          roomed = true
          const chip = { callId: `room-${Date.now()}`, label: t('Made room in this chat'), icon: 'compress', status: 'done' as const }
          answer.tools = [...answer.tools, chip]
          this.tell(thread, { type: 'tool', id, ...chip })
        },
        onEvent: (e) => {
          if (e.type === 'usage') spent(id, this.deps.settings().model, e.usage)
          if (e.type === 'text') {
            answer.text += e.text
            this.tell(thread, { type: 'delta', id, text: e.text })
          }
          if (e.type === 'tool-result') {
            const line = spokenLine(e.name, e.outcome)
            if (line) this.hooks.onSpoken?.(thread.id, line)
          }
          if (e.type === 'tool-result' && isLasting(e.name) && e.outcome.status === 'done') answer.lasting = [...(answer.lasting ?? []), e.outcome.result.slice(0, 160)]
          if (e.type === 'tool-result' && e.name === 'read_page' && e.outcome.status === 'done') readPages = true
          if (e.type === 'tool-result' && e.outcome.status === 'done') {
            // D-121: whether this answer could be looked up again by a background look-up.
            if (safetyOf(e.name)?.reads === 'private') answer.looked = 'private'
            else if (safetyOf(e.name)?.reads === 'public') answer.looked ??= 'web'
          }
          if (e.type === 'tool-result' && live.undoable) this.receiptUndo(live, e.outcome)
          if (e.type === 'tool-result' && isOutside(e.name)) {
            readOutside = true
            heard.hadOutside = true
            heard.outside += `\n${e.outcome.result}`
          }
          if (e.type === 'search') {
            answer.looked ??= 'web'
            record.because.looked = [...new Set([...(record.because.looked ?? []), 'search_web'])]
            readOutside = true
            heard.hadOutside = true
            const chip = { callId: `${id}-search-${e.round}`, label: t('Searching the web'), icon: 'search' }
            if (e.status === 'done') answer.tools = [...answer.tools.filter((t) => t.callId !== chip.callId), { ...chip, status: 'done' }]
            this.tell(thread, { type: 'tool', id, ...chip, status: e.status })
          }
          if (e.type === 'tool') {
            const { type: _type, ...chip } = e
            if (chip.status !== 'running') answer.tools = [...answer.tools.filter((t) => t.callId !== chip.callId), chip]
            this.tell(thread, { type: 'tool', id, ...chip })
          }
        }
      })
      // ROADMAP 1.8: an answer from pages has its sums worked through again, by code.
      const mismatch = readPages ? answerMismatch(answer.text) : undefined
      if (mismatch) {
        answer.mismatch = mismatch
        this.tell(thread, { type: 'mismatch', id, note: mismatch })
      }
      this.tell(thread, { type: 'done', id })
      finished = true
    } catch (err) {
      // Drop the unfinished turn so a dangling tool call can't break the next request.
      if (!this.forgotten.has(thread.id)) this.dropped.set(thread.id, history[turnStart])
      history.length = turnStart
      if ((err as Error).name === 'AbortError') {
        if (live.stopped) answer.stopped = true
        this.tell(thread, { type: 'done', id, ...(live.stopped ? { stopped: true as const } : {}) })
      } else {
        const message = err instanceof FriendlyError ? err.message : t('Something unexpected happened. Try again.')
        const kind = err instanceof FriendlyError ? err.kind : 'other'
        if (!(err instanceof FriendlyError)) console.error(err)
        answer.error = message
        if (kind !== 'other') answer.errorKind = kind
        this.tell(thread, { type: 'error', id, message, kind })
      }
    } finally {
      // Stopped while painting: there's no picture, so there's no card for one.
      if (answer.pictures?.some((p) => p.state === 'making')) answer.pictures = answer.pictures.filter((p) => p.state !== 'making')
      if (this.live.get(thread.id) === live) this.live.delete(thread.id)
      this.hooks.onTurn?.(finished && thread.id !== this.thread.id)
      if (taint.private || taint.outside) thread.taint = { ...taint }
      thread.updatedAt = Date.now()
      // Only this turn's rows: the cost doesn't grow with the length of the chat.
      this.persist(thread, { messages: answerAt, history: roomed ? 0 : turnStart })
      void this.deps.pruneChats().catch((err) => console.error('Could not forget old chats', err))
      if (finished) this.afterAnswer(thread, answer, answerAt === 1)
      const replan = this.replans.get(thread.id)
      this.replans.delete(thread.id)
      // The guide carries on with what's left, if the user is still looking at this chat.
      if (replan && finished && thread.id === this.thread.id) void this.guideMe(replan.answerId)
    }
  }

  /** Background work once an answer is complete. None of it touches the chat's history. */
  private afterAnswer(thread: Thread, answer: Answer, first: boolean): void {
    // Past the month's limit, explanations are fetched when tapped, not ahead of time.
    if (!this.hooks.overCap?.()) for (const term of termsToWarm(answer.text)) void explainTerm(term, answer.text, answer.language ?? 'en')
    if (first && !this.titled.has(thread.id)) void this.writeTitle(thread, answer.text)
  }

  /** The instant title stays if this fails. `thread` is the chat the turn ran on, which may not be the current one. */
  private async writeTitle(thread: Thread, answer: string): Promise<void> {
    if (!this.deps.settings().rememberChats) return
    const asked = thread.messages[0]
    if (asked?.role !== 'user') return
    try {
      const question = [asked.text, capturedText(asked.captures)].filter(Boolean).join('\n')
      const { text } = await this.deps.provider({ kind: 'title', chatId: thread.id }).complete({ messages: [{ role: 'user', content: titlePrompt(question, answer) }], maxTokens: 24, reasoning: 'least' })
      const title = cleanTitle(text)
      if (!title) return
      thread.title = title
      this.persist(thread, { messages: thread.messages.length, history: thread.history.length })
    } catch {
      /* the instant title is fine */
    }
  }

  /** Sites allowed once since Otty opened, by tool: the next card offers "Always for this site", once. */
  private sites = new Map<string, 'yes' | 'offered'>()

  /** Shows a card and waits. However it ends, it leaves a receipt in the answer, saved with the turn (D-60). */
  private askConfirm(turn: LiveTurn, asked: ConfirmCard, grant: Omit<Grant, 'at'> | null = null, mayOffer = false): Promise<boolean> {
    const confirmId = randomUUID()
    const site = grant && `${grant.tool} ${grant.host}`
    const card: ConfirmCard = site && mayOffer && this.deps.grants && this.sites.get(site) === 'yes' ? { ...asked, always: true } : asked
    if (site && card.always) this.sites.set(site, 'offered')
    return new Promise((resolve) => {
      turn.confirms.set(confirmId, (allowed, why, always) => {
        const keep = allowed && always && card.always && grant
        if (keep) this.deps.grants?.add(keep.tool, keep.host)
        if (site && allowed && !this.sites.has(site)) this.sites.set(site, 'yes')
        if (allowed && turn.record) turn.record.agreed = { how: 'card', at: Date.now(), words: t('You pressed {button}', { button: card.yes }) }
        const receipt = receiptFor(card, allowed, keep ? 'always from now on' : why)
        const at = (turn.answer.receipts = [...(turn.answer.receipts ?? []), receipt]).length - 1
        const kind = card.kind === 'write' ? 'link' : card.kind === 'reminder' || card.kind === 'job' || card.kind === 'event' || card.kind === 'files' || card.kind === 'recipe' ? card.kind : card.kind === 'goal' || card.kind === 'goal-change' ? 'goal' : null
        turn.undoable = allowed && kind ? { at, kind, open: card.mail } : undefined
        this.tell(turn.thread, { type: 'receipt', id: turn.answerId, at, receipt })
        resolve(allowed)
      })
      turn.asking = { confirmId, card }
      this.tell(turn.thread, { type: 'confirm', id: turn.answerId, confirmId, card })
    })
  }

  /** The tool a card allowed has run: its Undo, if it has one, goes on the receipt. */
  private receiptUndo(turn: LiveTurn, outcome: ToolOutcome): void {
    const { at, kind, open } = turn.undoable!
    turn.undoable = undefined
    const receipt = turn.answer.receipts?.[at]
    if (!receipt || outcome.status !== 'done' || !(outcome.undo || open)) return
    if (outcome.undo) receipt.undo = { kind, ...outcome.undo }
    if (open) receipt.open = open
    this.tell(turn.thread, { type: 'receipt', id: turn.answerId, at, receipt })
  }

  /**
   * Takes back a reminder, look-up, event, document, change through a connection, file changes, recipe or goal. False when it
   * couldn't; `say` gets the words for what was left alone, such as something changed since.
   */
  private async takeBack(kind: 'reminder' | 'job' | 'event' | 'doc' | 'link' | 'files' | 'recipe' | 'goal', ref: string, say: (line: string) => void = () => {}): Promise<boolean> {
    if (kind === 'link') {
      try {
        const back = await undoLink(ref)
        if (back !== true) say(back)
        return back === true
      } catch (err) {
        console.error('Could not undo a change', (err as Error).name)
        return false
      }
    }
    if (kind === 'files') {
      if (!this.deps.fileChanges) return false
      const { ok, said } = await undoFiles(disk(this.deps.fileChanges(), this.deps.mac), ref)
      if (said) say(said)
      return ok
    }
    if (kind === 'recipe' || kind === 'goal') return this.hooks.plans ? undoPlan(this.hooks.plans, kind, ref) : false
    if (kind === 'doc') {
      const docs = this.deps.docs?.()
      return docs ? undoDocument(docs, ref) : false
    }
    if (kind === 'event') return this.deps.eventStore().remove(ref)
    try {
      if (kind === 'job') await this.hooks.withdrawJob?.(ref)
      else await this.deps.mac.unremind(ref)
      return true
    } catch (err) {
      console.error('Could not undo a change', err)
      return false
    }
  }

  /** Undo on a receipt in the chat on show: removes the reminder, or stops the look. */
  async undoReceipt(answerId: string, at: number): Promise<boolean> {
    const thread = this.thread
    const index = thread.messages.findIndex((m) => m.id === answerId)
    const answer = thread.messages[index]
    const receipt = answer?.role === 'assistant' ? answer.receipts?.[at] : undefined
    if (!receipt?.undo || receipt.undone) return false
    const { kind, ref } = receipt.undo
    let said = ''
    const ok = await this.takeBack(kind, ref, (line) => (said = line))
    if (!ok && !said) return false
    if (ok) {
      this.deps.ledger()?.markUndone(thread.id, kind, ref)
      receipt.undone = true
    }
    // D-109: what couldn't be put back is said on the line itself.
    if (said) receipt.why = said
    this.persist(thread, { messages: index, history: thread.history.length })
    this.emit({ type: 'receipt', id: answerId, at, receipt })
    return true
  }

  /** Open Mail on a draft's receipt (D-108): main looks up which mail; the window only says which receipt. */
  async openReceipt(answerId: string, at: number): Promise<boolean> {
    const answer = this.thread.messages.find((m) => m.id === answerId)
    const app = answer?.role === 'assistant' ? answer.receipts?.[at]?.open : undefined
    if (!app) return false
    try {
      if (app === 'applemail') await appleMailOpen()
      else await this.deps.mac.open(app === 'gmail' ? 'https://mail.google.com/mail/u/0/#drafts' : 'https://outlook.office.com/mail/drafts')
      return true
    } catch (err) {
      console.error('Could not open Mail', (err as Error).name)
      return false
    }
  }

  /**
   * Undo from the Logbook (D-63): the change a ledger row names, taken back the same way its receipt or Noted line
   * would, and that line marked too, so the chat and the Logbook agree. False when it can't be undone.
   */
  async undoChange(rowId: number, tell: (left: string) => void = () => {}): Promise<boolean> {
    const ledger = this.deps.ledger()
    const row = ledger?.get(rowId)
    if (!row || !canUndo(row) || !row.chatId || !row.ref) return false
    const { chatId, ref } = row
    const thread = this.live.get(chatId)?.thread ?? (this.thread.id === chatId ? this.thread : await this.deps.chats().get(chatId))
    const index = thread?.messages.findIndex((m) => m.id === row.answerId) ?? -1
    const answer = thread?.messages[index]
    if (row.undo === 'memory') {
      const note = answer?.role === 'assistant' ? answer.memories?.find((n) => String(n.memoryId) === ref && !n.undone) : undefined
      if (!thread || !note || answer?.role !== 'assistant') return false
      const undone = safely(note, () => undo(this.deps.memory(), note))
      if (!undone.undone) return false
      answer.memories = answer.memories!.map((n) => (n === note ? undone : n))
      ledger!.markUndone(chatId, 'memory', ref)
      this.persist(thread, { messages: index, history: thread.history.length })
      this.tell(thread, { type: 'memory', id: answer.id, note: undone })
      return true
    }
    if (row.undo === 'none') return false
    let said = ''
    const ok = await this.takeBack(row.undo, ref, (line) => (said = line))
    if (said) tell(said)
    // D-109: what couldn't be put back is added to the row's own words.
    if (said && !row.summary.includes(said)) ledger!.finish(row.id, { status: 'done', summary: `${said} · ${row.summary}` })
    if (!ok) return false
    ledger!.markUndone(chatId, row.undo, ref)
    this.hooks.onUndone?.(`${row.undo}:${ref}`)
    const at = answer?.role === 'assistant' ? (answer.receipts?.findIndex((r) => r.undo?.ref === ref && !r.undone) ?? -1) : -1
    if (thread && answer?.role === 'assistant' && at >= 0) {
      const receipt = { ...answer.receipts![at], undone: true, ...(said ? { why: said } : {}) }
      answer.receipts![at] = receipt
      this.persist(thread, { messages: index, history: thread.history.length })
      this.tell(thread, { type: 'receipt', id: answer.id, at, receipt })
    }
    return true
  }

  /** The chat's tables: attached and highlighted ones, then the sheets that belong to it (D-118c). */
  private chatTables(id: string): Table[] {
    const docs = this.deps.docs?.()
    const sheets = safely([], () =>
      (docs?.list() ?? []).filter((d) => d.chatId === id && d.kind === 'sheet').flatMap((d) => sheetTables(d.title, docs!.get(d.id)?.body ?? ''))
    )
    return [...(this.tables.get(id) ?? []), ...sheets].slice(0, 8)
  }

  /** Numbers the user gave: what they sent, what tools brought back, their tables. Never the model's own words. */
  private knownNumbers(thread: Thread): Set<number> {
    const known = new Set<number>()
    // edit_document's own result and the sheet in the turn's note hold the model's numbers, so they don't count.
    const own = new Set(thread.history.flatMap((m) => (m.role === 'assistant' ? (m.tool_calls ?? []).filter((c) => c.function.name === 'edit_document').map((c) => c.id) : [])))
    for (const m of thread.history)
      if (m.role === 'user' || (m.role === 'tool' && !own.has(m.tool_call_id))) numbersIn(contentText(m.content).replace(/\n\[Document\]\n[^]*?\n\[End of document\]/g, ''), known)
    for (const table of this.chatTables(thread.id)) for (const row of table.rows) for (const cell of row) numbersIn(cell, known)
    return known
  }

  /** A chart of the user's own table. Code adds it up; the model only said what to chart (D-35). */
  private makeChart(thread: Thread, answer: Answer, args: Record<string, unknown>): ToolOutcome {
    const tables = this.chatTables(thread.id)
    if (!tables.length) return { result: 'There’s no table in this chat that Otty can read. Ask the user to attach the CSV or highlight the table again.', status: 'error' }
    const named = typeof args.source === 'string' ? tables.find((t) => t.source.toLowerCase() === String(args.source).trim().toLowerCase()) : undefined
    const built = buildChart(named ?? tables[0], args)
    if (typeof built === 'string') return { result: built, status: 'error' }
    answer.charts = [...(answer.charts ?? []), built.card].slice(-3)
    this.tell(thread, { type: 'chart', id: answer.id, chart: built.card })
    return { result: built.result, status: 'done' }
  }

  /** The card under an answer. `replaces` puts right the chat's last one, after the user got stuck. */
  private showSteps(thread: Thread, answer: Answer, args: Record<string, unknown>, app: AppInfo | null, knows: Knowhow[] = []): ToolOutcome {
    const earlier = [...thread.messages].reverse().find((m): m is Answer => m.role === 'assistant' && !!m.steps)
    const where: StepApp | null = app ? { name: app.name, bundleId: app.bundleId, pid: app.pid, ...(app.version ? { version: app.version } : {}) } : (earlier?.steps?.app ?? null)
    const card = stepCard(args, where)
    if (!card) return { result: 'There were no steps to show.', status: 'error' }
    for (const step of card.steps) if (step.action && isRisky(step.action)) step.risky = true
    // Where the steps came from, when it isn't just what the model knows.
    const used = knows.find((k) => k.steps.some((s) => s.target && card.steps.some((c) => c.target?.label === s.target)))
    const page = used ? null : pageRead(thread, answer)
    if (used) card.from = { kind: 'knowhow', app: used.app, version: used.version, ...(where?.version && where.version !== used.version ? { now: where.version } : {}) }
    else if (page) card.from = { kind: 'page', url: page }
    const replan = this.replans.get(thread.id)
    const guided = replan && thread.messages.find((m): m is Answer => m.id === replan.answerId && m.role === 'assistant')
    const target = guided || (args.replaces && earlier ? earlier : answer)
    // Steps already ticked stay; the new ones are what's left (D-115).
    const done = target.steps && (guided || args.replaces) ? target.steps.steps.filter((s) => s.done) : []
    card.steps = [...done, ...card.steps.filter((s) => !done.some((d) => d.text === s.text))]
    target.steps = card
    this.tell(thread, { type: 'steps', id: target.id, card })
    if (target !== answer) this.persist(thread, { messages: thread.messages.indexOf(target), history: thread.history.length })
    return { result: 'Shown to the user.', status: 'done' }
  }

  /**
   * The fixed text of a proofread was copied: the changes taken become pairs to remember. The answer is looked up here,
   * so a window can't plant words. `kept` are the changes left as they were.
   */
  learnSlips(answerId: string, kept: number[]): void {
    const thread = this.thread
    const at = thread.messages.findIndex((m) => m.id === answerId)
    const answer = thread.messages[at]
    const asked = thread.messages[at - 1]
    const store = this.deps.slips?.()
    if (!store || !this.learns(thread) || answer?.role !== 'assistant' || answer.learned || asked?.role !== 'user' || asked.action !== 'proofread') return
    const source = capturedText(asked.captures)
    const fixed = answer.text.match(/^```fixed\n([\s\S]*?)\n?```$/m)?.[1]
    if (!source || fixed === undefined) return
    safely(undefined, () => {
      for (const pair of pairsFrom(source, fixed, new Set(kept))) store.add(slipLang(source), pair)
    })
    answer.learned = true
    this.persist(thread, { messages: at, history: thread.history.length })
  }

  /** The chat on show, for saving a word that was looked up in it. */
  get shown(): { messages: ChatMessage[]; app: string } {
    return { messages: this.thread.messages, app: this.thread.app ?? '' }
  }

  /** A picture from any answer of the chat on show, for a page that names it. */
  pictureAnywhere(pictureId: string): PictureData | null {
    const answer = this.thread.messages.find((m) => m.role === 'assistant' && m.pictures?.some((p) => p.id === pictureId))
    return answer ? this.pictureAt(answer.id, pictureId) : null
  }

  /** A made picture in an answer of the chat on show (D-120). */
  pictureAt(answerId: string, pictureId: string): PictureData | null {
    const answer = this.thread.messages.find((m) => m.id === answerId)
    if (answer?.role !== 'assistant' || !answer.pictures?.some((p) => p.id === pictureId && p.state === 'ready')) return null
    const held = this.deps.pictures?.shelf.get(this.thread.id, pictureId)
    return held ? { src: `data:${held.mime};base64,${held.data}`, by: held.by, width: held.width, height: held.height } : null
  }

  /** A Pebble in an answer of the chat on show (charts, then drawings), for Keep. */
  pebbleAt(answerId: string, index: number): { chatId: string; title: string; updatedAt: number; pebble: Pebble; ask?: string } | null {
    const answer = this.thread.messages.find((m) => m.id === answerId)
    const pebble = answer?.role === 'assistant' ? pebblesOf(answer)[index] : undefined
    if (!pebble || answer?.role !== 'assistant') return null
    // D-121: only a question asked of the web alone, with nothing of the user's attached, can be asked again.
    const question = this.thread.messages[this.thread.messages.indexOf(answer) - 1]
    const ask = answer.looked === 'web' && question?.role === 'user' && !question.captures.length && !question.files?.length ? question.text : ''
    return { chatId: this.thread.id, title: this.thread.title, updatedAt: this.thread.updatedAt, pebble, ...(ask ? { ask } : {}) }
  }

  private card(answerId: string, index: number): { at: number; card: StepCard } | null {
    const at = this.thread.messages.findIndex((m) => m.id === answerId)
    const answer = this.thread.messages[at]
    return answer?.role === 'assistant' && answer.steps?.steps[index] ? { at, card: answer.steps } : null
  }

  private saveCard(answerId: string, at: number, card: StepCard): void {
    this.persist(this.thread, { messages: at, history: this.thread.history.length })
    this.emit({ type: 'steps', id: answerId, card })
    if (this.guiding?.answerId === answerId) this.guiding.changed()
  }

  /** D-94: which Show me is pointing. A new one, or Stop, makes the last one let go. */
  private pointing = 0
  /** The control the paw is on, the only one Press it for me can press. */
  private pointed: { answerId: string; index: number; on: FoundTarget } | null = null

  /**
   * Show me (D-94): Otty's paw points at the step's control in its app. The step is looked up here, so only a
   * target on the card is pointed at, and nothing is clicked or typed. When there's nothing to point at, the step
   * says why.
   */
  async showStep(answerId: string, index: number): Promise<PressOffer> {
    const found = this.card(answerId, index)
    const step = found?.card.steps[index]
    if (!found || !step?.target) return null
    this.stopShowing()
    const token = ++this.pointing
    this.pointed = null
    const { on, note, window } = await this.pointAt(step, found.card)
    if (token !== this.pointing) return null
    this.noteStep(answerId, index, note)
    if (!on && window && this.mayLook(window)) return this.offerLook(answerId, index, window)
    if (on) this.tickWhenUsed(answerId, index, step.target, on, token)
    if (!on?.press || step.you || !this.deps.mac.press) return null
    this.pointed = { answerId, index, on }
    return riskyTarget(step.target, on) ? 'ask' : 'press'
  }

  /** After Show me: if the user uses the control within a minute, the step ticks itself. */
  private tickWhenUsed(answerId: string, index: number, target: StepTarget, on: FoundTarget, token: number): void {
    const stop = (this.watching = new AbortController())
    void this.deps.mac.watch?.(target, on, 60_000, stop.signal).then(
      (state) => {
        if (state !== 'done' || token !== this.pointing) return
        this.noteStep(answerId, index)
        this.tickStep(answerId, index, true)
        this.stopShowing()
      },
      (err) => console.error('Could not watch for a step', err)
    )
  }

  private watching: AbortController | null = null

  /** D-113: windows of apps the user has agreed to have pictured, until Otty quits. */
  private lookedAt = new Set<string>()
  private look: { answerId: string; index: number; window: HandsWindow } | null = null

  /** Only with the switch on and the web allowed, and never a window that holds passwords. */
  private mayLook(window: HandsWindow): boolean {
    return (
      Boolean(this.deps.settings().pointPicture) &&
      this.deps.profile().web !== 'off' &&
      this.deps.mac.windowPicture !== undefined &&
      !window.secure &&
      !isPrivateApp({ name: window.app, bundleId: window.bundleId })
    )
  }

  private offerLook(answerId: string, index: number, window: HandsWindow): Promise<PressOffer> {
    this.look = { answerId, index, window }
    if (this.lookedAt.has(window.bundleId ?? window.app ?? '')) return this.lookStep(answerId, index, true)
    const label = this.card(answerId, index)?.card.steps[index].target?.label ?? ''
    return Promise.resolve({ look: windowPictureCard(window.app || t('this app'), label, serviceById(serviceAt(this.deps.settings().baseUrl)).label) })
  }

  /** The user's yes (or no) to one picture. Only the window Show me just looked through can be pictured. */
  async lookStep(answerId: string, index: number, yes: boolean): Promise<PressOffer> {
    const asked = this.look
    this.look = null
    const step = this.card(answerId, index)?.card.steps[index]
    if (!yes || !asked || asked.answerId !== answerId || asked.index !== index || !step?.target || !this.mayLook(asked.window)) return null
    const { window } = asked
    this.lookedAt.add(window.bundleId ?? window.app ?? '')
    const token = this.pointing
    let on: FoundTarget | null = null
    let note = t('Otty couldn’t find it in the picture either.')
    try {
      const url = await this.deps.mac.windowPicture!(window.id)
      if (url && token === this.pointing) {
        const sent = { kind: 'question' as const, chatId: this.thread.id, what: t('A picture of your {app} window', { app: window.app || t('this app') }) }
        const content = [{ type: 'text' as const, text: picturePrompt(step.target.label, step.target.near) }, { type: 'image_url' as const, image_url: { url } }]
        const reply = await this.deps.provider(sent).complete({ messages: [{ role: 'user', content }], maxTokens: 120, reasoning: 'least' })
        on = pictureBox(reply.text, window)
      }
    } catch (err) {
      console.error('Could not look at the window', err)
      if (err instanceof FriendlyError) note = err.message
    }
    if (token !== this.pointing) return null
    if (on) this.deps.mac.point?.(on, t('about here: {label}', { label: step.target.label }), riskyTarget(step.target, on))
    this.noteStep(answerId, index, on ? undefined : note)
    return null
  }

  /** D-113: the step's control on a picture the question carried, read on this Mac. One match, or nothing. */
  async stepSpots(answerId: string): Promise<StepSpot[]> {
    const card = this.card(answerId, 0)
    const mac = this.deps.mac
    if (!card || mac.readWords === undefined || !card.card.steps.some((s) => s.target)) return []
    const asked = this.thread.messages.slice(0, card.at).findLast((m) => m.role === 'user')
    const pictures = asked?.role === 'user' ? asked.captures.flatMap((c) => (c.context.kind === 'image' && c.context.dataUrl ? [c.context] : [])) : []
    const words = await Promise.all(pictures.map((p) => mac.readWords!(p.dataUrl).catch(() => null)))
    return card.card.steps.flatMap((step, index) => {
      if (!step.target) return []
      const hits = pictures.flatMap((p, i) => {
        const lines = words[i]
        const found = lines ? findWords(lines, step.target!, { id: 0, x: 0, y: 0, width: p.width, height: p.height }).found : null
        return found ? [{ index, src: p.dataUrl, width: p.width, height: p.height, box: { x: found.x, y: found.y, width: found.width, height: found.height } }] : []
      })
      return hits.length === 1 ? hits : []
    })
  }

  /** D-123: the routine's step card under the answer. Nothing on it happens until the user presses. */
  private useRoutine(thread: Thread, answer: Answer, name: string): ToolOutcome {
    const list = this.deps.routines?.().list() ?? []
    const routine = routineNamed(list, name)
    if (!routine) return { result: `No routine goes by that. Saved ones: ${list.map((r) => r.title).join(', ') || 'none'}.`, status: 'error' }
    this.deps.routines!().used(routine.id)
    answer.steps = routineCard(routine)
    this.tell(thread, { type: 'steps', id: answer.id, card: answer.steps })
    return { result: 'Shown to the user. They press each step themselves.', status: 'done' }
  }

  /** D-123: Play, from Plans: the routine as a step card in a new chat. No request is made. */
  playRoutine(id: string): { chatId: string; answerId: string } | null {
    const routine = this.deps.routines?.().get(id)
    if (!routine) return null
    this.deps.routines!().used(id)
    return this.startChecklist(routineCard(routine), t('Do my routine: {title}', { title: routine.title }))
  }

  /**
   * D-123: "Do the next step": one control, from one press of the user's, with all of Press it for me's checks. 'ask'
   * when it can't be taken back, so the button asks again. A step that's the user's own waits.
   */
  async doNext(answerId: string, sure = false): Promise<'ask' | null> {
    const found = this.card(answerId, 0)
    const index = found?.card.steps.findIndex((s) => !s.done) ?? -1
    const step = found?.card.steps[index]
    if (!step || step.you) return null
    if (step.action) {
      if (step.risky && !sure) return 'ask'
      await this.runStep(answerId, index, sure)
      return null
    }
    // The second press of a risky one presses what the paw is already on.
    if (!(sure && this.pointed?.answerId === answerId && this.pointed.index === index)) {
      const offer = await this.showStep(answerId, index)
      if (offer !== 'press' && !(offer === 'ask' && sure)) return offer === 'ask' ? 'ask' : null
    }
    await this.pressStep(answerId, index, sure)
    return null
  }

  /** D-113: a kept checklist as a step card in the chat on show, to be done together. No request is made. */
  startChecklist(card: StepCard, asked = t('Do it with me: {title}', { title: card.title })): { chatId: string; answerId: string } {
    this.reset()
    const thread = this.thread
    const user: ChatMessage = { id: randomUUID(), role: 'user', text: asked, captures: [], app: null, language: 'en', at: Date.now() }
    const answer: Answer = { id: randomUUID(), role: 'assistant', text: t('Here are the steps you kept.'), tools: [], steps: card, language: 'en', at: Date.now() }
    thread.title = card.title
    thread.messages.push(user, answer)
    thread.history.push({ role: 'user', content: `Do it with me: ${card.title}` }, { role: 'assistant', content: card.steps.map((s, i) => `${i + 1}. ${s.text}`).join('\n') })
    this.tell(thread, { type: 'user', ...user })
    this.tell(thread, { type: 'start', id: answer.id, language: 'en' })
    this.tell(thread, { type: 'delta', id: answer.id, text: answer.text })
    this.tell(thread, { type: 'steps', id: answer.id, card })
    this.tell(thread, { type: 'done', id: answer.id })
    this.persist(thread, { messages: 0, history: 0 })
    return { chatId: thread.id, answerId: answer.id }
  }

  /** A guide got through, or didn't. Kept only while Otty may note things, and only for a card with an app. */
  private learnSteps(thread: Thread, answerId: string, card: StepCard, ok: boolean): void {
    const store = this.learns(thread) ? this.deps.knowhow?.() : undefined
    if (!store || !card.app) return
    const at = thread.messages.findIndex((m) => m.id === answerId)
    const asked = thread.messages.slice(0, at).findLast((m) => m.role === 'user')
    const task = taskWords((asked?.role === 'user' && asked.text) || card.title)
    safely(undefined, () => {
      if (!ok) return store.failed(card.app!.name, task)
      const steps = card.steps.map((s) => ({ text: maskSecrets(s.text).text, ...(s.target ? { target: maskSecrets(s.target.label).text } : {}) }))
      store.worked({ app: card.app!.name, version: card.app!.version ?? '', task, steps, source: card.from?.kind === 'page' ? card.from.url : '' })
    })
  }

  private pointAt(step: Step, card: StepCard, onEsc?: () => void): Promise<{ on?: FoundTarget; note?: string; window?: HandsWindow }> {
    const mac = this.deps.mac
    const token = this.pointing
    if (!step.target) return Promise.resolve({ note: '' })
    if (!mac.locate || !mac.point) return Promise.resolve({ note: t('Show me needs Otty on your Mac.') })
    const hands = { locate: (t: StepTarget, a: StepApp | null, w?: number) => mac.locate!(t, a, w), point: (f: FoundTarget, w: string, r: boolean) => mac.point!(f, w, r, onEsc) }
    return showMe(hands, step.target, card.app ?? null, () => token === this.pointing, step.text)
  }

  /** What a step says about itself, saved only when it changed. */
  private noteStep(answerId: string, index: number, note?: string): void {
    const found = this.card(answerId, index)
    const step = found?.card.steps[index]
    if (!found || !step || (note || undefined) === step.note) return
    if (note) step.note = note
    else delete step.note
    this.saveCard(answerId, found.at, found.card)
  }

  /** The card Guide me is following. */
  private guiding: { answerId: string; stop: AbortController; changed: () => void } | null = null

  /** Guide me (D-94): the paw goes from step to step as the user does them. It points and waits, and never presses. */
  async guideMe(answerId: string): Promise<void> {
    const card = this.card(answerId, 0)?.card
    if (!card) return
    this.stopShowing()
    const waiting: (() => void)[] = []
    const mine = { answerId, stop: new AbortController(), changed: () => waiting.splice(0).forEach((go) => go()) }
    this.guiding = mine
    this.emit({ type: 'guide', id: answerId, on: true })
    const thread = this.thread
    // How many steps were ticked because the user used the control, not by hand.
    let used = 0
    let stuck = false
    await guide(
      {
        next: () => {
          const i = this.card(answerId, 0)?.card.steps.findIndex((s) => !s.done) ?? -1
          return i < 0 ? null : i
        },
        point: async (i) => {
          const at = await this.pointAt(card.steps[i], card, () => this.stopShowing())
          if (at.on) void this.markSteps(card, i, at.on, mine.stop.signal)
          return at
        },
        leave: (i, note) => {
          this.deps.mac.unpoint?.()
          if (note) stuck = true
          if (note) this.noteStep(answerId, i, note)
          else this.hooks.onSpoken?.(thread.id, card.steps[i].text)
        },
        watch: async (i, on, ms, signal) => {
          const state = (await this.deps.mac.watch?.(card.steps[i].target!, on, ms, signal)) ?? 'failed'
          if (state === 'done') used++
          return state
        },
        tick: (i) => {
          delete card.steps[i].note
          this.tickStep(answerId, i, true)
        },
        changed: () => new Promise((resolve) => waiting.push(resolve))
      },
      mine.stop.signal
    )
    if (used && card.steps.every((s) => s.done)) this.learnSteps(thread, answerId, card, true)
    else if (stuck) this.learnSteps(thread, answerId, card, false)
    if (this.guiding === mine) this.stopShowing()
  }

  /** D-113: small numbers on the controls of the next steps that are already on screen. */
  private async markSteps(card: StepCard, at: number, on: FoundTarget, stop: AbortSignal): Promise<void> {
    const mac = this.deps.mac
    if (!mac.locateMany || !mac.mark) return
    const next = card.steps.map((s, i) => ({ s, i })).filter(({ s, i }) => i > at && !s.done && s.target).slice(0, 2)
    const found = next.length ? await mac.locateMany(next.map(({ s }) => s.target!), card.app ?? null).catch(() => []) : []
    if (stop.aborted) return
    const marks = [{ n: at + 1, on }, ...next.flatMap(({ i }, k) => (found[k] ? [{ n: i + 1, on: found[k] }] : []))]
    mac.mark(marks.length > 1 ? marks : [])
  }

  private endGuide(): void {
    const was = this.guiding
    if (!was) return
    this.guiding = null
    was.stop.abort()
    this.emit({ type: 'guide', id: was.answerId, on: false })
  }

  /** Press it for me (D-94): one press of the control the paw just found, from the user's click, written down first. */
  async pressStep(answerId: string, index: number, sure = false): Promise<void> {
    const found = this.card(answerId, index)
    const step = found?.card.steps[index]
    const on = this.pointed?.answerId === answerId && this.pointed.index === index ? this.pointed.on : null
    if (!found || !step?.target || step.you || !on || !this.deps.mac.press) return
    if (riskyTarget(step.target, on) && !sure) return
    // One Show me, one press.
    this.stopShowing()
    const thread = this.thread
    const done = begin({ tool: 'step:press', chatId: thread.id, answerId, summary: `Pressed “${on.name}”: ${step.text}`, undo: 'none', agreed: pressed(t('Press it for me')) }, this.deps.ledger())
    const result = await this.deps.mac.press(step.target, on)
    done({ status: result.ok ? 'done' : 'failed' })
    this.stepRan(thread, answerId, found, step, result)
  }

  stopShowing(): void {
    this.endGuide()
    this.watching?.abort()
    this.look = null
    this.pointing++
    this.pointed = null
    this.deps.mac.unpoint?.()
  }

  /** The user pressed a step's button. The step is looked up here, so only what's on the card can run. */
  async runStep(answerId: string, index: number, sure = false): Promise<void> {
    const found = this.card(answerId, index)
    const step = found?.card.steps[index]
    if (!found || !step?.action || step.manual) return
    if (isRisky(step.action) && !sure) return
    const thread = this.thread
    // A step's button changes something in another app, so it's written down first (D-46). It can't be undone.
    const done = begin({ tool: `step:${step.action.kind}`, chatId: thread.id, answerId, summary: t('Step: {text}', { text: step.text }), undo: 'none', agreed: pressed(step.text) }, this.deps.ledger())
    // A Mac-only ability: without the Mac's hands, the step says so (D-90).
    const result = this.deps.mac.act ? await this.deps.mac.act(step.action, found.card.app ?? null) : { ok: false, message: 'This step needs Otty on your Mac.' }
    done({ status: result.ok ? 'done' : 'failed' })
    this.stepRan(thread, answerId, found, step, result)
  }

  /** A step's button did its thing: the card says how it went, and the model hears about it when it didn't work. */
  private stepRan(thread: Thread, answerId: string, found: { at: number; card: StepCard }, step: Step, result: ActResult): void {
    step.note = result.message
    if (result.ok) step.done = true
    if (result.manual) step.manual = true
    if (!result.ok) {
      const notes = this.stepNotes.get(thread.id) ?? []
      this.stepNotes.set(thread.id, [...notes, `[The step “${withoutUrls(step.text)}” didn't work: ${result.message}]`])
    }
    if (thread === this.thread) this.saveCard(answerId, found.at, found.card)
  }

  /**
   * Start the first one (D-92): the card's first step goes on Otty's calendar from now, for the minutes the card
   * says, written down first so the Logbook can take it back. `on` false takes it off again. The card is looked up
   * here, so only what it says can be added.
   */
  startFirstStep(answerId: string, on: boolean): void {
    const found = this.card(answerId, 0)
    const start = found?.card.start
    if (!found || !start) return
    const thread = this.thread
    const events = this.deps.eventStore()
    if (on && !start.eventId) {
      const now = Date.now()
      const fields = cleanFields({ title: found.card.steps[0].text, start: now, end: now + start.minutes * 60_000, allDay: false })
      if (!fields) return
      const id = randomUUID()
      const done = begin({ tool: 'start_first_step', chatId: thread.id, answerId, summary: t('Put “{title}” on the calendar', { title: fields.title }), undo: 'event', agreed: pressed(t('Start it')) }, this.deps.ledger())
      events.save({ id, ...fields, madeBy: 'otty', chatId: thread.id, answerId, created: now, updated: now })
      done({ status: 'done', ref: id, undoLabel: t('Remove “{title}” from the calendar', { title: fields.title }) })
      start.eventId = id
      start.until = fields.end
    } else if (!on && start.eventId) {
      if (events.remove(start.eventId)) this.deps.ledger()?.markUndone(thread.id, 'event', start.eventId)
      delete start.eventId
      delete start.until
    } else return
    this.saveCard(answerId, found.at, found.card)
  }

  tickStep(answerId: string, index: number, done: boolean): void {
    const found = this.card(answerId, index)
    if (!found) return
    found.card.steps[index].done = done
    this.saveCard(answerId, found.at, found.card)
  }

  /** "I'm stuck": the words of the follow-up. */
  stuckQuestion(answerId: string, index: number): string | null {
    const stuck = this.card(answerId, index)?.card
    if (stuck) this.learnSteps(this.thread, answerId, stuck, false)
    const found = this.card(answerId, index)
    return found && `I’m on step ${index + 1} (“${found.card.steps[index].text}”) and I’m stuck.`
  }

  /** "I did it, check?": the user finished a step and wants Otty to look and say what's next. */
  checkQuestion(answerId: string, index: number): string | null {
    const found = this.card(answerId, index)
    const next = found?.card.steps[index + 1]
    return (
      found &&
      `I’ve done step ${index + 1} (“${found.card.steps[index].text}”). Can you check it worked${next ? ` and tell me if I’m ready for step ${index + 2}` : ' and tell me if I’m all done'}?`
    )
  }
}


/** The page read in this answer, for the card's "From …". Only one that was actually read. */
function pageRead(thread: Thread, answer: Answer): string | null {
  const done = new Set(answer.tools.filter((c) => c.status === 'done').map((c) => c.callId))
  for (let i = thread.history.length - 1; i >= 0; i--) {
    const m = thread.history[i]
    if (m.role === 'user') return null
    if (m.role !== 'assistant') continue
    const call = m.tool_calls?.find((c) => c.function.name === 'read_page' && done.has(c.id))
    if (!call) continue
    try {
      const { url } = JSON.parse(call.function.arguments) as { url?: unknown }
      return typeof url === 'string' && /^https?:\/\//i.test(url) && URL.canParse(url) ? url : null
    } catch {
      return null
    }
  }
  return null
}
