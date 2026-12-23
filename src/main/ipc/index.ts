import { registerActivity } from './activity'
import { registerBackup } from './backup'
import { registerChat } from './chat'
import { registerCalendar } from './calendar'
import { registerPouch } from './pouch'
import { registerPlans } from './plans'
import { registerDen } from './den'
import { registerDocs } from './docs'
import { registerFeatures } from './features'
import { registerConnections } from './connections'
import { registerFolders } from './folders'
import { registerSettings } from './settings'
import { registerWindows } from './windows'
import { registerWhy } from './why'
import { registerWriting } from './writing'

/** Every channel, each checked against `CHANNELS` in `check.ts` before its handler runs (D-44). */
export function registerIpc(): void {
  registerSettings()
  registerChat()
  registerActivity()
  registerConnections()
  registerFolders()
  registerCalendar()
  registerPouch()
  registerPlans()
  registerWhy()
  registerWriting()
  registerDocs()
  registerFeatures()
  registerBackup()
  registerDen()
  registerWindows()
}
