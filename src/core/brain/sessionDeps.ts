import { actions } from '../ledger'
import { keepHidden } from '../hiddenLines'
import { shell } from './shell'
import type { MacHands } from '../tools'
import { fileChanges } from './fileChanges'
import { activeProfile, activeProvider } from '../providers'
import { memoryStore } from '../memory'
import { recallIndex } from '../recall'
import { slipStore } from '../slips'
import { getStored } from '../settings'
import { chatStore, pruneOldChats } from '../store'
import { eventStore } from '../calendar/hub'
import { featureStore } from '../features/hub'
import { docStore } from '../docs/hub'
import { pictureSetup } from '../settings'
import { pictureShelf } from './pictures'
import type { SessionDeps } from '../llm'
import { knowhowStore } from '../knowhow'
import { routineStore } from '../routines/store'

// D-45: what a chat session reaches outside itself, wired to the app's real settings, stores and model service.
// `ChatSession` only ever goes through these, so a test or another kind of run can hand it its own.
/** Esc while the paw is held: the shell can't be handed a function, so it says so afterwards. */
let escaped: (() => void) | undefined
export const pointEsc = (): void => escaped?.()
const point: NonNullable<MacHands['point']> = (found, words, risky, onEsc) => {
  escaped = onEsc
  shell().mac.point(found, words, risky, Boolean(onEsc))
}

export const liveDeps: SessionDeps = {
  settings: getStored,
  chats: chatStore,
  pruneChats: pruneOldChats,
  memory: memoryStore,
  slips: slipStore,
  profile: activeProfile,
  provider: activeProvider,
  ledger: actions,
  keepHidden,
  recall: (question, q) => recallIndex().search(question, q),
  mac: new Proxy({} as MacHands, { get: (_, name) => (name === 'point' ? point : Reflect.get(shell().mac, name)) }),
  fileChanges,
  eventStore,
  features: featureStore,
  docs: docStore,
  knowhow: knowhowStore,
  routines: routineStore,
  pictures: { setup: () => pictureSetup(), shelf: pictureShelf }
}
