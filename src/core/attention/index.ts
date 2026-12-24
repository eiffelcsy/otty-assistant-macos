import { broughtUp, mayBringUp, reacted, type Attention } from '../../shared/attention'
import { changesIn, goodMoment, type MomentSignals } from '../../shared/moment'
import { alarm, createScheduler, type Scheduler } from '../runs/scheduler'
import type { Offer, OfferStore } from './offers'

// D-105: the one door for everything Otty says unprompted. It checks what the user turned down, the attention budget
// and whether now is a good moment, and waits for one for a while before letting go. No polling: main calls `recheck`
// when a signal changes, and one timer covers what only time changes. No electron.

const HOUR = 3_600_000
const WEEK = 7 * 24 * HOUR
const LET_GO_MS = 3 * HOUR
/** Something else is asking: look again. */
const BUSY_MS = 30 * 60_000
/** "Less of this" said this many times turns a kind off. */
export const OFF_AT = 2

export type Reaction = 'taken' | 'later' | 'less'

export interface Offering {
  kind: string
  key: string
  title: string
  /** Up to three short reasons, built in code from facts, never by the model. */
  because: string[]
  letGoMs?: number
  /** May be said at night too: a word about bed is no use in the morning. */
  late?: boolean
  /**
   * Shows it, or returns false when it's no longer wanted. `react` records what the user did; `ref` names what taking
   * it made (`event:<id>`). It returns how many times "Less of this" has now been said for this kind.
   */
  show(react: (reaction: Reaction, ref?: string) => number): boolean
}

/** Why this offer may never be shown as things stand, or null when it may. `quieted` counts "Less of this". */
export function heldBack(o: Pick<Offering, 'kind' | 'key'>, past: Offer[], quieted: number, attention: Attention | undefined, now: number): 'declined' | 'quieted' | 'budget' | null {
  // Shown and never answered isn't a no.
  if (past.some((p) => p.key === o.key && p.outcome !== 'shown' && p.outcome !== 'taken')) return 'declined'
  if (past.some((p) => p.outcome === 'undone' && now - (p.outcomeAt ?? p.at) < WEEK)) return 'quieted'
  if (quieted >= OFF_AT) return 'quieted'
  // Each "Less of this" doubles the days between two of the kind.
  if (quieted && past[0] && !mayBringUp({ day: broughtUp(undefined, past[0].at).day, gap: 2 ** quieted }, now)) return 'quieted'
  return mayBringUp(attention, now) ? null : 'budget'
}

export interface DoorDeps {
  signals(): Promise<MomentSignals>
  /** Already asking something (`goodMoment` covers working beside the user). */
  busy(): boolean
  offers(): OfferStore
  attention(): Attention | undefined
  saveAttention(a: Attention): void
  quieted(): Record<string, number>
  setQuieted(q: Record<string, number>): void
  now?: () => number
  scheduler?: Scheduler
}

interface Waiting {
  until: number
  offer?: Offering
  say?: () => void
}

export function createDoor(deps: DoorDeps) {
  const now = deps.now ?? Date.now
  const waiting = new Map<string, Waiting>()
  const wake = alarm(deps.scheduler ?? createScheduler({ now }), 'door', () => void recheck())
  let looking: Promise<void> | null = null
  let again = false

  function show(o: Offering): void {
    let id = 0
    const react = (reaction: Reaction, ref?: string): number => {
      deps.offers().settle(id, reaction, now(), ref)
      const a = deps.attention()
      if (a) deps.saveAttention(reacted(a, reaction === 'taken'))
      const quieted = deps.quieted()
      const count = (quieted[o.kind] ?? 0) + (reaction === 'less' ? 1 : 0)
      if (reaction === 'less') deps.setQuieted({ ...quieted, [o.kind]: count })
      return count
    }
    const before = deps.attention()
    if (!o.show(react)) return
    id = deps.offers().add({ at: now(), kind: o.kind, key: o.key, title: o.title, because: o.because.slice(0, 3) })
    deps.saveAttention(broughtUp(before, now()))
  }

  async function pass(): Promise<void> {
    wake(null)
    for (const [key, w] of waiting) if (now() > w.until) waiting.delete(key)
    if (!waiting.size) return
    const signals = await deps.signals()
    const moment = goodMoment(signals)
    let next = Math.min(...[...waiting.values()].map((w) => w.until - now() + 1))
    for (const [key, w] of waiting) {
      const o = w.offer
      if (o && heldBack(o, deps.offers().ofKind(o.kind), deps.quieted()[o.kind] ?? 0, deps.attention(), now())) {
        waiting.delete(key)
      } else if (!moment.ok && !(o?.late && moment.why === 'night')) {
        next = Math.min(next, changesIn(signals, moment.why, now()) ?? next)
      } else if (o && deps.busy()) {
        next = Math.min(next, BUSY_MS)
      } else {
        waiting.delete(key)
        if (o) show(o)
        else w.say?.()
      }
    }
    if (waiting.size) wake(now() + Math.max(1_000, next))
  }

  /** A signal changed, or something new is waiting. One pass at a time. */
  function recheck(): Promise<void> {
    if (looking) {
      again = true
      return looking
    }
    looking = (async () => {
      do {
        again = false
        await pass().catch((err) => console.error('Could not check whether now is a good moment', err))
      } while (again)
    })().finally(() => {
      looking = null
    })
    return looking
  }

  return {
    recheck,
    offer(o: Offering): Promise<void> {
      const key = `${o.kind} ${o.key}`
      if (!waiting.has(key)) waiting.set(key, { until: now() + (o.letGoMs ?? LET_GO_MS), offer: o })
      return recheck()
    },
    /** For a line that answers something the user asked for: no budget, only a good moment. */
    whenGood(key: string, say: () => void, letGoMs: number): Promise<void> {
      waiting.set(key, { until: now() + letGoMs, say })
      return recheck()
    },
    /** The user undid what an offer made: it's never offered again, and its kind waits a week. */
    undone(ref: string): void {
      const offer = deps.offers().byRef(ref)
      if (offer) deps.offers().settle(offer.id, 'undone', now())
    }
  }
}
