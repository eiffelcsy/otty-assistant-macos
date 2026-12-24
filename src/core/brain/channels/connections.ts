import type { ConnectRequest } from '../../../shared/types'
import * as links from '../../connections'
import { day } from '../brain'
import { handle } from '../channels'

// D-54: Settings › Connections and the chat's connection card. The work is in `connections/`; this only routes.
export function registerConnections(): void {
  handle('connections:list', () => links.connectionsState())
  // Home's day is read afresh once a source comes or goes (D-105).
  handle('connections:connect', (_e, req: ConnectRequest) => links.connect(req).finally(day.forget))
  handle('connections:cancel', () => {
    links.cancelConnect()
  })
  handle('connections:tool', (_e, id: string, tool: string, on: boolean) => links.setTool(id, tool, on))
  handle('connections:recheck', (_e, id: string) => links.recheck(id))
  handle('connections:writes', (_e, id: string, on: boolean) => links.setWrites(id, on))
  handle('connections:sign-in', (_e, id: string) => links.signInAgain(id))
  handle('connections:remove', (_e, id: string) => links.removeConnection(id).finally(day.forget))
}
