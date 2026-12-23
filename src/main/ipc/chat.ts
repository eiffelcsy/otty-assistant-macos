import type { PanelOpenPayload } from '../../shared/types'
import { chatReady } from '../controls'
import { getPanel, getQuick, showPanelByBubble } from '../windows'
import { handle, on } from './check'

export function registerChat(): void {
  on('chat:ready', (e) => chatReady(e.sender.id))
  handle('memory:open', () => {
    getQuick()?.hide()
    getPanel()?.webContents.send('panel:open', { context: null, notice: 'open-memory' } satisfies PanelOpenPayload)
    showPanelByBubble()
  })
}
