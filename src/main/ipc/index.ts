import { registerBackup } from './backup'
import { registerChat } from './chat'
import { registerPouch } from './pouch'
import { registerDocs } from './docs'
import { registerSettings } from './settings'
import { registerWindows } from './windows'
import { handlers } from '../../core/brain/channels'
import '../../core/brain/channels/index'
import { registerBrain } from './brainChannels'

/** Every channel, each checked against `CHANNELS` in `check.ts` before its handler runs (D-44). The brain's are in its map. */
export function registerIpc(): void {
  registerSettings()
  registerChat()
  registerPouch()
  registerDocs()
  registerBackup()
  registerWindows()
  registerBrain(handlers)
}
