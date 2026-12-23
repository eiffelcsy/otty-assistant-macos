/** What a step's button did, whoever ran it: the Mac's hands live in the shell, and the brain only reads the answer. */
export interface ActResult {
  ok: boolean
  /** Shown on the step. */
  message?: string
  /** The button can't work here, so this becomes a step to do by hand. */
  manual?: boolean
}
