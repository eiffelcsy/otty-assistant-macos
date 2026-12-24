// One timer for everything that happens by the clock (D-100): the soonest of every task's next time. No polling.

/** The longest a timer can wait. Something due later is picked up when this one goes off. */
const MAX_TIMER = 2 ** 31 - 1
/** Run this long after it was due, it counts as late. */
const LATE_AFTER = 2 * 60_000

export interface Task {
  /** When it next wants to run (ms since epoch), or null for not at all. */
  next(): number | null | Promise<number | null>
  run(late: boolean): Promise<void> | void
}

export interface Scheduler {
  register(name: string, task: Task): void
  /** Something changed: asks one task, or all of them, when it's next due. */
  poke(name?: string): Promise<void>
  /** At launch or wake: runs whatever's time has passed, because a sleeping Mac stalls the timer. */
  check(): void
  stop(): void
}

interface Entry {
  task: Task
  at: number | null
  running: boolean
  /** Which read of `next` is the latest, so a slow old answer is ignored. */
  read: number
}

export function createScheduler({ now }: { now: () => number }): Scheduler {
  const entries = new Map<string, Entry>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  function arm(): void {
    if (timer) clearTimeout(timer)
    timer = null
    if (stopped) return
    const soonest = Math.min(...[...entries.values()].flatMap((e) => (!e.running && e.at !== null ? [e.at] : [])))
    if (soonest === Infinity) return
    timer = setTimeout(fire, Math.min(Math.max(0, soonest - now()), MAX_TIMER))
    timer.unref?.()
  }

  function fire(): void {
    const at = now()
    for (const [name, e] of entries) if (!e.running && e.at !== null && e.at <= at) start(name, e, at - e.at > LATE_AFTER)
    arm()
  }

  /** `ran` is the time that was just run: answering it again would loop, so it counts as nothing more. */
  function read(name: string, e: Entry, ran?: number | null): Promise<void> {
    const seq = ++e.read
    const set = (at: number | null) => {
      if (seq !== e.read) return
      e.at = at !== null && at === ran ? null : at
      arm()
    }
    const failed = (err: unknown) => console.error(`Could not tell when ${name} is due`, err)
    try {
      const next = e.task.next()
      if (next instanceof Promise) return next.then(set, failed)
      set(next)
    } catch (err) {
      failed(err)
    }
    return Promise.resolve()
  }

  /** One at a time per task. One that fails waits for the next poke, and never stops another. */
  function start(name: string, e: Entry, late: boolean): void {
    const ran = e.at
    e.at = null
    e.running = true
    const done = () => {
      e.running = false
      void read(name, e, ran)
    }
    const failed = (err: unknown) => {
      e.running = false
      console.error(`Could not run ${name}`, err)
      arm()
    }
    try {
      const out = e.task.run(late)
      if (out instanceof Promise) void out.then(done, failed)
      else done()
    } catch (err) {
      failed(err)
    }
  }

  const poke = async (name?: string): Promise<void> => {
    await Promise.all([...entries].filter(([n]) => !name || n === name).map(([n, e]) => read(n, e)))
  }

  return {
    register(name, task) {
      const e: Entry = { task, at: null, running: false, read: 0 }
      entries.set(name, e)
    },
    poke,
    check() {
      void poke()
      fire()
    },
    stop() {
      stopped = true
      arm()
    }
  }
}

/** A task that's just one time, set by its owner. */
export function alarm(scheduler: Scheduler, name: string, run: () => void): (at: number | null) => void {
  let at: number | null = null
  scheduler.register(name, { next: () => at, run })
  return (to) => {
    at = to
    void scheduler.poke(name)
  }
}
