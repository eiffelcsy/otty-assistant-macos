import type { Repeat } from './repeat'
import type { RoutineView, TeachDraft } from './routines'

// Recipes and goals (D-110): what a card drafts and what the Plans screen shows. Plain JSON, so it crosses to windows.

export const NEEDS = ['calendar', 'mail', 'reminders', 'canvas', 'web'] as const
export type Need = (typeof NEEDS)[number]

/** `time` is "HH:MM", the Mac's local time. */
export type Trigger =
  | { kind: 'time'; repeat: Repeat; time: string }
  | { kind: 'page'; url: string; repeat: Repeat; time: string }
  | { kind: 'before-event'; minutes: number }
  /** D-105b: draft replies to mail that asks something. Code picks the mail; the model only writes words. */
  | { kind: 'replies'; repeat: Repeat; time: string }

export type Place = { kind: 'chat' } | { kind: 'home' } | { kind: 'document'; id: string }

export interface RecipeDraft {
  title: string
  brief: string
  trigger: Trigger
  needs: Need[]
  /** Null: any public site. */
  sites: string[] | null
  place: Place
}

export type Who = 'user' | 'otty'

/** `due` is "YYYY-MM-DD". */
export interface GoalDraft {
  title: string
  why: string
  due?: string
  steps: { title: string; who: Who; due?: string }[]
}

/** The forms under Plans › New. */
export type NewRecipe =
  | { kind: 'watch'; url: string; about: string; time: string }
  | { kind: 'week'; time: string; web: string }
  | { kind: 'meetings'; minutes: number }
  | { kind: 'replies'; time: string }

export interface GoalStepView {
  id: string
  title: string
  who: Who
  /** "Fri 8 Jan", or ''. */
  dueWords: string
  /** "YYYY-MM-DD", for the date field, or ''. */
  due: string
  done: boolean
  overdue: boolean
  note: string
  /** Otty is on it now. */
  working: boolean
}

export interface GoalView {
  id: string
  title: string
  why: string
  state: 'active' | 'paused' | 'done' | 'dropped'
  dueWords: string
  /** "Next: book the appointment · Fri", or ''. */
  next: string
  done: number
  total: number
  /** "Behind", "Paused", "Done", or ''. */
  word: string
  behind: boolean
  chatId?: string
  steps: GoalStepView[]
}

export interface RunView {
  time: string
  word: string
}

export interface RecipeView {
  id: string
  title: string
  icon: string
  /** "Every weekday at 8:00 AM · last looked today". */
  line: string
  on: boolean
  pausedWhy: string
  when: string
  time: string
  looks: string
  puts: string
  brief: string
  runs: RunView[]
  chatId?: string
}

/** A repeating or later look-up from a chat, listed with the recipes. Cancel is the Logbook's own Stop. */
export interface LookupView {
  id: string
  title: string
  line: string
}

export interface PlansPage {
  goals: GoalView[]
  recipes: RecipeView[]
  lookups: LookupView[]
  /** D-123: what the user showed Otty, and what was just watched. */
  routines: RoutineView[]
  draft: TeachDraft | null
}

/** The recipe card's lines, every word chosen in code. */
export interface RecipeCardLines {
  when: string
  time?: string
  looks: string
  cant: string
  puts: string
  cost: string
  /** Shown only when the card is unusual: the words it would ask. */
  brief?: string
}

export const validTime = (x: unknown): x is string => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x)
