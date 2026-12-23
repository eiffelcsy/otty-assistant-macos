import { createContext } from 'react'

/** D-55: "Change something…" on a feature's card. Null where there's no message box to put words in. */
export const FeatureAsk = createContext<((name: string) => void) | null>(null)
