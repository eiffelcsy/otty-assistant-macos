import { execFile } from 'child_process'

// Talk to Otty (D-98): `otty-voice` listens while the shortcut is held and turns it into words on this Mac. The words
// go in the message box, and the user sends them: a voice never sends, and never answers a card. No electron here:
// `core.ts` plugs in the helper's path.

let helper: () => string = () => ''

export function setVoiceHelper(path: () => string): void {
  helper = path
}

const WHY = ['no-mic', 'no-speech', 'no-language', 'nothing', 'failed'] as const
export type Heard = { text: string } | { why: (typeof WHY)[number] }

/** Longer than the helper's own limit, so a stuck one can't hold the microphone. */
const TIMEOUT_MS = 90_000
const TEXT_MAX = 4000

/** Cantonese goes by two names in macOS. English is the user's own kind first, then American, which every Mac has. */
export function localesFor(language: 'en' | 'yue', preferred: string[]): string[] {
  return language === 'yue' ? ['zh-HK', 'yue-CN'] : [...new Set([...preferred.filter((l) => /^en\b/.test(l)), 'en-US'])]
}

export function readHeard(stdout: string): Heard {
  try {
    const { text, why } = JSON.parse(stdout) as { text?: unknown; why?: unknown }
    if (typeof text === 'string' && text.trim()) return { text: text.trim().slice(0, TEXT_MAX) }
    return { why: WHY.find((w) => w === why) ?? 'failed' }
  } catch {
    return { why: 'failed' }
  }
}

export function listen(locales: string[], keys: string[]): Promise<Heard> {
  return new Promise((resolve) => {
    execFile(helper(), [JSON.stringify({ locales, keys })], { timeout: TIMEOUT_MS, maxBuffer: 100_000 }, (err, out) => resolve(err ? { why: 'failed' } : readHeard(String(out))))
  })
}
