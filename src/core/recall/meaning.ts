// Turning words into vectors that sit close when they mean the same (D-112). The Mac's is `tools/otty-meaning`,
// plugged in by the shell (D-90); another machine may bring its own. With none, recall searches words only.

export type MeaningLang = 'en' | 'zh'

export interface Embedded {
  /** Vectors are only ever compared with others of the same model. */
  model: string
  /** Below this, two of this model's vectors aren't about the same thing. */
  floor: number
  /** L2-normalised (or close), one per text. */
  vectors: Float32Array[]
}

export interface Meaning {
  /** Null when it can't do this language, or failed. */
  embed(texts: string[], lang: MeaningLang): Promise<Embedded | null>
}

let meaning: Meaning | null = null

export function setMeaning(m: Meaning | null): void {
  meaning = m
}

export const getMeaning = (): Meaning | null => meaning
