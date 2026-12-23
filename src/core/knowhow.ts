import type { DatabaseSync } from 'node:sqlite'
import { findRanges, fold, parseQuery } from '../shared/match'
import { maskSecrets } from '../shared/secrets'
import { database } from './store'

// Know-how that stays (D-113): steps that worked here before, by app and version. Saved only when Guide me finished
// them, so it's what really worked. Controls only: never anything the user typed into an app.

export interface KnowhowStep {
  text: string
  target?: string
}

export interface Knowhow {
  app: string
  version: string
  /** The user's question, masked and cut short. */
  task: string
  steps: KnowhowStep[]
  source: string
  worked: number
  failed: number
}

type Saved = Pick<Knowhow, 'app' | 'version' | 'task' | 'steps' | 'source'>

export interface KnowhowStore {
  worked(k: Saved): void
  /** A guide got stuck: counts against what's already saved for this task. */
  failed(app: string, task: string): void
  /** Everything saved for one app, newest first. */
  forApp(app: string): Knowhow[]
  clear(): void
}

export const taskWords = (question: string): string => maskSecrets(question.replace(/\s+/g, ' ').trim()).text.slice(0, 120)

export class SqliteKnowhow implements KnowhowStore {
  constructor(private db: DatabaseSync) {}

  worked(k: Saved): void {
    const steps = JSON.stringify(k.steps)
    const hit = this.db
      .prepare('update knowhow set version = ?, steps = ?, source = ?, worked = worked + 1, at = ? where app = ? and task = ?')
      .run(k.version, steps, k.source, Date.now(), k.app, k.task)
    if (!hit.changes) this.db.prepare('insert into knowhow(app, version, task, steps, source, worked, failed, at) values (?, ?, ?, ?, ?, 1, 0, ?)').run(k.app, k.version, k.task, steps, k.source, Date.now())
  }

  failed(app: string, task: string): void {
    this.db.prepare('update knowhow set failed = failed + 1 where app = ? and task = ?').run(app, task)
  }

  forApp(app: string): Knowhow[] {
    const rows = this.db.prepare('select app, version, task, steps, source, worked, failed from knowhow where app = ? order by at desc, id desc limit 200').all(app) as unknown as (Omit<Knowhow, 'steps'> & { steps: string })[]
    return rows.map((r) => ({ ...r, steps: parseSteps(r.steps) }))
  }

  clear(): void {
    this.db.exec('delete from knowhow')
  }
}

function parseSteps(json: string): KnowhowStep[] {
  try {
    const list: unknown = JSON.parse(json)
    return Array.isArray(list) ? (list as KnowhowStep[]).filter((s) => typeof s?.text === 'string') : []
  } catch {
    return []
  }
}

/** With the database unavailable: kept while Otty runs. */
export class MemoryKnowhow implements KnowhowStore {
  private rows: Knowhow[] = []

  worked(k: Saved): void {
    const old = this.rows.find((r) => r.app === k.app && r.task === k.task)
    this.rows = [{ ...k, worked: (old?.worked ?? 0) + 1, failed: old?.failed ?? 0 }, ...this.rows.filter((r) => r !== old)]
  }

  failed(app: string, task: string): void {
    for (const r of this.rows) if (r.app === app && r.task === task) r.failed++
  }

  forApp(app: string): Knowhow[] {
    return this.rows.filter((r) => r.app === app).map((r) => ({ ...r }))
  }

  clear(): void {
    this.rows = []
  }
}

/** Words too common to say two questions are about the same thing. */
const SMALL = new Set(['how', 'do', 'i', 'can', 'to', 'the', 'a', 'an', 'in', 'on', 'of', 'my', 'me', 'is', 'it', 'this', 'where', 'what', 'and', 'for', 'with', 'should', 'would'])

/** The best two for this question: at least half its telling words, and worked more often than not. */
export function bestKnowhow(rows: Knowhow[], question: string): Knowhow[] {
  const terms = parseQuery(fold(question).replace(/[?.,!:;？。，]/g, ' ')).filter((t) => !SMALL.has(t))
  if (!terms.length) return []
  return rows
    .filter((r) => r.worked > r.failed)
    .map((r) => ({ r, hits: terms.filter((t) => findRanges(r.task, [t]).length).length }))
    .filter((x) => x.hits * 2 >= terms.length)
    .sort((a, b) => b.hits - a.hits || b.r.worked - b.r.failed - (a.r.worked - a.r.failed))
    .slice(0, 2)
    .map((x) => x.r)
}

/** For the turn's note, never the system prompt. The labels were read off a screen, so the screen wins. */
export function knowhowNote(rows: Knowhow[], app: string): string {
  if (!rows.length) return ''
  const one = (k: Knowhow) => `${k.task}${k.version ? ` (version ${k.version})` : ''}: ${k.steps.map((s, i) => `${i + 1}. ${s.text}${s.target ? ` [${s.target}]` : ''}`).join(' ')}`
  return `[Steps that worked before in ${app}: ${rows.map(one).join(' | ')}. The screen wins over these.]`
}

let store: KnowhowStore | null = null

export function knowhowStore(): KnowhowStore {
  if (!store) {
    try {
      store = new SqliteKnowhow(database())
    } catch (err) {
      console.error('Could not open what Otty knows how to do', err)
      store = new MemoryKnowhow()
    }
  }
  return store
}
