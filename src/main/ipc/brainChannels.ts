import { CHANNELS } from '../../shared/api'
import { BrainGone } from '../../core/brain/rpc'
import { brain } from '../brain'
import { handle, on, registered, viewOf, type Channel } from './check'

// Every channel the shell didn't answer itself is the brain's: checked here, run there.
export function registerBrain(): void {
  for (const channel of Object.keys(CHANNELS) as Channel[]) {
    if (registered.has(channel)) continue
    const pass = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent, ...args: never[]) => brain.channel(channel, viewOf(e.sender)!, args)
    if ('send' in CHANNELS[channel]) on(channel, (e, ...args: never[]) => void Promise.resolve(pass(e, ...args)).catch((err) => console.error(`Could not do ${channel}`, err)))
    // What was being read when the brain stopped is asked again, of the new one. A change never is: it may have happened.
    else if (/:(get|list)$/.test(channel))
      handle(channel, (e, ...args: never[]) =>
        (pass(e, ...args) as Promise<unknown>).catch((err: unknown) => {
          if (err instanceof BrainGone) return pass(e, ...args)
          throw err
        })
      )
    else handle(channel, pass)
  }
}
