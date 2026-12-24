import type { CapStatus, MonthlyCap, Permissions, PublicSettings } from './types'
import { HOTKEYS, type HotkeySetting } from './hotkeys'
import { nearCap } from './cap'

// "Is Otty able to do what I'll ask?" A shortcut that silently does nothing is the worst first impression, so the
// panel says plainly what's missing and offers the fix. Pure, so it's tested without a Mac.

export type HealthProblem =
  /** D-90: the brain kept stopping, so nothing works until Otty is reopened. */
  | { kind: 'stopped' }
  /** `otty.db` couldn't be opened: chats, notes and events made now are gone after a quit. */
  | { kind: 'database'; locked?: true }
  /** A chat couldn't be saved, most likely for want of space. */
  | { kind: 'saving' }
  | { kind: 'accessibility' }
  | { kind: 'screen' }
  /** `free` is a shortcut that works, asked by the panel with `hotkeys:suggest` (D-80). */
  | { kind: 'hotkey'; hotkey: string; what: string; free?: string | null }
  /** This month's limit is passed (D-33): the user's questions still go, and they should know why nothing starts by itself. */
  | { kind: 'cap'; cap: MonthlyCap }
  /** 80% of it is used (D-57): said once a month, until the user has seen it. */
  | { kind: 'near'; cap: CapStatus }

const WHAT: Record<HotkeySetting, string> = {
  askHotkey: 'asking about highlighted text',
  snapHotkey: 'snipping part of the screen',
  screenHotkey: 'snipping the whole screen',
  talkHotkey: 'talking to Otty'
}

/** The most important problem, or null when everything works. Losing data comes first, then Accessibility: without it, the main shortcut does nothing. */
export function healthProblem(
  perms: Permissions | null,
  s: Pick<PublicSettings, 'takenHotkeys' | HotkeySetting> & Partial<Pick<PublicSettings, 'capNoticed' | 'screenAsked' | 'databaseFailed' | 'notSaving' | 'brainStopped'>>,
  cap: CapStatus | null = null,
  now = new Date()
): HealthProblem | null {
  if (s.brainStopped) return { kind: 'stopped' }
  if (s.databaseFailed) return { kind: 'database', ...(s.databaseFailed === 'locked' ? { locked: true as const } : {}) }
  if (s.notSaving) return { kind: 'saving' }
  if (perms?.platform === 'darwin' && !perms.accessibility) return { kind: 'accessibility' }
  for (const key of HOTKEYS) {
    if (s.takenHotkeys.includes(s[key])) return { kind: 'hotkey', hotkey: s[key], what: WHAT[key] }
  }
  // Only once Otty has asked, at the first snip: before then, nothing is broken.
  if (perms?.platform === 'darwin' && !perms.screen && s.screenAsked) return { kind: 'screen' }
  if (cap?.over) return { kind: 'cap', cap: { unit: cap.unit, limit: cap.limit } }
  if (cap && nearCap(cap, s.capNoticed ?? null, now)) return { kind: 'near', cap }
  return null
}
