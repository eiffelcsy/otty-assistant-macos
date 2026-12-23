import type { Agreed, Because } from '../ledger'
import type { RecallHit } from '../recall'
import type { PolicyRun } from '../policy'
import type { UndoKind } from '../ledger'
import type { ConfirmCard, ConnectionKind, FoundTarget, OcrLine, StepAction, StepApp, StepTarget } from '../../shared/types'
import type { LocateResult, WatchState, WindowRead } from '../hands'
import type { ActResult } from '../act/types'

// What every tool is made of. A tool is one entry in `TOOLS` (`index.ts`), next to its row in `toolSafety.ts`: the
// definition the model sees and when it's offered, its chip, how the ledger can undo it, and how it runs.

export type Args = Record<string, unknown>

export interface ToolContext extends PolicyRun {
  /** Ask the user to approve a side-effecting action, with a card built in `cards.ts`. `url` is the page it's about. */
  confirm(card: ConfirmCard, url?: string): Promise<boolean>
  /**
   * The only tools this work may use, checked first thing in `runTool`, because a model can call a tool it wasn't
   * offered. Always given: a chat turn passes `CHAT_TOOLS`, a job `JOB_TOOLS` (D-42).
   */
  allowed: ReadonlySet<string>
  /** Work that can be resumed: a change it makes is claimed once per call, so a rerun can't repeat it (D-42). */
  runId?: string
  claims?: Claims
  /** How `remember` and `forget` reach the chat. Left out, this work can't touch what Otty knows. */
  learn?: {
    remember(args: Args): ToolOutcome
    forget(args: Args): ToolOutcome
  }
  /** How tools reach the Mac. Only a chat turn is given them, so a job can never change the Mac. */
  mac?: MacHands
  /** The app the user was in when they asked, for `read_window`. */
  app?: { pid?: number } | null
  /** Shows a step card under the answer. Only a chat turn can. */
  showSteps?(args: Args): ToolOutcome
  /** Charts a table the user attached or highlighted in this chat. Only a chat turn has one. */
  makeChart?(args: Args): ToolOutcome
  /** Reads parts of a long file kept in this chat. Only a chat turn can. */
  readFile?(args: Args): ToolOutcome
  /** Runs code over this chat's tables, sealed off (D-119). Only a chat turn has them. */
  runData?(args: Args): Promise<ToolOutcome>
  /** Looks through earlier chats (D-112). Only a chat turn can. */
  recall?(question: string, between: { from?: number; to?: number }): Promise<RecallHit[]>
  /** Has a picture made and shows it under the answer (D-120). Only a chat turn can. */
  makePicture?(args: Args): Promise<ToolOutcome>
  /** Who a picture would be asked of, for the card; null when nothing would be sent. Only a chat turn knows. */
  pictureService?: () => string | null
  /** D-55: builds or changes a feature of the user's own. Only a chat turn can. */
  buildFeature?(args: Args): Promise<ToolOutcome>
  /** Asks to start a background job. Only a chat turn can, so a job can never start another. */
  startJob?(args: Args): Promise<ToolOutcome>
  /** D-110: a recipe, a goal or changes to one, each from a card. Only a chat turn can. */
  plans?: { recipe(args: Args): Promise<ToolOutcome>; goal(args: Args): Promise<ToolOutcome>; change(args: Args): Promise<ToolOutcome> }
  /** D-123: a routine's step card, or starting to watch after a yes. Only a chat turn can. */
  routines?: { use(name: string): ToolOutcome; watch(): Promise<ToolOutcome> }
  /** D-73: adds an event to Otty's own calendar, after a card. Only a chat turn can. */
  planEvent?(args: Args): Promise<ToolOutcome>
  /** D-118: makes a document, or suggests changes to one of this chat's. Only a chat turn can. */
  editDocument?(args: Args): ToolOutcome
  /** Asks to run a read-only job later. Only a chat turn can, and always with a card. */
  scheduleJob?(args: Args): Promise<ToolOutcome>
  /** D-109: a card asking the user to pick a folder. Only a chat turn can. */
  askFolder?(name: string): Promise<boolean>
  /** D-109: changes files in a picked folder, after a card. Only a chat turn can. */
  changeFiles?(args: Args): Promise<ToolOutcome>
  /** What a change is written down against in the ledger (D-46). Left out, nothing is written. */
  cause?: { chatId?: string; answerId?: string; jobId?: string; cause?: number }
  /** D-116: filled in as the turn goes: what it has read, and the yes the next change rests on. */
  record?: { because: Because; agreed?: Agreed }
  /** Splits a job's work into parts and waits for them (D-100). Only a top-level job can. */
  delegate?(args: Args, callId: string): Promise<ToolOutcome>
  /** Words to give back instead of looking again, for something this work already has (ROADMAP 1.7). */
  again?(name: string, args: Args): string | null
  /** The only hosts this run may read. Null or left out: any public one. */
  sites?: string[] | null
  /** The only connections this run may read. Left out: any that's on. */
  sources?: ReadonlySet<string>
  /** Whose searches and pages these are, for "What left your Mac". */
  sent?: { chatId?: string; group?: string }
}

