import { createMoodArbiter, type OttyMoodSnapshot, type OttySignal } from '../shared/ottyMood'

// Otty's mood (D-95), apart from the windows that show it: `windows.ts` reads it and `notify.ts` tells the pages, so
// neither has to import the other for it.

const moodArbiter = createMoodArbiter()

let celebrateTimer: NodeJS.Timeout | null = null
let munchTimer: NodeJS.Timeout | null = null
let startleTimer: NodeJS.Timeout | null = null

/** Returns the latest mood snapshot without replaying a one-shot emote. */
export const currentOttyMood = (): OttyMoodSnapshot => moodArbiter.snapshot()

const moodListeners = new Set<(snapshot: OttyMoodSnapshot) => void>()

/** Subscribes main-process modules to semantic Otty mood/safety changes. */
export function onOttyMoodChange(fn: (snapshot: OttyMoodSnapshot) => void): () => void {
  moodListeners.add(fn)
  return () => moodListeners.delete(fn)
}

/** Feed a semantic signal into Otty's mood arbiter, arm transient clear timers, and tell whoever listens. */
export function signalOtty(s: OttySignal): OttyMoodSnapshot {
  const wasStartled = moodArbiter.snapshot().startled
  const snap = moodArbiter.signal(s)
  if (s.kind === 'turn-done' || s.kind === 'turn-error') {
    if (celebrateTimer) clearTimeout(celebrateTimer)
    celebrateTimer = setTimeout(() => signalOtty({ kind: 'celebrate-end' }), 2500)
  } else if (s.kind === 'turn-start' || s.kind === 'turn-reset' || s.kind === 'turn-load') {
    if (celebrateTimer) clearTimeout(celebrateTimer)
    celebrateTimer = null
  }
  if (s.kind === 'interact' && s.action === 'feed-drop') {
    if (munchTimer) clearTimeout(munchTimer)
    munchTimer = setTimeout(() => signalOtty({ kind: 'munch-end' }), 900)
  }
  if (!wasStartled && snap.startled) {
    if (startleTimer) clearTimeout(startleTimer)
    startleTimer = setTimeout(() => signalOtty({ kind: 'startle-end' }), 900)
  }
  for (const fn of Array.from(moodListeners)) fn(snap)
  return snap
}
