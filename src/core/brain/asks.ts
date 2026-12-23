import { randomUUID } from 'crypto'
import type { SayPage } from '../../shared/types'
import { shell } from './shell'

// The brain's half of the pool's questions: what each answer does stays here, under an id the shell sends back.

/** Pushed by the shell: working beside the user, or already asking, so nothing unprompted now (D-97). */
export const state = { busy: false }

type Offered = { why: string[]; less: () => number }
const open = new Map<string, { answer: (index: number | null) => void; offered?: Offered }>()

export function askFromPool(question: NonNullable<SayPage['ask']>, otherwise: string, answer: (index: number | null) => void, offered?: Offered, id: string = randomUUID(), quietly = false): void {
  // The pool asks one thing at a time, so whatever was open before is gone.
  open.clear()
  open.set(id, { answer, offered })
  if (!quietly) state.busy = true
  shell().ask(id, question, otherwise, offered?.why, quietly)
}

export function dropAsk(id?: string): void {
  if (id !== undefined && !open.delete(id)) return
  if (id === undefined) open.clear()
  shell().dropAsk(id)
}

export function answered(id: string, index: number | null): void {
  const asked = open.get(id)
  open.delete(id)
  asked?.answer(index)
}

export const less = (id: string): number => open.get(id)?.offered?.less() ?? 0
