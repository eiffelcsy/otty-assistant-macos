import type { AnswerLanguage } from '../../shared/types'
import type { Message } from '../providers'
import type { Repeat } from '../../shared/repeat'
import type { Scope } from '../runs/scope'
import type { Checked } from '../check'

// Background work (D-22). The truth about a job lives here, not in a process or a promise, so any of it can die and
// the work carries on. Only the runner changes `status`.

/** `scheduled` waits for `dueAt`. Only the runner moves it on. */
export type JobStatus = 'scheduled' | 'queued' | 'working' | 'waiting' | 'done' | 'paused' | 'failed'

export interface Job {
  id: string
  title: string
  brief: string
  status: JobStatus
  /** Addresses the job may read without asking. Never taken from the brief alone, which is the model's words. */
  seedUrls: string[]
  /** Addresses the user said no to. */
  denied: string[]
  /** Every Allow or Don't Allow, in order, for the receipts on its card in the chat (D-87). */
  decisions?: { url: string; allowed: boolean }[]
  sourceThread?: string
  /** The chat holding the report. */
  resultThread?: string
  language: AnswerLanguage
  rounds: number
  lookups: number
  workedMs: number
  /** Tokens the model used on it, for the usage meter and the next card's estimate. */
  tokens?: number
  /** The address it's waiting to hear about. Saved, so the question can sit there until tomorrow. */
  waitUrl?: string
  /** Friendly words for why it stopped. */
  error?: string
  /** The user's latest steering note, in their typed words, keys hidden (D-63). It can only narrow what it looks into. */
  note?: string
  /** It ran out of a limit, so the report is only part of the answer. */
  partial: boolean
  /** When a scheduled job is due (ms since epoch). Kept after it runs, to say if it ran late. */
  dueAt?: number
  /** It started well after `dueAt`, because Otty wasn't running or the Mac was asleep. */
  ranLate?: boolean
  /** A series (D-34): this row stays `scheduled`, `dueAt` is its next run, and each run is a job of its own. */
  repeat?: Repeat
  /** The series a run belongs to. */
  seriesId?: string
  /** A part of another job (D-100). It has no card, row or report of its own. */
  parentId?: string
  /** The event that started this run of it, in the event log. */
  cause?: number
  /** What it may use. Left out: the public web, as ever. Null: saved, but it can't be read. */
  scope?: Scope | null
  /** What Otty's second look at the report found (ROADMAP 1.8). */
  checked?: Checked
  createdAt: number
  updatedAt: number
  seenAt?: number
}

export type JobChange = Partial<Omit<Job, 'id' | 'createdAt' | 'waitUrl' | 'error' | 'resultThread' | 'seenAt' | 'dueAt' | 'repeat' | 'seriesId' | 'parentId' | 'scope'>> & {
  seenAt?: number | null
  dueAt?: number | null
  waitUrl?: string | null
  error?: string | null
  resultThread?: string | null
}

/** Async, like ChatStore, so compute or storage could move one day. Every backend must pass `jobs.contract.ts`. */
export interface JobStore {
  /** Oldest first, which is also the order they run in. */
  list(): Promise<Job[]>
  get(id: string): Promise<Job | undefined>
  add(job: Job): Promise<void>
  update(id: string, change: JobChange): Promise<void>
  /** One history message. Written as it happens, so a restart loses nothing. */
  appendStep(id: string, seq: number, message: Message): Promise<void>
  steps(id: string): Promise<Message[]>
  clearSteps(id: string): Promise<void>
  delete(id: string): Promise<void>
  clear(): Promise<void>
  /** Forgets finished jobs last updated before `cutoff`. */
  prune(cutoff: number): Promise<number>
  /** True only the first time a job claims a call, even across a restart, so a change is never made twice (D-42). */
  claim(jobId: string, callId: string): Promise<boolean>
}
