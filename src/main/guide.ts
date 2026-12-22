import type { FoundTarget } from '../shared/types'
import type { WatchState } from './hands'

// Guide me (D-94): the paw goes from step to step as the user does them. Otty points and waits, and never presses.
// No electron and no card here: `ChatSession` hands in the steps, and the Mac's hands come through `MacHands`.

/** With nothing done for this long, the paw lets go. */
export const QUIET_MS = 10 * 60_000
/** A screen that has just opened isn't there at once, so it's looked for this often before the step says it's missing. */
const TRIES = 4
const AGAIN_MS = 800

export interface GuideSteps {
  /** The first step still to do, or null when there's none, or the card isn't on show any more. */
  next(): number | null
  /** Points at the step's control. `note` says why there's nothing to point at; neither means a menu wasn't opened. */
  point(index: number): Promise<{ on?: FoundTarget; note?: string }>
  /** Nothing to point at: the paw lets go and the step says why (or nothing, for a step with no place on screen). */
  leave(index: number, note?: string): void
  watch(index: number, on: FoundTarget, timeoutMs: number, signal: AbortSignal): Promise<WatchState>
  tick(index: number): void
  /** The card's next change, such as the user ticking a step. */
  changed(): Promise<void>
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Runs until the card is finished, the user stops it or goes to another app, or ten quiet minutes. */
export async function guide(steps: GuideSteps, signal: AbortSignal): Promise<void> {
  const stopped = new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))
  let at = -1
  let until = 0
  let tries = 0
  while (!signal.aborted) {
    const index = steps.next()
    if (index === null) return
    if (index !== at) {
      at = index
      until = Date.now() + QUIET_MS
      tries = 0
    }
    const left = until - Date.now()
    if (left <= 0) return
    const { on, note } = await steps.point(index)
    if (signal.aborted) return
    if (steps.next() !== index) continue
    const changed = steps.changed()
    if (on) {
      tries = 0
      const step = new AbortController()
      const state = await Promise.race([steps.watch(index, on, left, AbortSignal.any([signal, step.signal])), changed])
      step.abort()
      if (signal.aborted || state === 'away' || state === 'timeout') return
      if (state === 'done') steps.tick(index)
      // It can't be watched, so the paw stays and the user ticks it.
      if (state === 'failed') await Promise.race([changed, stopped, wait(left)])
    } else if (note && ++tries < TRIES) await Promise.race([wait(AGAIN_MS), changed, stopped])
    else if (note !== undefined) {
      steps.leave(index, note)
      await Promise.race([steps.changed(), stopped, wait(left)])
    }
  }
}
