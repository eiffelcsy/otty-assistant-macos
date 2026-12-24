import type { Shell } from '../core/brain/shell'
import { extract, FileError } from '../core/files/extract'
import type { ChatEvent } from '../shared/types'

// D-90: a shell with no Mac and no windows (`core/brain/shell.ts`). What needs the Mac says so. It runs no programs
// (a helper asked for says so), has no sandbox, and reads files in this process.

const NEEDS_MAC = 'That needs Otty on your Mac.'
const needsMac = (): Promise<never> => Promise.reject(new Error(NEEDS_MAC))
const nothing = (): void => {}

export function nodeShell(folder: string, hooks: { chatEvent(e: ChatEvent): void; sandboxExit(id: number): void }): Shell {
  return {
    // Not the real platform: on 'darwin' the brain would plug the Mac's meaning, folder picker and PDF export.
    info: { folder, helpers: { calendar: '', hands: '', voice: '', meaning: '', ocr: '' }, pid: process.pid, version: '', packaged: true, platform: 'linux', languages: [] },
    send: nothing,
    chatEvent: (e) => {
      if (e) hooks.chatEvent(e)
    },
    open: nothing,
    hideWindows: nothing,
    sayLine: nothing,
    speak: nothing,
    tellActivity: nothing,
    tellLogbook: nothing,
    // One settings copy here, so nothing to pass on.
    settings: nothing,
    facts: nothing,
    log: nothing,
    ready: nothing,
    celebrate: nothing,
    signal: nothing,
    featureNotify: nothing,
    watching: nothing,
    ask: nothing,
    dropAsk: nothing,
    signals: async () => ({ idleMs: 0, awayOrLocked: true, micInUse: false, cameraInUse: false, screenShared: null, fullScreenApp: false, focus: null, msSinceTyping: 0, quiet: true, paused: false, beside: false, hour: new Date().getHours() }),
    idleMs: async () => 0,
    pace: async () => 'slow',
    awake: nothing,
    exec: async () => ({ error: { message: NEEDS_MAC }, out: '', err: '' }),
    clicks: { start: nothing, stop: nothing },
    mac: { open: needsMac, copy: needsMac, remind: needsMac, unremind: needsMac, point: nothing },
    meaning: { embed: async () => null },
    captureScreen: async () => null,
    openExternal: needsMac,
    files: {
      pickFiles: async () => [],
      pickFolder: async () => null,
      async read(path, name, kind) {
        try {
          return { ok: true, result: await extract(path, kind, name) }
        } catch (err) {
          return { ok: false, message: err instanceof FileError ? err.message : undefined }
        }
      },
      picture: async () => null,
      ocr: async () => null,
      pdf: needsMac
    },
    // Ends at once, so whoever asked hears that it couldn't run.
    sandbox: { open: (id) => queueMicrotask(() => hooks.sandboxExit(id)), post: nothing, kill: nothing }
  }
}
