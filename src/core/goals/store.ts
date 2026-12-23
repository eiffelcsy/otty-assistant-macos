import type { Who } from '../../shared/plans'
import type { Db } from '../store/sqlite'

// D-110: goals and their steps, kept in `otty.db` whatever "Remember my chats" says.

export interface GoalStep {
  id: string
  title: string
  who: Who
  dueAt?: number
  doneAt?: number
  note: string
}

export interface Goal {
  id: string
  title: string
  why: string
  state: 'active' | 'paused' | 'done' | 'dropped'
  dueAt?: number
  reviewAt?: number
  chatId?: string
  steps: GoalStep[]
  createdAt: number
  /** Moves whenever anything about the goal does, so a stalled one can be told from a busy one. */
  updatedAt: number
}

export interface GoalStore {
  list(): Goal[]
  get(id: string): Goal | undefined
  /** Writes the goal and its steps, in their order. */
  put(g: Goal): void
  remove(id: string): void
}

const GOAL = 'id, title, why, state, due_at, review_at, chat_id, created_at, updated_at'
const STEP = 'id, goal_id, n, title, who, due_at, done_at, note'

interface GoalRow {
  id: string
  title: string
  why: string
  state: Goal['state']
  due_at: number | null
  review_at: number | null
  chat_id: string | null
  created_at: number
  updated_at: number
}

interface StepRow {
  id: string
  title: string
  who: string
  due_at: number | null
  done_at: number | null
  note: string
}

export class SqliteGoals implements GoalStore {
  constructor(private db: Db) {}

  private read(r: GoalRow): Goal {
    const steps = this.db.prepare(`select ${STEP} from goal_steps where goal_id = ? order by n`).all(r.id) as StepRow[]
    return {
      id: r.id,
      title: r.title,
      why: r.why,
      state: r.state,
      ...(r.due_at !== null ? { dueAt: r.due_at } : {}),
      ...(r.review_at !== null ? { reviewAt: r.review_at } : {}),
      ...(r.chat_id ? { chatId: r.chat_id } : {}),
      steps: steps.map((s) => ({ id: s.id, title: s.title, who: s.who === 'otty' ? 'otty' : 'user', ...(s.due_at !== null ? { dueAt: s.due_at } : {}), ...(s.done_at !== null ? { doneAt: s.done_at } : {}), note: s.note })),
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }
  }

  list(): Goal[] {
    return (this.db.prepare(`select ${GOAL} from goals order by created_at, id`).all() as GoalRow[]).map((r) => this.read(r))
  }

  get(id: string): Goal | undefined {
    const row = this.db.prepare(`select ${GOAL} from goals where id = ?`).get(id) as GoalRow | undefined
    return row && this.read(row)
  }

  put(g: Goal): void {
    this.db.exec('begin')
    try {
      this.drop(g.id)
      this.db.prepare(`insert into goals(${GOAL}) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(g.id, g.title, g.why, g.state, g.dueAt ?? null, g.reviewAt ?? null, g.chatId ?? null, g.createdAt, g.updatedAt)
      const step = this.db.prepare(`insert into goal_steps(${STEP}) values (?, ?, ?, ?, ?, ?, ?, ?)`)
      g.steps.forEach((s, n) => step.run(s.id, g.id, n, s.title, s.who, s.dueAt ?? null, s.doneAt ?? null, s.note))
      this.db.exec('commit')
    } catch (err) {
      this.db.exec('rollback')
      throw err
    }
  }

  private drop(id: string): void {
    this.db.prepare('delete from goal_steps where goal_id = ?').run(id)
    this.db.prepare('delete from goals where id = ?').run(id)
  }

  remove(id: string): void {
    this.drop(id)
  }
}

export class MemoryGoals implements GoalStore {
  private rows = new Map<string, Goal>()

  list(): Goal[] {
    return [...this.rows.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map((g) => structuredClone(g))
  }

  get(id: string): Goal | undefined {
    const g = this.rows.get(id)
    return g && structuredClone(g)
  }

  put(g: Goal): void {
    this.rows.set(g.id, structuredClone(g))
  }

  remove(id: string): void {
    this.rows.delete(id)
  }
}
