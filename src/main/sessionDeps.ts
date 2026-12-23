import { actions } from '../core/ledger'
import { keepHidden } from '../core/hiddenLines'
import { macHands } from './macHands'
import { fileChanges } from './fileChanges'
import { activeProfile, activeProvider } from '../core/providers'
import { memoryStore } from '../core/memory'
import { recallIndex } from '../core/recall'
import { slipStore } from '../core/slips'
import { getStored } from '../core/settings'
import { chatStore, pruneOldChats } from '../core/store'
import { eventStore } from '../core/calendar/hub'
import { featureStore } from '../core/features/hub'
import { docStore } from '../core/docs/hub'
import { pictureSetup } from '../core/settings'
import { pictureShelf } from './pictures'
import type { SessionDeps } from '../core/llm'
import { knowhowStore } from '../core/knowhow'
import { routineStore } from '../core/routines/store'

// D-45: what a chat session reaches outside itself, wired to the app's real settings, stores and model service.
// `ChatSession` only ever goes through these, so a test or another kind of run can hand it its own.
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
  mac: macHands,
  fileChanges,
  eventStore,
  features: featureStore,
  docs: docStore,
  knowhow: knowhowStore,
  routines: routineStore,
  pictures: { setup: () => pictureSetup(), shelf: pictureShelf }
}
