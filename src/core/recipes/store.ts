import type { Place, Trigger } from '../../shared/plans'
import { cleanScope, type Scope } from '../runs/scope'
import type { Db } from '../store/sqlite'
import { cleanPlace, cleanTrigger } from './clean'

// D-110: recipes, kept in `otty.db` whatever "Remember my chats" says. A damaged row is read back paused.

export interface Step {
  scope: Scope
  brief: string
}

export interface Recipe {
  id: string
  title: string
  brief: string
  trigger: Trigger
  /** One run, or two: the public web first, then the user's things with every way out closed. */
  steps: Step[]
  place: Place
  goalId?: string
  state: 'on' | 'paused'
  /** Why Otty stopped it. Empty when the user did. */
  pausedWhy: string
  misses: number
  /** What it keeps between runs (`run.ts`). */
  memory: string
  nextAt?: number
  lastAt?: number
  createdAt: number
  updatedAt: number
}

export interface RecipeStore {
  list(): Recipe[]
  get(id: string): Recipe | undefined
  put(r: Recipe): void
  remove(id: string): void
}

const COLUMNS = 'id, title, brief, trigger, scope, place, goal_id, state, paused_why, misses, memory, next_at, last_at, created_at, updated_at'

interface Row {
  id: string
  title: string
  brief: string
  trigger: string
  scope: string
  place: string
  goal_id: string | null
  state: string
  paused_why: string
  misses: number
  memory: string
  next_at: number | null
  last_at: number | null
  created_at: number
  updated_at: number
}

const json = (s: string): unknown => {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}

function readSteps(x: unknown): Step[] | null {
  if (!Array.isArray(x) || !x.length || x.length > 2) return null
  const steps = x.map((s: { scope?: unknown; brief?: unknown } | null) => {
    const scope = cleanScope(s?.scope)
    return scope && typeof s?.brief === 'string' ? { scope, brief: s.brief } : null
  })
  return steps.every(Boolean) ? (steps as Step[]) : null
}

function fromRow(r: Row): Recipe {
  const trigger = cleanTrigger(json(r.trigger))
  const steps = readSteps(json(r.scope))
  const sound = trigger && steps
  return {
    id: r.id,
    title: r.title,
    brief: r.brief,
    trigger: trigger ?? { kind: 'time', repeat: { every: 'day' }, time: '08:00' },
    steps: steps ?? [],
    place: cleanPlace(json(r.place)),
    ...(r.goal_id ? { goalId: r.goal_id } : {}),
    state: sound && r.state === 'on' ? 'on' : 'paused',
    pausedWhy: sound ? r.paused_why : 'damaged',
    misses: r.misses,
    memory: r.memory,
    ...(r.next_at !== null ? { nextAt: r.next_at } : {}),
    ...(r.last_at !== null ? { lastAt: r.last_at } : {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

export class SqliteRecipes implements RecipeStore {
  constructor(private db: Db) {}

  list(): Recipe[] {
    return (this.db.prepare(`select ${COLUMNS} from recipes order by created_at, id`).all() as Row[]).map(fromRow)
  }

  get(id: string): Recipe | undefined {
    const row = this.db.prepare(`select ${COLUMNS} from recipes where id = ?`).get(id) as Row | undefined
    return row && fromRow(row)
  }

  put(r: Recipe): void {
    this.db
      .prepare(`insert or replace into recipes(${COLUMNS}) values (${COLUMNS.split(', ').map(() => '?').join(', ')})`)
      .run(r.id, r.title, r.brief, JSON.stringify(r.trigger), JSON.stringify(r.steps), JSON.stringify(r.place), r.goalId ?? null, r.state, r.pausedWhy, r.misses, r.memory, r.nextAt ?? null, r.lastAt ?? null, r.createdAt, r.updatedAt)
  }

  remove(id: string): void {
    this.db.prepare('delete from recipes where id = ?').run(id)
  }
}

export class MemoryRecipes implements RecipeStore {
  private rows = new Map<string, Recipe>()

  list(): Recipe[] {
    return [...this.rows.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map((r) => structuredClone(r))
  }

  get(id: string): Recipe | undefined {
    const r = this.rows.get(id)
    return r && structuredClone(r)
  }

  put(r: Recipe): void {
    this.rows.set(r.id, structuredClone(r))
  }

  remove(id: string): void {
    this.rows.delete(id)
  }
}
