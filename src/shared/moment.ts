// D-105: is now a good moment to bring something up? Pure, so every case is tested without a Mac. A signal that can't
// be read is null, and counts for nothing.

export interface MomentSignals {
  /** Since the last key or pointer move. */
  idleMs: number
  /** Locked or asleep. */
  awayOrLocked: boolean
  micInUse: boolean
  cameraInUse: boolean
  screenShared: boolean | null
  /** An app or a presentation fills a whole display. */
  fullScreenApp: boolean
  focus: boolean | null
  msSinceTyping: number
  /** The pet is on Quiet. */
  quiet: boolean
  paused: boolean
  /** Working beside the user (D-96). */
  beside: boolean
  hour: number
}

export type NotNow = 'away' | 'call' | 'sharing' | 'fullscreen' | 'focus' | 'typing' | 'quiet' | 'paused' | 'beside' | 'night'
export type Moment = { ok: true } | { ok: false; why: NotNow }

const AWAY_MS = 5 * 60_000
const TYPING_MS = 20_000
const NIGHT_FROM = 22
const NIGHT_TO = 7

export function goodMoment(s: MomentSignals): Moment {
  const why: NotNow | null =
    s.awayOrLocked || s.idleMs > AWAY_MS ? 'away'
    : s.micInUse || s.cameraInUse ? 'call'
    : s.screenShared ? 'sharing'
    : s.fullScreenApp ? 'fullscreen'
    : s.focus ? 'focus'
    : s.msSinceTyping < TYPING_MS ? 'typing'
    : s.quiet ? 'quiet'
    : s.paused ? 'paused'
    : s.beside ? 'beside'
    : s.hour >= NIGHT_FROM || s.hour < NIGHT_TO ? 'night'
    : null
  return why ? { ok: false, why } : { ok: true }
}

/** How long until time alone could change the answer, or null when only a signal can. */
export function changesIn(s: MomentSignals, why: NotNow, now: number): number | null {
  if (why === 'typing') return TYPING_MS - s.msSinceTyping
  if (why !== 'night') return null
  const morning = new Date(now)
  if (morning.getHours() >= NIGHT_FROM) morning.setDate(morning.getDate() + 1)
  morning.setHours(NIGHT_TO, 0, 0, 0)
  return morning.getTime() - now
}
