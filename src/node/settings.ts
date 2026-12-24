import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { SettingsBackend } from '../core/settings'

// D-90: the settings without a Mac: a file in the folder. Secrets come from the environment only, and there's no
// Keychain, so nothing the brain asks to lock is ever written.

const NO_KEYCHAIN = 'Your Mac’s Keychain isn’t available, so Otty can’t keep the key safely.'

export function nodeSettings(folder: string, secrets: { dbKey: string; apiKey: string | null }): SettingsBackend {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const file = join(folder, 'settings.json')
  const refuse = (): never => {
    throw new Error(NO_KEYCHAIN)
  }
  return {
    read() {
      try {
        return readFileSync(file, 'utf8')
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw err
      }
    },
    write(text) {
      writeFileSync(`${file}.part`, text, { mode: 0o600 })
      renameSync(`${file}.part`, file)
    },
    setAside: () => renameSync(file, join(folder, 'settings.damaged.json')),
    keychain: { available: () => false, lock: refuse, unlock: refuse },
    env: secrets,
    systemLanguages: () => [],
    // Like the installed app: no development key, no cache measuring.
    packaged: () => true,
    loginItem: null
  }
}
