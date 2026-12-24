import { CHANNELS } from '../../shared/api'
import { brain } from '../brain'
import { handle, on, registered, viewOf, type Channel } from './check'

// Every channel the shell didn't answer itself is the brain's: checked here, run there.
export function registerBrain(): void {
  for (const channel of Object.keys(CHANNELS) as Channel[]) {
    if (registered.has(channel)) continue
    const pass = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent, ...args: never[]) => brain.channel(channel, viewOf(e.sender)!, args)
    if ('send' in CHANNELS[channel]) on(channel, (e, ...args: never[]) => void Promise.resolve(pass(e, ...args)).catch((err) => console.error(`Could not do ${channel}`, err)))
    else handle(channel, pass)
  }
}
