import { app, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { CHANNELS, plain, type Channel, type View } from '../../shared/api'

// D-44: a compromised renderer is what the sandbox is for, so main checks everything a window sends against the one
// table in `shared/api.ts` (D-90 stage 3): which views may use a channel and what each argument must be. `handle` and
// `on` refuse a message from another view or a subframe, or with an argument that doesn't fit or isn't plain JSON,
// with a log line and no answer the UI could show. A reply that isn't plain JSON is a bug: it throws in development
// (and so in smoke) and is logged in the installed app. A rule test fails on any `ipcMain.handle` or `ipcMain.on`
// outside this file.

export { CHANNELS, SETTABLE, type Channel, type View } from '../../shared/api'

const views = new WeakMap<WebContents, View>()
/** The channels the shell answers itself; the rest go to the brain. */
export const registered = new Set<Channel>()

/** Called as each window loads its page, so a message can be traced to the view that sent it. */
export function setView(contents: WebContents, view: View): void {
  views.set(contents, view)
}

export const viewOf = (contents: WebContents): View | undefined => views.get(contents)

/** Why a message is refused, or null when it may go ahead. */
export function refusal(channel: Channel, e: Pick<IpcMainEvent, 'sender' | 'senderFrame'>, args: unknown[]): string | null {
  const spec = CHANNELS[channel]
  const view = views.get(e.sender)
  if (!view || !(spec.views as readonly View[]).includes(view)) return `not for the ${view ?? 'unknown'} view`
  if (!e.senderFrame || e.senderFrame !== e.sender.mainFrame) return 'not from the page itself'
  if (args.length > spec.args.length) return 'too many arguments'
  if (!args.every((a) => plain(a))) return 'not plain JSON'
  const bad = spec.args.findIndex((guard, i) => !guard(args[i]))
  return bad === -1 ? null : `argument ${bad + 1} doesn't fit`
}

/** `ipcMain.handle`, checked first. A refused message resolves to undefined. */
export function handle(channel: Channel, fn: (e: IpcMainInvokeEvent, ...args: never[]) => unknown): void {
  registered.add(channel)
  ipcMain.handle(channel, (e, ...args: unknown[]) => {
    const why = refusal(channel, e, args)
    if (why) {
      console.warn(`Refused ${channel}: ${why}`)
      return
    }
    const reply = (fn as (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown)(e, ...args)
    return reply instanceof Promise ? reply.then((r) => checkedReply(channel, r)) : checkedReply(channel, reply)
  })
}

/** `ipcMain.on`, checked first. */
export function on(channel: Channel, fn: (e: IpcMainEvent, ...args: never[]) => unknown): void {
  registered.add(channel)
  ipcMain.on(channel, (e, ...args: unknown[]) => {
    const why = refusal(channel, e, args)
    if (!why) (fn as (e: IpcMainEvent, ...a: unknown[]) => unknown)(e, ...args)
    else console.warn(`Refused ${channel}: ${why}`)
  })
}

/** D-90: a reply crosses as plain JSON, so it could cross a socket. Loud while developing, a log line once installed. */
function checkedReply<T>(channel: Channel, reply: T): T {
  if (plain(reply)) return reply
  if (!app.isPackaged) throw new Error(`${channel} replied with something that isn't plain JSON`)
  console.error(`${channel} replied with something that isn't plain JSON`)
  return reply
}
