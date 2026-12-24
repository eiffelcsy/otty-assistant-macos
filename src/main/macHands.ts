import { clipboard, ClipboardItem, nativeImage, shell } from 'electron'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { copyFormats } from '../core/copyFormats'
import type { MacHands } from '../core/tools'
import { act } from './act'
import { captureWindow, encodeImage } from './capture'
import { findWords, locate, locateMany, readWindow, press, watch } from '../core/hands'
import { readText } from './ocr'
import { hidePoint, markPoint, showPoint } from './windows'

// What the tools that change the Mac do there (D-45 step 3). `ChatSession` hands these to its tools through
// `SessionDeps`, so the tool loop never imports electron, and a job, which isn't given them, can't change the Mac.

const run = promisify(execFile)

/** Copies text, with a table as HTML as well so it pastes as a table. True when it held one. */
export async function copyText(source: string): Promise<boolean> {
  const { text, html } = copyFormats(source)
  if (html) await clipboard.write([new ClipboardItem({ 'text/plain': text, 'text/html': html })])
  else await clipboard.writeText(text)
  return Boolean(html)
}

/** Adds the reminder and returns the id Reminders gave it, so Undo can remove that one and no other. */
async function createReminder(title: string, due: Date | null): Promise<string> {
  if (process.platform !== 'darwin') throw new Error('Reminders are only available on macOS.')
  // Values go through argv, never string-interpolated into the script.
  const script = [
    'on run argv',
    'set t to item 1 of argv',
    'tell application "Reminders"',
    'if (count of argv) > 1 then',
    'set d to current date',
    'set day of d to 1',
    'set year of d to (item 2 of argv as integer)',
    'set month of d to (item 3 of argv as integer)',
    'set day of d to (item 4 of argv as integer)',
    'set hours of d to (item 5 of argv as integer)',
    'set minutes of d to (item 6 of argv as integer)',
    'set seconds of d to 0',
    'set r to make new reminder with properties {name:t, remind me date:d}',
    'else',
    'set r to make new reminder with properties {name:t}',
    'end if',
    'return id of r',
    'end tell',
    'end run'
  ]
  const argv = due
    ? [title, due.getFullYear(), due.getMonth() + 1, due.getDate(), due.getHours(), due.getMinutes()].map(String)
    : [title]
  const { stdout } = await run('osascript', [...script.flatMap((l) => ['-e', l]), '--', ...argv])
  return String(stdout).trim()
}

async function removeReminder(id: string): Promise<void> {
  if (process.platform !== 'darwin') throw new Error('Reminders are only available on macOS.')
  const script = ['on run argv', 'tell application "Reminders" to delete (reminder id (item 1 of argv))', 'end run']
  await run('osascript', [...script.flatMap((l) => ['-e', l]), '--', id])
}

export const macHands: MacHands = {
  open: (url) => shell.openExternal(url),
  copy: copyText,
  remind: createReminder,
  trash: (path) => shell.trashItem(path),
  unremind: removeReminder,
  act,
  // Otty's own windows are skipped, so a step asked about in Otty finds the app behind it.
  // An app that doesn't name its controls: read the words in its front window instead, all on this Mac.
  locate: async (target, app, wait) => {
    const result = await locate(target, app, process.pid, wait)
    if (result.found || !result.window) return result
    const picture = await captureWindow(result.window.id)
    const lines = picture && (await readText(picture))
    if (!lines) return result
    const read = findWords(lines, target, result.window)
    return read.found ? read : { ...read, window: result.window }
  },
  locateMany: (targets, app) => locateMany(targets, app, process.pid),
  mark: markPoint,
  readWords: (dataUrl) => readText(Buffer.from(dataUrl.replace(/^data:[^,]*,/, ''), 'base64')),
  windowPicture: async (id) => {
    const png = await captureWindow(id)
    return png ? encodeImage(nativeImage.createFromBuffer(png)).dataUrl : null
  },
  window: (pid, peek) => readWindow(process.pid, pid, peek),
  press: (target, was) => press(target, was, process.pid),
  watch: (target, was, timeoutMs, signal) => watch(target, was, process.pid, timeoutMs, signal),
  point: showPoint,
  unpoint: hidePoint
}
