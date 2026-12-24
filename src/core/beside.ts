import { t } from '../shared/i18n'
import { randomUUID } from 'crypto'
import type { StoredEvent } from './calendar/store'
import { alarm, createScheduler, type Scheduler } from './runs/scheduler'

// D-96: work beside me. A quiet session by the clock: Otty keeps the user company, then asks how it went, and the
// answer goes on Otty's own calendar, so it shows in Today. No model call, and nothing is kept unless it's answered.

export const BESIDE_MINUTES = [25, 50]
export const BESIDE_ANSWERS = ['Went well', 'So-so', 'Got stuck']

/** Asked later than this (the Mac slept through the end), the question has gone stale, so it isn't asked. */
const LATE_MS = 10 * 60_000

interface BesideDeps {
  /** A session started or ended: the menus and Otty's mood follow. */
  changed(on: boolean): void
  /** Ask how it went. `answer` hears the pick's place in `BESIDE_ANSWERS`, or null for Not now. */
  ask(minutes: number, answer: (index: number | null) => void): void
  save(event: StoredEvent): void
  scheduler?: Scheduler
}

export class Beside {
  private session: { start: number; end: number } | null = null
  private set: (at: number | null) => void

  constructor(private deps: BesideDeps) {
    this.set = alarm(deps.scheduler ?? createScheduler({ now: () => Date.now() }), 'beside', () => this.check())
  }

  /** When the running session ends, or null. */
  get until(): number | null {
    return this.session?.end ?? null
  }

  start(minutes: number): void {
    this.stop()
    const start = Date.now()
    this.session = { start, end: start + minutes * 60_000 }
    this.deps.changed(true)
    this.check()
  }

  /** Over, with no question and nothing kept: Stop, or Pause everything. */
  stop(): void {
    this.set(null)
    if (!this.session) return
    this.session = null
    this.deps.changed(false)
  }

  /** The session's end. */
  check(): void {
    this.set(null)
    const s = this.session
    if (!s) return
    const left = s.end - Date.now()
    if (left > 0) return this.set(s.end)
    this.stop()
    if (-left > LATE_MS) return
    this.deps.ask(Math.round((s.end - s.start) / 60_000), (index) => {
      const words = index === null ? undefined : BESIDE_ANSWERS[index]
      if (!words) return
      const now = Date.now()
      this.deps.save({ id: randomUUID(), title: t('Worked beside Otty: {how}', { how: t(words).toLowerCase() }), start: s.start, end: s.end, allDay: false, madeBy: 'otty', created: now, updated: now })
    })
  }
}
