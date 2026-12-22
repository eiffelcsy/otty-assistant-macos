import { randomUUID } from 'crypto'
import type { StoredEvent } from './calendar/store'

// D-96: work beside me. A quiet session by the clock: Otty keeps the user company, then asks how it went, and the
// answer goes on Otty's own calendar, so it shows in Today. No model call, and nothing is kept unless it's answered.

export const BESIDE_MINUTES = [25, 50]
export const BESIDE_ANSWERS = ['Went well', 'So-so', 'Got stuck']

/** Asked later than this (the Mac slept through the end), the question has gone stale, so it isn't asked. */
const LATE_MS = 10 * 60_000

interface BesideDeps {
  /** A session started or ended: the menus and Otty's mood follow. */
  changed(on: boolean): void
  /** Ask how it went, or take the question away. */
  ask(minutes: number | null): void
  save(event: StoredEvent): void
}

export class Beside {
  private session: { start: number; end: number } | null = null
  /** The finished session the question is about. */
  private asked: { start: number; end: number } | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(private deps: BesideDeps) {}

  /** When the running session ends, or null. */
  get until(): number | null {
    return this.session?.end ?? null
  }

  start(minutes: number): void {
    this.dismiss()
    const start = Date.now()
    this.session = { start, end: start + minutes * 60_000 }
    this.deps.changed(true)
    this.check()
  }

  /** Stop, or Pause everything: no question, and nothing is kept. */
  stop(): void {
    this.dismiss()
    this.end()
  }

  /** The timer's end, and every wake, because a sleeping Mac stalls the timer. */
  check(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const s = this.session
    if (!s) return
    const left = s.end - Date.now()
    if (left > 0) {
      this.timer = setTimeout(() => this.check(), left)
      return
    }
    this.end()
    if (-left > LATE_MS) return
    this.asked = s
    this.deps.ask(Math.round((s.end - s.start) / 60_000))
  }

  /** The button pressed, by its place in `BESIDE_ANSWERS`. True when it was kept. */
  answer(index: number): boolean {
    const s = this.asked
    const words = BESIDE_ANSWERS[index]
    if (!s || !words) return false
    this.dismiss()
    const now = Date.now()
    this.deps.save({ id: randomUUID(), title: `Worked beside Otty: ${words.toLowerCase()}`, start: s.start, end: s.end, allDay: false, madeBy: 'otty', created: now, updated: now })
    return true
  }

  dismiss(): void {
    if (!this.asked) return
    this.asked = null
    this.deps.ask(null)
  }

  private end(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (!this.session) return
    this.session = null
    this.deps.changed(false)
  }
}
