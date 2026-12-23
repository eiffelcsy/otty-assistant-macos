import { createSealed } from '../sandbox/host'
import type { HostFns, Sealed } from '../sandbox/types'
import { alarm, createScheduler, type Scheduler } from '../runs/scheduler'
import { cleanManifest, cleanNode, plain, type Json, type Manifest, type Node } from '../../shared/features/kit'
import { dueTimes, noTimers, type TimerState } from './timers'
import type { FeatureRow, FeatureStore } from './store'

// The feature host (D-55). A feature is one module run sealed off (D-119); this is its only way to anything. Each call
// gets the state and gives a new one, so the instance can be thrown away whenever it's idle. No electron.

export const STATE_MAX = 200_000
const KEYS_MAX = 100
export const NOTIFY_A_DAY = 12
export const ASK_A_DAY = 20
const IDLE_MS = 60_000
const BROKEN_AFTER = 3
const BROKEN_WITHIN = 10 * 60_000
const LIMITS = { time: 500, memory: 16 * 1024 * 1024, output: STATE_MAX }

/** The feature's code, wrapped: `otty` is all it can reach, and `run` hands each call its time. */
export const wrapped = (code: string): string => `
let __now = 0
Date.now = () => __now
const otty = Object.freeze({
  now: () => __now,
  store: Object.freeze({ get: (key) => host.storeGet({ key }), set: (key, value) => host.storeSet({ key, value }) }),
  timer: Object.freeze({ start: (id, seconds) => host.timerStart({ id, seconds }), stop: (id) => host.timerStop({ id }) }),
  notify: (text) => host.notify({ text }),
  ask: (question) => host.ask({ question }),
  calendar: Object.freeze({ today: () => host.calendarToday() }),
  cheer: () => host.cheer()
})
;(() => {
${code}
})()
{
  const mine = Object.assign({}, exports)
  exports.has = (name) => typeof mine[name] === 'function'
  exports.run = ({ fn, args, now }) => {
    __now = now
    return mine[fn](...args)
  }
}
`

export interface HostDeps {
  store(): FeatureStore
  /** One answer in words. It refuses by throwing. */
  ask(question: string, name: string): Promise<string>
  notify(id: string, name: string, text: string): void
  calendarToday(): Promise<Json>
  cheer(): void
  paused(): boolean
  /** A feature or its page changed, so windows ask again. */
  changed(id: string): void
  now?: () => number
  scheduler?: Scheduler
}

export interface Counts {
  notified: number
  asked: number
  day: string
  today: { notified: number; asked: number }
}

export type FeatureView = { tree: Node } | { broken: string }

/** Where a run of a feature keeps things: the database, or memory for a preview and the builder's checks. */
export interface Notes {
  data(key: string): string | undefined
  setData(key: string, value: string | null): void
  keys(): string[]
}

export function memoryNotes(): Notes {
  const kept = new Map<string, string>()
  return { data: (k) => kept.get(k), setData: (k, v) => {
      if (v === null) kept.delete(k)
      else kept.set(k, v)
    }, keys: () => [...kept.keys()] }
}

const json = <T>(text: string | undefined, fallback: T): T => {
  try {
    return text === undefined ? fallback : (JSON.parse(text) as T)
  } catch {
    return fallback
  }
}

const arg = (a: Json): Record<string, Json> => (a && typeof a === 'object' && !Array.isArray(a) ? a : {})
/** What a feature handed over as text; anything else is nothing. */
const words = (v: Json | undefined): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

/** The feature's own notes, which is all `otty.store` can see: a key is never more than a name under `k:`. */
function storeFns(notes: Notes): HostFns {
  return {
    storeGet: (a) => json<Json>(notes.data(`k:${words(arg(a).key).slice(0, 80)}`), null),
    storeSet: (a) => {
      const key = `k:${words(arg(a).key).slice(0, 80)}`
      const value = arg(a).value === undefined ? null : arg(a).value
      const text = JSON.stringify(value)
      if (text.length > STATE_MAX) throw new Error('That is too much to keep.')
      if (value !== null && notes.data(key) === undefined && notes.keys().filter((k) => k.startsWith('k:')).length >= KEYS_MAX) throw new Error('Too many things are kept.')
      notes.setData(key, value === null ? null : text)
      return null
    }
  }
}

