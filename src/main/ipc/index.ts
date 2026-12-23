import { registerActivity } from './activity'
import { registerBackup } from './backup'
import { registerChat } from './chat'
import { registerCalendar } from './calendar'
import { registerPouch } from './pouch'
import { registerDocs } from './docs'
import { registerFeatures } from './features'
import { registerConnections } from './connections'
import { registerSettings } from './settings'
import { registerWindows } from './windows'
import { registerWriting } from './writing'

/** Every channel, each checked against `CHANNELS` in `check.ts` before its handler runs (D-44). */
export function registerIpc(): void {
  registerSettings()
  registerChat()
  registerActivity()
  registerConnections()
  registerCalendar()
  registerPouch()
  registerWriting()
  registerDocs()
  registerFeatures()
  registerBackup()
  registerWindows()
}
