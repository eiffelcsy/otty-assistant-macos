import type { handlers } from '../../core/brain/channels'
import { handle, on, viewOf } from './check'

// The brain's channels, registered like the shell's own: checked here, run there.
export function registerBrain(brain: typeof handlers): void {
  for (const [channel, { once, fn }] of brain) {
    const run = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent, ...args: never[]) =>
      fn({ view: viewOf(e.sender)!, send: (name, payload) => e.sender.send(name, payload) }, ...args)
    if (once) on(channel, run)
    else handle(channel, run)
  }
}