/** Only what the manifest declares is there to call. */
export function hostFns(manifest: Manifest, all: HostFns): HostFns {
  const uses: Record<string, string[]> = { storage: ['storeGet', 'storeSet'], timer: ['timerStart', 'timerStop'], notify: ['notify'], ask: ['ask'], calendar: ['calendarToday'] }
  const names = [...manifest.uses.flatMap((u) => uses[u] ?? []), 'cheer']
  return Object.fromEntries(names.filter((n) => all[n]).map((n) => [n, all[n]]))
}

/** A preview reaches nothing real: it keeps in memory, rings nothing and asks nobody. */
export function pretendFns(notes: Notes): HostFns {
  return {
    ...storeFns(notes),
    timerStart: () => null,
    timerStop: () => null,
    notify: () => null,
    ask: () => 'This is only a preview.',
    calendarToday: () => [],
    cheer: () => null
  }
}

/** One run of a feature's code and its state. */
export class Runner {
  private state: Json = null
  private started = false
  private constructor(
    private sealed: Sealed,
    private notes: Notes,
    private now: () => number
  ) {}

  static async open(manifest: Manifest, code: string, fns: HostFns, notes: Notes, now: () => number): Promise<Runner> {
    const sealed = await createSealed({ code: wrapped(code), host: hostFns(manifest, fns), limits: LIMITS })
    return new Runner(sealed, notes, now)
  }

  dispose(): void {
    this.sealed.dispose()
  }

  private async call(fn: string, ...args: Json[]): Promise<Json> {
    const out = await this.sealed.call('run', { fn, args, now: this.now() })
    if (!out.ok) throw new Error(out.message)
    return out.value
  }

  async has(name: string): Promise<boolean> {
    const out = await this.sealed.call('has', name)
    if (!out.ok) throw new Error(out.message)
    return out.value === true
  }

  private keep(next: Json): void {
    // Nothing returned leaves the state as it was.
    if (next === null) return
    const text = JSON.stringify(next)
    if (text.length > STATE_MAX) throw new Error('The state is over 200 KB.')
    this.state = next
    this.notes.setData('state', text)
  }

  private async load(): Promise<void> {
    if (this.started) return
    const saved = this.notes.data('state')
    if (saved !== undefined) this.state = json<Json>(saved, null)
    else this.keep(await this.call('start', { now: this.now() }))
    this.started = true
  }

  async view(): Promise<Node> {
    await this.load()
    return cleanNode(await this.call('view', this.state))
  }

  async home(): Promise<Node> {
    await this.load()
    return cleanNode(await this.call('home', this.state))
  }

  async on(event: string, value: Json): Promise<void> {
    await this.load()
    this.keep(await this.call('on', this.state, event, value))
  }

  async tick(timer: string): Promise<void> {
    await this.load()
    if (await this.has('tick')) this.keep(await this.call('tick', this.state, timer, this.now()))
  }
}

