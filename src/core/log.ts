import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import { format } from 'util'
import { maskSecrets } from '../shared/secrets'

// D-50: a log a tester can send, with nothing of theirs in it. Main's warnings and errors are teed here as they're
// written, so no call site changes. Each line is masked for keys, has the home folder's path (and so the user's
// name) and any web address taken out, and is cut short, because an error can quote what a service sent back.
// Chats, highlights, files and answers are never logged.

const MAX_BYTES = 1_000_000
const LINE_CHARS = 300
const CRASH_BYTES = 200_000

let file: string | null = null
let folder = ''
let appVersion = ''
/** Where a masked line goes: the file here, or from the brain (D-90) over the port to the shell's. */
let put: (line: string) => void = () => {}

/** Keys, the home folder's path and web addresses taken out. */
const mask = (text: string): string =>
  maskSecrets(text)
    .text.split(homedir())
    .join('~')
    .replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, '<address>')

/** One line: the time, the level and the message. Masked before it's cut, so half a key can't survive. */
export function logLine(level: 'info' | 'warn' | 'error', args: unknown[], now = new Date()): string {
  const masked = mask(format(...args))
  return `${now.toISOString()} ${level} ${masked.replace(/\s+/g, ' ').trim().slice(0, LINE_CHARS)}\n`
}

const write = (level: 'info' | 'warn' | 'error', args: unknown[]): void => put(logLine(level, args))

/** A line already masked, such as one the brain sent. */
export function writeLine(line: string): void {
  if (!file) return
  try {
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) renameSync(file, `${file.slice(0, -4)}.1.log`)
    appendFileSync(file, line)
  } catch {
    /* a log must never break Otty */
  }
}

/** Starts `otty.log` in `dir` (the Mac's ~/Library/Logs/Otty), keeping one older file once it passes 1 MB. */
export function startLog(dir: string, version: string): void {
  try {
    mkdirSync(dir, { recursive: true })
  } catch {
    return
  }
  folder = dir
  appVersion = version
  file = join(dir, 'otty.log')
  startLogTo(writeLine)
  write('info', [`Otty ${version} started`])
}

/** Tees warnings and errors, masked, to `sink`. */
export function startLogTo(sink: (line: string) => void): void {
  put = sink
  for (const level of ['warn', 'error'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      original(...args)
      write(level, args)
    }
  }
}

/** A fact worth keeping that isn't a warning. */
export const logInfo = (message: string): void => write('info', [message])

/** The log's last lines, for Copy diagnostics. */
export function lastLines(n: number): string[] {
  try {
    return file ? readFileSync(file, 'utf8').trimEnd().split('\n').slice(-n) : []
  } catch {
    return []
  }
}

/** Where the log is kept, for Open the log folder (D-79). */
export const logFolder = (): string => folder

/** The log's lines from the last 24 hours, at most the last 300, for Send feedback (D-79). */
export function lastDay(now = Date.now()): string[] {
  const since = now - 24 * 3_600_000
  return lastLines(2000)
    .filter((l) => Date.parse(l.slice(0, 24)) >= since)
    .slice(-300)
}

const crashFile = () => join(folder, 'crashes.log')
/** An entry starts on a line that isn't indented. */
const entries = (text: string): string[] => text.split(/^(?=\S)/m).map((e) => e.trimEnd()).filter(Boolean)

/** A crash, as one line in otty.log and an entry in crashes.log with the code that was running. Never throws. */
export function logCrash(where: string, why: string, err?: unknown): void {
  if (!file) return
  try {
    write('error', [`${where} · ${why}`])
    const lines = [`${new Date().toISOString()} Otty ${appVersion} · ${where} · ${why}`]
    const { name, message, stack } = (err ?? {}) as Partial<Error>
    if (stack) {
      // The message can quote what someone wrote, so it's cut; only the frames after it are taken whole.
      const at = message ? stack.indexOf(message) : -1
      const frames = (at < 0 ? stack : stack.slice(at + message!.length)).split('\n').filter((l) => /^\s*at /.test(l))
      const first = `${name ?? 'Error'}: ${(message ?? '').replace(/\s+/g, ' ').slice(0, 300)}`
      // A page's frames are file addresses: only the file's name is kept, or masking would take the line number too.
      lines.push(...[first, ...frames].slice(0, 20).map((l) => `  ${l.trim().replace(/file:\/\/\S*\//g, '')}`))
    }
    appendFileSync(crashFile(), `${lines.map(mask).join('\n')}\n`)
    if (statSync(crashFile()).size > CRASH_BYTES) {
      const all = readFileSync(crashFile(), 'utf8')
      const next = all.slice(all.length >> 1).search(/\n\S/)
      writeFileSync(crashFile(), next < 0 ? '' : all.slice((all.length >> 1) + next + 1))
    }
  } catch {
    /* a log must never break Otty */
  }
}

/** The newest crashes, newest last, for Copy diagnostics. */
export function lastCrashes(n: number): string[] {
  try {
    return file ? entries(readFileSync(crashFile(), 'utf8')).slice(-n) : []
  } catch {
    return []
  }
}
