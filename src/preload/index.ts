import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { CHANNELS, EVENTS } from '../shared/api'
import type { ChatEvent, OttyApi } from '../shared/types'

/** Which window typed a draft, so its own echo is skipped. Random per window, and never leaves the preload. */
const DRAFTS_FROM = Math.random().toString(36).slice(2)

function listen<T>(channel: string, cb: (v: T) => void): () => void {
  const handler = (_e: Electron.IpcRendererEvent, v: T) => cb(v)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

/**
 * A capture can reach a window before its page has subscribed (a shortcut pressed just after launch), and an
 * ipcRenderer message with no listener is gone. The preload runs first, so it keeps such messages, a few at most,
 * and hands them to the first subscriber.
 */
const HELD = 4
const held = new Map<string, unknown[]>()
const subscribers = new Map<string, number>()
for (const [channel, spec] of Object.entries(EVENTS)) {
  if (!('held' in spec)) continue
  held.set(channel, [])
  ipcRenderer.on(channel, (_e, v: unknown) => {
    if (subscribers.get(channel)) return
    const waiting = held.get(channel)!
    waiting.push(v)
    if (waiting.length > HELD) waiting.shift()
  })
}

function listenHeld<T>(channel: string, cb: (v: T) => void): () => void {
  subscribers.set(channel, (subscribers.get(channel) ?? 0) + 1)
  const off = listen(channel, cb)
  const waiting = held.get(channel)!.splice(0) as T[]
  if (waiting.length) queueMicrotask(() => waiting.forEach(cb))
  return () => {
    subscribers.set(channel, (subscribers.get(channel) ?? 1) - 1)
    off()
  }
}

// D-90 stage 3: every method comes from the table in `shared/api.ts`, which main checks against too.
const api: Record<string, unknown> = {}
for (const [channel, spec] of Object.entries(CHANNELS))
  api[spec.method] = 'send' in spec ? (...a: unknown[]) => ipcRenderer.send(channel, ...a) : (...a: unknown[]) => ipcRenderer.invoke(channel, ...a)
for (const [channel, spec] of Object.entries(EVENTS)) api[spec.method] = (cb: (v: unknown) => void) => ('held' in spec ? listenHeld : listen)(channel, cb)

// The few that need the preload's own hands.
const own: Pick<OttyApi, 'setDraft' | 'dropFiles' | 'onChatEvent'> = {
  setDraft: (text) => ipcRenderer.send('chat:draft', text, DRAFTS_FROM),
  dropFiles: (files) => ipcRenderer.invoke('files:register', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
  // A draft this window typed comes back to every window; this one already has it (D-62).
  onChatEvent: (cb) => listen<ChatEvent>('chat:event', (e) => (e.type === 'draft' && e.from === DRAFTS_FROM ? undefined : cb(e)))
}

const otty = { ...api, ...own } as OttyApi
contextBridge.exposeInMainWorld('otty', otty)
