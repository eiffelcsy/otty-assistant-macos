// D-105b: Look after me. Off until chosen; the switches say what Otty may bring up, and how often.
import type { ConfirmCard } from './types'

export interface LookAfterMe {
  /** A break, water, bed. */
  wellbeing: boolean
  /** Clashes, deadlines and things that are slipping. */
  day: boolean
  /** An honest word when something that mattered keeps slipping. */
  pushback: boolean
  often: 'day' | 'week'
}

export const LOOK_AFTER_OFF: LookAfterMe = { wellbeing: false, day: false, pushback: false, often: 'day' }

export const careOn = (x: LookAfterMe | null): boolean => Boolean(x && (x.wellbeing || x.day || x.pushback))

export function validLookAfterMe(x: unknown): boolean {
  if (x === null) return true
  const v = x as Record<string, unknown>
  return typeof x === 'object' && Object.keys(v).length === 4 && ['wellbeing', 'day', 'pushback'].every((k) => typeof v[k] === 'boolean') && (v.often === 'day' || v.often === 'week')
}

/** Something Otty brought up by itself, as Settings lists it. */
export interface Lately {
  id: number
  title: string
  answer: string
  because: string[]
}

export type ReadySource = 'calendar' | 'mail' | 'reminders' | 'otty'

/** One thing prepared and waiting on Home. Nothing in it has been done yet. */
export interface ReadyItem {
  id: string
  kind: 'brief' | 'reply' | 'clash'
  line: string
  action: string
}

/** A prepared item opened: what was read again just now, and what may be done with it. */
export interface ReadyDetail {
  id: string
  kind: ReadyItem['kind']
  /** What it rests on has changed since: nothing was done. */
  changed?: string
  /** What to do about the change, when there is something. */
  refresh?: string
  problem?: string
  lines?: { text: string; source: ReadySource }[]
  chatId?: string
  /** `mail_draft`’s or `calendar_move`’s own card. */
  card?: ConfirmCard
  choices?: { id: string; label: string }[]
  /** Words to copy, when Otty can’t make the change itself. */
  copy?: string
}
