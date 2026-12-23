import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { t, uiLocale } from '../shared/i18n'
import { parseChecklist } from '../shared/checklist'
import { localDay } from '../shared/morning'
import type { ChatMessage } from '../shared/types'
import { SqliteEventStore, type StoredEvent } from './calendar/store'
import { DocStore, SqliteDocs } from './docs/store'
import { memoryStore } from './memory'
import { SqlitePebbles } from './pebbles'
import { isDatabaseFailed } from './settings'
import { chatStore, database } from './store'
import type { Thread } from './store'

// "Everything as files" (D-101): what's the user's, in formats other apps open. No keys or connections are in any of
// it, and no electron here: the shell picks the folder.

/** A name that's safe as a file: no separators or leading dots, at most 80 characters. */
export function fileName(title: string): string {
  // oxlint-disable-next-line no-control-regex -- control characters are what's being removed
  const clean = title.replace(/[/\\:\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[. ]+/, '')
  // oxlint-disable-next-line typescript/no-misused-spread -- by code point, so a character is never cut in half
  return [...clean].slice(0, 80).join('').trim() || t('Untitled')
}

/** Writes files into `dir`, numbering names that match (as a Mac's disk does, ignoring case). */
function writer(dir: string): (title: string, ext: string, text: string | Buffer) => void {
  mkdirSync(dir, { recursive: true })
  const used = new Set<string>()
  return (title, ext, text) => {
    const base = fileName(title)
    let name = `${base}.${ext}`
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}.${ext}`
    used.add(name.toLowerCase())
    writeFileSync(join(dir, name), text, { flag: 'wx' })
  }
}

const date = (at: number) => new Date(at).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' })

function said(m: ChatMessage): string {
  const who = m.role === 'user' ? t('You') : 'Otty'
  const quoted = m.role === 'user' ? m.captures.flatMap((c) => (c.context.kind === 'text' ? [c.context.text.replace(/^/gm, '> ')] : [])) : []
  return [`**${who}**`, ...quoted, m.text].filter(Boolean).join('\n\n')
}

const chatFile = (c: Thread) => `# ${c.title}\n\n${date(c.createdAt)}\n\n${c.messages.map(said).join('\n\n')}\n`

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/[;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

/** Lines of 75 bytes at most, the rest carried on with a leading space, never splitting a character. */
function fold(line: string): string {
  let out = ''
  let bytes = 0
  for (const ch of line) {
    const n = Buffer.byteLength(ch)
    if (bytes + n > 75) {
      out += '\r\n '
      bytes = 1
    }
    out += ch
    bytes += n
  }
  return out
}

const utc = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '')
const day = (at: number) => localDay(at).replace(/-/g, '')

export function icsFile(events: StoredEvent[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Otty//Otty//EN']
  for (const e of events) {
    // The day after the last one the event touches, as all-day ends are written.
    const after = new Date(e.end - 1)
    after.setDate(after.getDate() + 1)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@otty`,
      `DTSTAMP:${utc(e.updated)}`,
      `SUMMARY:${icsText(e.title)}`,
      e.allDay ? `DTSTART;VALUE=DATE:${day(e.start)}` : `DTSTART:${utc(e.start)}`,
      e.allDay ? `DTEND;VALUE=DATE:${day(after.getTime())}` : `DTEND:${utc(e.end)}`,
      ...(e.notes ? [`DESCRIPTION:${icsText(e.notes)}`] : []),
      'END:VEVENT'
    )
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}

const checklistFile = (code: string) => `${parseChecklist(code)?.steps.map((s) => `- [ ] ${s.text}`).join('\n') ?? ''}\n`

const PEBBLE_EXT = { mermaid: 'mmd', svg: 'svg', slides: 'md', doc: 'md', checklist: 'md', page: 'txt', image: 'png', table: 'csv', note: 'md' } as const

/** The user's own rows that have no file of their own, as they are saved. */
const ROWS = ['goals', 'goal_steps', 'recipes', 'phrases', 'keepsakes', 'promises', 'routines', 'features', 'feature_versions', 'feature_data'] as const

/** Writes everything into a new folder inside `parent`, and returns it. */
export async function exportAll(parent: string, now = Date.now()): Promise<string> {
  const db = database()
  if (isDatabaseFailed()) throw new Error('There is no saved data to export')
  const base = join(parent, `Otty export ${localDay(now)}`)
  let dir = base
  for (let n = 2; ; n++) {
    try {
      mkdirSync(dir)
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      dir = `${base} ${n}`
    }
  }
  const chats: Thread[] = []
  for (const { id } of await chatStore().list()) {
    const c = await chatStore().get(id)
    if (c) chats.push(c)
  }
  const notes = memoryStore().list(now)
  const events = new SqliteEventStore(db).range(-8.64e15, 8.64e15)
  const pouch = new SqlitePebbles(db).all()

  const docStore = new DocStore(new SqliteDocs(db))
  const docs = docStore.list().flatMap((d) => docStore.get(d.id) ?? [])

  const rest = Object.fromEntries(ROWS.map((table) => [table, db.prepare(`select * from ${table}`).all()]))

  const chatOut = writer(join(dir, 'chats'))
  for (const c of chats) chatOut(c.title, 'md', chatFile(c))
  const top = writer(dir)
  top('notebook', 'md', `# ${t('Notebook')}\n\n${notes.map((n) => `- ${n.text}`).join('\n')}\n`)
  top('calendar', 'ics', icsFile(events))
  top('everything', 'json', JSON.stringify({ chats: chats.map(({ history: _h, ...c }) => c), notes, events, pouch, documents: docs, ...rest }, null, 2))
  const pouchOut = writer(join(dir, 'pouch'))
  for (const p of pouch) {
    // A kept picture is its bytes and who made it, as JSON (D-120).
    const made = p.drawing === 'image' ? /"src":"data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)"/.exec(p.code) : null
    if (made) pouchOut(p.title, made[1], Buffer.from(made[2], 'base64'))
    else pouchOut(p.title, PEBBLE_EXT[p.drawing], p.drawing === 'checklist' ? checklistFile(p.code) : p.code)
  }
  const docOut = writer(join(dir, 'documents'))
  for (const { doc, body } of docs) docOut(doc.title, doc.kind === 'doc' ? 'md' : 'json', body)
  return dir
}
