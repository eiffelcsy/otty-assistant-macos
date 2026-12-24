import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'fs'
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

let file: string | null = null
let folder = ''
/** Where a masked line goes: the file here, or from the brain (D-90) over the port to the shell's. */
let put: (line: string) => void = () => {}

/** One line: the time, the level and the message. Masked before it's cut, so half a key can't survive. */
export function logLine(level: 'info' | 'warn' | 'error', args: unknown[], now = new Date()): string {
  const masked = maskSecrets(format(...args))
    .text.split(homedir())
    .join('~')
    .replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, '<address>')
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
