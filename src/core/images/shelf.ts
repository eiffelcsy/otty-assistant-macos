import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'

// Made pictures, for as long as their chat (D-120): in memory, and, while chats are remembered, one file each under
// `pictures/<chat>/`, readable only by the user and locked with AES-GCM. The key is random and itself locked by the
// Keychain; without the Keychain nothing is written.

export interface StoredPicture {
  /** The bytes, base64. */
  data: string
  mime: string
  by: string
  width: number
  height: number
}

export interface ShelfSetup {
  folder: string
  /** 32 bytes, or null when nothing may be written. */
  key(): Buffer | null
  /** "Remember my chats". Off, pictures last while Otty runs. */
  remember(): boolean
}

const SAFE = /^[A-Za-z0-9-]{1,64}$/

export class PictureShelf {
  private memory = new Map<string, StoredPicture>()
  constructor(private setup: ShelfSetup) {}

  put(chatId: string, id: string, p: StoredPicture): void {
    if (!SAFE.test(chatId) || !SAFE.test(id)) return
    this.memory.set(`${chatId}/${id}`, p)
    const key = this.setup.remember() ? this.setup.key() : null
    if (!key) return
    try {
      const iv = randomBytes(12)
      const lock = createCipheriv('aes-256-gcm', key, iv)
      // The names are part of the seal, so a file can't be moved to another chat.
      lock.setAAD(Buffer.from(`${chatId}/${id}`))
      const sealed = Buffer.concat([lock.update(JSON.stringify(p), 'utf8'), lock.final()])
      mkdirSync(join(this.setup.folder, chatId), { recursive: true, mode: 0o700 })
      writeFileSync(join(this.setup.folder, chatId, id), Buffer.concat([iv, lock.getAuthTag(), sealed]), { mode: 0o600 })
    } catch (err) {
      console.error('Could not save a picture', err)
    }
  }

  get(chatId: string, id: string): StoredPicture | null {
    if (!SAFE.test(chatId) || !SAFE.test(id)) return null
    const held = this.memory.get(`${chatId}/${id}`)
    if (held) return held
    const key = this.setup.key()
    if (!key) return null
    try {
      const file = readFileSync(join(this.setup.folder, chatId, id))
      const lock = createDecipheriv('aes-256-gcm', key, file.subarray(0, 12))
      lock.setAAD(Buffer.from(`${chatId}/${id}`))
      lock.setAuthTag(file.subarray(12, 28))
      return JSON.parse(Buffer.concat([lock.update(file.subarray(28)), lock.final()]).toString('utf8')) as StoredPicture
    } catch {
      return null // never written, deleted, or not ours
    }
  }

  forgetChat(chatId: string): void {
    if (!SAFE.test(chatId)) return
    for (const k of this.memory.keys()) if (k.startsWith(`${chatId}/`)) this.memory.delete(k)
    rmSync(join(this.setup.folder, chatId), { recursive: true, force: true })
  }

  clear(): void {
    this.memory.clear()
    rmSync(this.setup.folder, { recursive: true, force: true })
  }

  /** The chats with pictures on disk, so those of forgotten chats can go. */
  chats(): string[] {
    try {
      return readdirSync(this.setup.folder).filter((n) => SAFE.test(n))
    } catch {
      return []
    }
  }
}