/** What the tools that change the Mac do there (D-45 step 3). The Mac's own are in `macHands.ts`. */
export interface MacHands {
  /** Opens an http(s) page in the user's browser. */
  open(url: string): Promise<void>
  /** Copies text, with a Markdown table as a real table as well. True when it held one. */
  copy(text: string): Promise<boolean>
  /** Adds a reminder to Apple Reminders, and returns its id, for Undo ('' when Reminders gave none). */
  remind(title: string, due: Date | null): Promise<string>
  /** D-109: to the Mac's Trash. Absent off the Mac, where only Otty's kept copy remains. */
  trash?: (path: string) => Promise<void>
  /** Removes a reminder Otty added. */
  unremind(id: string): Promise<void>
  /** Runs a step card's button in another app (`act/`). Absent off the Mac, where a step says it needs the Mac. */
  act?(action: StepAction, app: StepApp | null): Promise<ActResult>
  /** D-94: finds a step's control on screen. Absent off the Mac, where Show me isn't offered. */
  locate?(target: StepTarget, app: StepApp | null, wait?: number): Promise<LocateResult>
  /** D-94: presses the control `locate` found, after finding the same one again. */
  press?(target: StepTarget, was: FoundTarget): Promise<ActResult>
  /** Guide me: waits until the user has used the control `locate` found, or says why it stopped waiting. */
  watch?(target: StepTarget, was: FoundTarget, timeoutMs: number, signal: AbortSignal): Promise<WatchState>
  /** D-94: Otty's paw points at it, without the focus. It goes by itself, or with `unpoint`. With `onEsc` it stays, and Esc says so. */
  point?(found: FoundTarget, words: string, risky: boolean, onEsc?: () => void): void
  unpoint?(): void
  /** D-113: several controls already on screen, and numbered marks on them. */
  locateMany?(targets: StepTarget[], app: StepApp | null): Promise<(FoundTarget | null)[]>
  mark?(marks: { n: number; on: FoundTarget }[]): void
  /** The words on one of the user's own pictures, read on this Mac. */
  readWords?(dataUrl: string): Promise<OcrLine[] | null>
  /** One window's picture, only for the look the user agreed to (`pointPicture`). */
  windowPicture?(id: number): Promise<string | null>
  /** D-115: the window of the app the user asked from, or the one in front. `peek` reads no words. */
  window?(pid?: number, peek?: boolean): Promise<WindowRead | null>
}

/** Calls already made by work that can be resumed. `claim` is true only the first time for a run and call. */
export interface Claims {
  claim(runId: string, callId: string): Promise<boolean>
}

export interface ToolOutcome {
  result: string
  status: 'done' | 'denied' | 'error'
  /** Replaces the chip's words once the result is known. `copy` is what tapping the chip copies. */
  chip?: { label: string; copy?: string }
  /** Chats the answer draws on, each shown as a chip that opens it (D-112). */
  sources?: { chatId: string; messageId: string; label: string }[]
  /** Answered from what was already read, so it doesn't count as a look-up. */
  repeat?: true
  /** How the change can be taken back: the memory or job it made, and what Undo would say (D-46). */
  undo?: { ref: string; label: string }
}

/** A function definition in the shape the providers take (OpenAI's; the Anthropic adapter translates it). */
export interface ToolDef {
  type: 'function'
  function: { name: string; description: string; parameters: object }
}

/**
 * Chip text plus a UIcon name (rounded set) for the renderer. `show` says when the chip appears: from the start
 * (the default), only once it's done, or never, for a tool that shows itself some other way.
 */
export interface ToolLabel {
  label: string
  icon: string
  show?: 'running' | 'after' | 'never'
}

/** What decides which tools the model is offered, worked out once per request from the settings. */
export interface Setup {
  /** How the web is reached: DeepSeek's search, the service's own (Claude), the keyless lookup, or not at all. */
  web: 'deepseek' | 'server' | 'lookup' | 'off'
  /** "Let Otty learn about me". */
  learn: boolean
  /** The connections that are on and working (D-54). */
  connections: ReadonlySet<ConnectionKind>
  /** The ones whose "Let Otty add things" switch is on (D-107). */
  writes?: ReadonlySet<ConnectionKind>
  /** The chat has a long file kept for `read_file`. */
  files: boolean
  /** This work may split into parts (D-100). */
  delegate?: boolean
  /** "Remember my chats" is on, so there are earlier chats to look through. */
  recall?: boolean
  /** D-109: there is a folder, or a way to pick one. */
  folders?: boolean
  /** D-123: the user has saved a routine. */
  routines?: boolean
  /** This is a Mac, whose window in front can be read. */
  window?: boolean
}

export interface Tool {
  /** The definition the model is offered with this setup, or null when it isn't offered. */
  offer(setup: Setup): ToolDef | null
  label(args: Args): ToolLabel
  /** True when this call only looks, so there's nothing to write down (D-110: listing goals). */
  looks?(args: Args): boolean
  /** How the ledger can take its change back (D-46). Left out: it can't. */
  undo?: UndoKind
  /** Runs it. Throw only `ToolPause`; anything else thrown becomes a "Tool failed" result. */
  run(args: Args, ctx: ToolContext, callId?: string): Promise<ToolOutcome> | ToolOutcome
}

/** A string argument from the model, which can send anything: a string or number as text, anything else as `fallback`. */
export function text(args: Args, key: string, fallback = ''): string {
  const v = args[key]
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback
}

export const declined: ToolOutcome = { result: 'The user declined.', status: 'denied' }

export function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
