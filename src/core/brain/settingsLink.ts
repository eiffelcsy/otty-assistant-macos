import { randomUUID } from 'crypto'
import { getStored, lockedValues, mergeStored, type SettingsBackend, type StoredSettings } from '../settings'

// D-90: one settings file, two copies. The Mac's is the real one. The brain's starts from the text it's handed and
// sends each change back, as the top-level keys that differ from the last text both had. The Keychain is only the
// Mac's: it sends each locked value unlocked, and the brain stands a `pending:` marker in for a new secret until the
// Mac has locked it. A marker never reaches the file, and a secret is never logged.

export interface SettingsMessage {
  patch: Partial<StoredSettings>
  gone: string[]
  /** From the brain: marker to secret. From the Mac: locked value to secret. */
  secrets: Record<string, string>
  /** The brain's messages are numbered. */
  n?: number
  /** The last of the brain's messages the Mac had taken when it sent this. */
  seen?: number
  /** A secret in that message couldn't be locked, so what held it wasn't kept. */
  failed?: true
}

export interface SettingsStart {
  text: string
  /** Locked value to secret. */
  secrets: Record<string, string>
  keychain: boolean
}

const PENDING = /pending:[0-9a-f-]{36}/g

/** What both copies last had, key by key. */
function shared(text: string) {
  const parse = (from: string) => Object.entries(JSON.parse(from) as Record<string, unknown>).map(([k, v]): [string, string] => [k, JSON.stringify(v)])
  const known = new Map(parse(text))
  return {
    /** The keys `next` changed, which both are now taken to have. Null when none did. */
    changes(next: string): Pick<SettingsMessage, 'patch' | 'gone'> | null {
      const now = new Map(parse(next))
      const patch: Record<string, unknown> = {}
      for (const [k, v] of now) if (known.get(k) !== v) patch[k] = JSON.parse(known.set(k, v).get(k)!)
      const gone = [...known.keys()].filter((k) => !now.has(k))
      for (const k of gone) known.delete(k)
      return gone.length || Object.keys(patch).length ? { patch, gone } : null
    },
    /** What arrived from the other copy. */
    note(patch: object, gone: string[]): void {
      for (const [k, v] of Object.entries(patch)) known.set(k, JSON.stringify(v))
      for (const k of gone) known.delete(k)
    }
  }
}

/** The Mac's side. `backend` is plugged in as the settings', so every write is heard. */
export function shellLink(real: SettingsBackend) {
  let send: ((m: SettingsMessage) => void) | null = null
  let both = shared('{}')
  let seen = 0

  const unlocked = (values: string[]) =>
    Object.fromEntries(
      values.flatMap((locked) => {
        try {
          return [[locked, real.keychain.unlock(locked)]]
        } catch {
          return []
        }
      })
    )

  const backend = Object.create(real, {
    write: {
      value: (text: string) => {
        real.write(text)
        const changed = send && both.changes(text)
        if (changed) send!({ ...changed, secrets: unlocked(lockedValues(changed.patch)), seen })
      }
    }
  }) as SettingsBackend

  return {
    backend,
    /** A brain starting: what it begins with, and where changes go from now on. */
    start(to: (m: SettingsMessage) => void): SettingsStart {
      const now = getStored()
      const text = JSON.stringify(now)
      send = to
      seen = 0
      both = shared(text)
      return { text, secrets: unlocked(lockedValues(now)), keychain: real.keychain.available() }
    },
    stop(): void {
      send = null
    },
    /** A change the brain made. */
    receive(m: SettingsMessage): void {
      seen = m.n!
      let text = JSON.stringify(m.patch)
      for (const [marker, secret] of Object.entries(m.secrets)) {
        try {
          text = text.replaceAll(marker, real.keychain.lock(secret))
        } catch {
          console.error('Could not lock a secret in the Keychain')
        }
      }
      const patch = JSON.parse(text) as Record<string, unknown>
      /** Keys the brain must hear about again: their markers became something else, or they weren't kept. */
      const back = Object.entries(m.patch).flatMap(([k, v]) => (JSON.stringify(v).match(PENDING) ? [k] : []))
      let failed = false
      for (const k of back) {
        if (!JSON.stringify(patch[k]).match(PENDING)) continue
        delete patch[k]
        failed = true
      }
      both.note(patch, m.gone)
      if (m.gone.length || Object.keys(patch).length) mergeStored(patch, m.gone)
      const now = getStored() as unknown as Record<string, unknown>
      const reply = Object.fromEntries(back.filter((k) => k in now).map((k) => [k, now[k]]))
      both.note(reply, [])
      send?.({ patch: reply, gone: back.filter((k) => !(k in now)), secrets: unlocked(lockedValues(reply)), seen, ...(failed ? { failed } : {}) })
    }
  }
}

/** The brain's side. It never writes a file. */
export function brainLink(start: SettingsStart, app: { languages: string[]; packaged: boolean }, send: (m: SettingsMessage) => void) {
  let text = start.text
  let n = 0
  let acked = 0
  const both = shared(text)
  /** Keys changed here that the Mac hasn't taken yet: its older value mustn't come back over them. */
  const unacked = new Map<string, number>()
  const secrets = new Map(Object.entries(start.secrets))
  let waiting: { n: number; done: (failed: boolean) => void }[] = []

  const backend: SettingsBackend = {
    read: () => text,
    write(next) {
      text = next
      const changed = both.changes(next)
      if (!changed) return
      n++
      for (const k of [...Object.keys(changed.patch), ...changed.gone]) unacked.set(k, n)
      const markers = JSON.stringify(changed.patch).match(PENDING) ?? []
      send({ ...changed, secrets: Object.fromEntries(markers.map((marker) => [marker, secrets.get(marker)!])), n })
    },
    setAside() {},
    keychain: {
      available: () => start.keychain,
      lock(plain) {
        const marker = `pending:${randomUUID()}`
        secrets.set(marker, plain)
        return marker
      },
      unlock(locked) {
        const plain = secrets.get(locked)
        if (plain === undefined) throw new Error('The Keychain won’t open this')
        return plain
      }
    },
    systemLanguages: () => app.languages,
    packaged: () => app.packaged,
    loginItem: null,
    stored: () =>
      n <= acked
        ? Promise.resolve()
        : new Promise((resolve, reject) => waiting.push({ n, done: (failed) => (failed ? reject(new Error('The Keychain won’t open')) : resolve()) }))
  }

  return {
    backend,
    /** A change from the Mac. */
    receive(m: SettingsMessage): void {
      for (const [locked, plain] of Object.entries(m.secrets)) secrets.set(locked, plain)
      const seen = m.seen ?? 0
      acked = Math.max(acked, seen)
      for (const [k, at] of unacked) if (at <= seen) unacked.delete(k)
      const patch = Object.fromEntries(Object.entries(m.patch).filter(([k]) => !unacked.has(k)))
      const gone = m.gone.filter((k) => !unacked.has(k))
      both.note(patch, gone)
      if (gone.length || Object.keys(patch).length) mergeStored(patch, gone)
      const done = waiting.filter((w) => w.n <= seen)
      waiting = waiting.filter((w) => w.n > seen)
      for (const w of done) w.done(Boolean(m.failed))
    }
  }
}
