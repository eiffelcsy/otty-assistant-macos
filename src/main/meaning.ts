import { app } from 'electron'
import { spawn, type ChildProcess } from 'child_process'
import { join } from 'path'
import { createInterface } from 'readline'
import type { Embedded, Meaning } from '../core/recall/meaning'

// The Mac's meaning (D-112): `tools/otty-meaning`, kept running while it's being used. It stops itself after a quiet
// minute, and the next call starts it again. Text goes over stdin, never argv.

/** The first call loads Apple's models. */
const TIMEOUT_MS = 90_000

/** The helper's line, checked. Null when it couldn't do it. */
export function readEmbedded(line: string): { id: number; made: Embedded | null } | null {
  try {
    const { id, model, floor, vectors } = JSON.parse(line) as { id: number; model: unknown; floor: unknown; vectors: unknown }
    if (typeof id !== 'number') return null
    if (typeof model !== 'string' || !model || typeof floor !== 'number' || !Array.isArray(vectors) || !vectors.length) return { id, made: null }
    return { id, made: { model, floor, vectors: vectors.map((v) => new Float32Array(new Uint8Array(Buffer.from(String(v), 'base64')).buffer)) } }
  } catch {
    return null
  }
}

/** `mayDownload`: false while nothing may leave the Mac, so macOS isn't asked to fetch a model. */
export function macMeaning(mayDownload: () => boolean): Meaning {
  let helper: ChildProcess | null = null
  let ids = 0
  const waiting = new Map<number, (made: Embedded | null) => void>()

  const start = (): ChildProcess => {
    if (helper) return helper
    const child = spawn(app.isPackaged ? join(process.resourcesPath, 'otty-meaning') : join(app.getAppPath(), 'build/bin/otty-meaning'), [], { stdio: ['pipe', 'pipe', 'ignore'] })
    const gone = () => {
      if (helper !== child) return
      helper = null
      for (const done of waiting.values()) done(null)
    }
    child.on('error', (err) => {
      console.error('Could not start otty-meaning', err)
      gone()
    })
    child.on('close', gone)
    child.stdin.on('error', () => {}) // it quit early; 'close' reports that
    createInterface({ input: child.stdout }).on('line', (line) => {
      const reply = readEmbedded(line)
      if (reply) waiting.get(reply.id)?.(reply.made)
    })
    return (helper = child)
  }

  return {
    embed: (texts, lang) =>
      new Promise((resolve) => {
        const id = ++ids
        const timeout = setTimeout(() => done(null), TIMEOUT_MS)
        const done = (made: Embedded | null) => {
          clearTimeout(timeout)
          waiting.delete(id)
          resolve(made)
        }
        waiting.set(id, done)
        start().stdin!.write(`${JSON.stringify({ id, texts, lang, download: mayDownload() })}\n`)
      })
  }
}