export function createFeatureHost(deps: HostDeps) {
  const now = deps.now ?? Date.now
  const store = (): FeatureStore => deps.store()
  const live = new Map<string, { runner: Promise<Runner>; idle?: ReturnType<typeof setTimeout> }>()
  const queues = new Map<string, Promise<unknown>>()
  const failures = new Map<string, number[]>()

  const notesOf = (id: string): Notes => ({
    data: (k) => store().data(id, k),
    setData: (k, v) => store().setData(id, k, v),
    keys: () => store().dataKeys(id)
  })
  const manifestOf = (id: string, n: number): { manifest: Manifest; code: string } | null => {
    const v = store()
      .versions(id)
      .find((x) => x.n === n)
    try {
      // Checked again, so a damaged row can't widen what a feature reaches.
      return v ? { manifest: cleanManifest(JSON.parse(v.manifest)), code: v.code } : null
    } catch {
      return null
    }
  }
  const timersOf = (id: string): TimerState => ({ ...noTimers(), ...json<Partial<TimerState>>(store().data(id, 'timers'), {}) })
  const saveTimers = (id: string, t: TimerState): void => store().setData(id, 'timers', JSON.stringify(t))

  const counts = (id: string): Counts => {
    const day = new Date(now()).toDateString()
    const c = json<Counts>(store().data(id, 'counts'), { notified: 0, asked: 0, day, today: { notified: 0, asked: 0 } })
    return c.day === day ? c : { ...c, day, today: { notified: 0, asked: 0 } }
  }
  /** Counts one, or refuses past the day's limit. */
  const spend = (id: string, what: 'notified' | 'asked', max: number): void => {
    const c = counts(id)
    if (c.today[what] >= max) throw new Error('That has been used enough for today.')
    c.today[what]++
    c[what]++
    store().setData(id, 'counts', JSON.stringify(c))
  }

  const realFns = (row: FeatureRow): HostFns => {
    const { id } = row
    const timer = (a: Json): string => {
      const t = words(arg(a).id)
      if (!/^[\w-]{1,40}$/.test(t)) throw new Error('A timer needs a short id.')
      return t
    }
    return {
      ...storeFns(notesOf(id)),
      timerStart: (a) => {
        const seconds = Number(arg(a).seconds)
        if (!(seconds >= 1 && seconds <= 7 * 86_400)) throw new Error('A timer runs from 1 second to 7 days.')
        const t = timersOf(id)
        const key = timer(a)
        if (!(key in t.once) && Object.keys(t.once).length >= 10) throw new Error('Too many timers.')
        t.once[key] = now() + seconds * 1000
        saveTimers(id, t)
        void ring(now())
        return null
      },
      timerStop: (a) => {
        const t = timersOf(id)
        delete t.once[timer(a)]
        saveTimers(id, t)
        void ring(now())
        return null
      },
      notify: (a) => {
        const text = plain(words(arg(a).text), 80).trim()
        if (!text) return null
        spend(id, 'notified', NOTIFY_A_DAY)
        deps.notify(id, row.name, text)
        return null
      },
      ask: async (a) => {
        const question = words(arg(a).question).slice(0, 2_000)
        if (!question.trim()) return ''
        spend(id, 'asked', ASK_A_DAY)
        return (await deps.ask(question, row.name)).slice(0, 4_000)
      },
      calendarToday: () => deps.calendarToday(),
      cheer: () => {
        deps.cheer()
        return null
      }
    }
  }

  function dispose(id: string): void {
    const at = live.get(id)
    if (!at) return
    live.delete(id)
    clearTimeout(at.idle)
    void at.runner.then((r) => r.dispose()).catch(() => {})
  }

  function runner(row: FeatureRow): Promise<Runner> {
    let at = live.get(row.id)
    if (!at) {
      const v = manifestOf(row.id, row.version)
      if (!v) return Promise.reject(new Error('The feature is damaged.'))
      at = { runner: Runner.open(v.manifest, v.code, realFns(row), notesOf(row.id), now) }
      live.set(row.id, at)
    }
    clearTimeout(at.idle)
    at.idle = setTimeout(() => dispose(row.id), IDLE_MS)
    at.idle.unref?.()
    return at.runner
  }

  /** One call at a time per feature. A third failure in ten minutes turns it off. */
  function inTurn<T>(id: string, work: (r: Runner, row: FeatureRow) => Promise<T>): Promise<T | null> {
    const next = (queues.get(id) ?? Promise.resolve()).then(async () => {
      const row = store().get(id)
      if (!row || row.state !== 'on') return null
      try {
        return await work(await runner(row), row)
      } catch (err) {
        console.error('Could not run a feature', (err as Error).message)
        dispose(id)
        const recent = [...(failures.get(id) ?? []), now()].filter((t) => now() - t < BROKEN_WITHIN)
        failures.set(id, recent)
        if (recent.length >= BROKEN_AFTER) {
          store().update(id, { state: 'broken' }, now())
          failures.delete(id)
          deps.changed(id)
        }
        return null
      }
    })
    queues.set(id, next.catch(() => {}))
    return next
  }

  const soonest = (): { id: string; timer: string; at: number }[] =>
    store()
      .list()
      .filter((f) => f.state === 'on')
      .flatMap((f) => {
        const v = manifestOf(f.id, f.version)
        return v ? dueTimes(v.manifest, timersOf(f.id)).map(([timer, at]) => ({ id: f.id, timer, at })) : []
      })

  const wake = alarm(deps.scheduler ?? createScheduler({ now }), 'features', () => void runDue())
  /** Sets the one timer for the soonest due. While Otty is paused, nothing rings. */
  async function ring(from = now()): Promise<void> {
    const due = deps.paused() ? [] : soonest()
    wake(due.length ? Math.max(from, Math.min(...due.map((d) => d.at))) : null)
  }

  async function runDue(): Promise<void> {
    if (!deps.paused()) {
      for (const d of soonest().filter((x) => x.at <= now())) {
        const t = timersOf(d.id)
        if (d.timer in t.once) delete t.once[d.timer]
        else t.last[d.timer] = now()
        saveTimers(d.id, t)
        await inTurn(d.id, (r) => r.tick(d.timer))
        deps.changed(d.id)
      }
    }
    await ring()
  }

  /** Declared timers count from when the feature is turned on or updated. */
  function startTimers(id: string, n: number): void {
    const v = manifestOf(id, n)
    const t = timersOf(id)
    t.last = Object.fromEntries((v?.manifest.timers ?? []).map((x) => [x.id, t.last[x.id] ?? now()]))
    saveTimers(id, t)
  }

  const previews = new Map<string, Promise<Runner>>()
  const endPreviews = (id: string): void => {
    for (const [key, r] of previews)
      if (key.startsWith(`${id}@`)) {
        previews.delete(key)
        void r.then((x) => x.dispose()).catch(() => {})
      }
  }

  async function view(id: string): Promise<FeatureView> {
    const tree = await inTurn(id, (r) => r.view())
    return tree ? { tree } : { broken: store().get(id)?.state ?? 'gone' }
  }

  return {
    store,
    manifestOf,
    counts,
    start: () => ring(),
    /** Timers again, after Pause changes or a wake. */
    recheck: () => ring(),
    runDue,

    view,

    async event(id: string, event: string, value: Json): Promise<FeatureView> {
      await inTurn(id, (r) => r.on(event, value))
      return view(id)
    },

    async home(id: string): Promise<Node | null> {
      return inTurn(id, (r) => r.home())
    },

    /** The card's live preview: the version's own code with nothing real behind it, and nothing saved. */
    async preview(id: string, n: number, event?: { event: string; value: Json }): Promise<FeatureView> {
      const key = `${id}@${n}`
      const v = manifestOf(id, n)
      if (!v) return { broken: 'gone' }
      let at = previews.get(key)
      if (!at || !event) {
        void at?.then((r) => r.dispose()).catch(() => {})
        const notes = memoryNotes()
        at = Runner.open(v.manifest, v.code, pretendFns(notes), notes, now)
        previews.set(key, at)
        if (previews.size > 4) endPreviews(previews.keys().next().value!.split('@')[0])
      }
      try {
        const r = await at
        if (event) await r.on(event.event, event.value)
        return { tree: await r.view() }
      } catch (err) {
        console.error('Could not preview a feature', (err as Error).message)
        previews.delete(key)
        return { broken: 'broken' }
      }
    },

    /** Add it, Update, or Go back: this version is the one that runs. Its state and notes stay. */
    use(id: string, n: number): boolean {
      const v = manifestOf(id, n)
      const row = store().get(id)
      if (!v || !row) return false
      dispose(id)
      endPreviews(id)
      failures.delete(id)
      store().update(id, { version: n, name: v.manifest.name, icon: v.manifest.icon, state: row.state === 'off' ? 'off' : 'on' }, now())
      startTimers(id, n)
      void ring()
      deps.changed(id)
      return true
    },

    /** Not now: a draft goes, or just the version offered for one already added. */
    dismiss(id: string, n: number): void {
      const row = store().get(id)
      if (!row) return
      endPreviews(id)
      if (row.state === 'draft') store().remove(id)
      else if (n !== row.version) store().dropVersion(id, n)
      deps.changed(id)
    },

    setOn(id: string, on: boolean): void {
      const row = store().get(id)
      if (!row || row.state === 'draft') return
      dispose(id)
      failures.delete(id)
      store().update(id, { state: on ? 'on' : 'off' }, now())
      if (on) {
        saveTimers(id, noTimers())
        startTimers(id, row.version)
      }
      void ring()
      deps.changed(id)
    },

    remove(id: string): void {
      dispose(id)
      endPreviews(id)
      failures.delete(id)
      queues.delete(id)
      store().remove(id)
      void ring()
      deps.changed(id)
    },

    close(): void {
      for (const id of live.keys()) dispose(id)
      for (const key of previews.keys()) endPreviews(key.split('@')[0])
    }
  }
}

export type FeatureHost = ReturnType<typeof createFeatureHost>
