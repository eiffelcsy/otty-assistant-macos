import type { Channel, View } from '../../shared/api'

// The channels whose handlers are the brain's. The shell checks every message first (D-44), then calls these.

export interface From {
  view: View
  send(channel: string, payload: unknown): void
}

type Handler = (from: From, ...args: never[]) => unknown

export const handlers = new Map<Channel, { once: boolean; fn: Handler }>()

/** A call with a reply. */
export const handle = (channel: Channel, fn: Handler): void => void handlers.set(channel, { once: false, fn })

/** A message with no reply. */
export const on = (channel: Channel, fn: Handler): void => void handlers.set(channel, { once: true, fn })
