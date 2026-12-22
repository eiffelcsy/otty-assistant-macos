import type { CapStatus, MonthlyCap, Permissions, PublicSettings } from './types'
import { nearCap } from './cap'

// "Is Otty able to do what I'll ask?" A shortcut that silently does nothing is the worst first impression, so the
// panel says plainly what's missing and offers the fix. Pure, so it's tested without a Mac.

export type HealthProblem =
  /** `otty.db` couldn't be opened: chats, notes and events made now are gone after a quit. */
  | { kind: 'database' }
  | { kind: 'accessibility' }
  | { kind: 'screen' }
  /** `free` is a shortcut that works, asked by the panel with `hotkeys:suggest` (D-80). */
  | { kind: 'hotkey'; hotkey: string; what: string; free?: string | null }
  /** This month's limit is passed (D-33): the user's questions still go, and they should know why nothing starts by itself. */
  | { kind: 'cap'; cap: MonthlyCap }
  /** 80% of it is used (D-57): said once a month, until the user has seen it. */
  | { kind: 'near'; cap: CapStatus }

const WHAT: Record<'askHotkey' | 'snapHotkey' | 'screenHotkey', string> = {
  askHotkey: 'asking about highlighted text',
  snapHotkey: 'snapping part of the screen',
  screenHotkey: 'capturing the whole screen'
}

/** The most important problem, or null when everything works. Losing data comes first, then Accessibility: without it, the main shortcut does nothing. */
export function healthProblem(
  perms: Permissions | null,
  s: Pick<PublicSettings, 'takenHotkeys' | 'askHotkey' | 'snapHotkey' | 'screenHotkey'> & Partial<Pick<PublicSettings, 'capNoticed' | 'screenAsked' | 'databaseFailed'>>,
  cap: CapStatus | null = null,
  now = new Date()
): HealthProblem | null {
  if (s.databaseFailed) return { kind: 'database' }
  if (perms?.platform === 'darwin' && !perms.accessibility) return { kind: 'accessibility' }
  for (const key of ['askHotkey', 'snapHotkey', 'screenHotkey'] as const) {
    if (s.takenHotkeys.includes(s[key])) return { kind: 'hotkey', hotkey: s[key], what: WHAT[key] }
  }
  // Only once Otty has asked, at the first snip: before then, nothing is broken.
  if (perms?.platform === 'darwin' && !perms.screen && s.screenAsked) return { kind: 'screen' }
  if (cap?.over) return { kind: 'cap', cap: { unit: cap.unit, limit: cap.limit } }
  if (cap && nearCap(cap, s.capNoticed ?? null, now)) return { kind: 'near', cap }
  return null
}
