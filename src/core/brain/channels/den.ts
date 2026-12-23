import { den } from '../brain'
import { handle } from '../channels'

// D-124: the den (`core/den.ts`). A window sends a promise's words and ids; main keeps every count.
export function registerDen(): void {
  handle('den:get', () => den.page())
  handle('den:eat', () => den.eat())
  handle('den:promise', (_e, words: string, everyDay: boolean) => den.promise(words, everyDay))
  handle('den:tick', (_e, id: string, on: boolean) => den.tick(id, on))
  handle('den:drop', (_e, id: string) => den.drop(id))
  handle('den:reset', () => den.reset())
}
