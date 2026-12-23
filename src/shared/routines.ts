import type { StepTarget } from './types'

// Routines (D-123): the steps the user showed Otty by clicking through them. Plain JSON. Controls only, never words
// typed into an app.

export interface RoutineStep {
  text: string
  target?: StepTarget
  /** The user's to do: Otty never presses it. */
  you?: true
}

export interface Routine {
  id: string
  title: string
  app: string
  steps: RoutineStep[]
}

export interface RoutineView {
  id: string
  title: string
  /** "Pages · 4 steps". */
  line: string
}

/** What was just watched, shown for the user to check. Nothing of it is kept until Save. */
export interface TeachDraft {
  title: string
  app: string
  steps: { text: string; you: boolean; locked: boolean }[]
}

/** What Save sends back: which of the draft's steps, in what order, in what words. */
export interface TeachSave {
  title: string
  steps: { from: number; text: string; you: boolean }[]
}
