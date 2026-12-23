import { createContext } from 'react'

/** Opens a document's page (D-118). Null where there's no page to open, as in the quick view. */
export const DocsContext = createContext<((id: string) => void) | null>(null)
