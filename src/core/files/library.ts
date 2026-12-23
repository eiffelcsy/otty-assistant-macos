import { findRanges, parseQuery } from '../../shared/match'

// Long files (D-117): the whole text stays here, in main's memory, for as long as its chat does, and `read_file`
// reads parts of it. Never saved to disk: after a restart the file has to be attached again.

export interface LongFile {
  name: string
  /** The message it came with, so Edit can take it back. */
  messageId: string
  /** Already masked. */
  pages: string[]
}

// shortcut: nothing is dropped while a chat lives; cap the total if long sessions with big files use too much memory.
const chats = new Map<string, LongFile[]>()

export function keep(chatId: string, file: LongFile): void {
  chats.set(chatId, [...(chats.get(chatId) ?? []).filter((f) => f.name !== file.name), file])
}

export const hasFiles = (chatId: string): boolean => Boolean(chats.get(chatId)?.length)

/** A spreadsheet attached to a chat, masked, for "Open as a sheet". `content` is null when it's too big for one. */
export type Openable = { name: string; content: string | null } | { name: string; csv: string }
const sheets = new Map<string, Openable & { chatId: string }>()

export function keepSheet(chatId: string, fileId: string, file: Openable): void {
  sheets.set(fileId, { ...file, chatId })
}
export const openable = (fileId: string): (Openable & { chatId: string }) | undefined => sheets.get(fileId)

export function dropChat(chatId: string): void {
  for (const [id, file] of sheets) if (file.chatId === chatId) sheets.delete(id)
  chats.delete(chatId)
}

export function dropMessage(chatId: string, messageId: string): void {
  chats.set(chatId, (chats.get(chatId) ?? []).filter((f) => f.messageId !== messageId))
}

export function forgetFiles(): void {
  sheets.clear()
  chats.clear()
}

const MAX_FOUND = 6000
const MAX_PAGES = 24_000
const SNIPPET = 700

/** "12", "12-15" or "3, 5-7" as page numbers that exist. */
function pageNumbers(spec: string, count: number): number[] {
  const out = new Set<number>()
  for (const part of spec.split(',')) {
    const m = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/.exec(part)
    if (!m) continue
    for (let n = Math.max(1, Number(m[1])); n <= Math.min(count, Number(m[2] ?? m[1])); n++) out.add(n)
  }
  return [...out].sort((a, b) => a - b)
}

const label = (n: number, page: string) => `--- page ${n} ---\n${page}`

export function pagesOf(file: LongFile, spec: string): string {
  const wanted = pageNumbers(spec, file.pages.length)
  if (!wanted.length) return `There are no such pages. ${file.name} has pages 1-${file.pages.length}.`
  let out = ''
  for (const n of wanted) {
    const next = label(n, file.pages[n - 1])
    if (out && out.length + next.length > MAX_PAGES) return `${out}\n(Stopped before page ${n}. Ask for fewer pages at a time.)`
    out += `${out ? '\n' : ''}${next.slice(0, MAX_PAGES)}`
  }
  return out
}

/** The best matching passages: pages with more of the words first, then more of them. */
function search(file: LongFile, query: string): string {
  const terms = parseQuery(query.slice(0, 200))
  const hits = file.pages
    .flatMap((page, i) => {
      const flat = page.replace(/\s+/g, ' ')
      const ranges = findRanges(flat, terms)
      if (!ranges.length) return []
      const words = terms.filter((term) => findRanges(flat, [term]).length).length
      return [{ n: i + 1, flat, at: ranges[0][0], words, count: ranges.length }]
    })
    .sort((a, b) => b.words - a.words || b.count - a.count || a.n - b.n)
  if (!hits.length) return `Nothing in ${file.name} matches “${query}”.`
  let out = ''
  for (const hit of hits) {
    const from = Math.max(0, hit.at - SNIPPET / 3)
    const next = label(hit.n, hit.flat.slice(from, from + SNIPPET))
    if (out.length + next.length > MAX_FOUND) break
    out += `${out ? '\n' : ''}${next}`
  }
  return out
}

/** `read_file`'s answer. It only ever looks in this chat's own files. */
export function readKept(chatId: string, name: string, pages: string, find: string): { text: string; found: boolean } {
  const files = chats.get(chatId) ?? []
  if (!files.length) return { found: false, text: 'That file isn’t available any more. Ask the user to attach it again.' }
  const file = files.find((f) => f.name.toLowerCase() === name.trim().toLowerCase()) ?? (!name.trim() && files.length === 1 ? files[0] : undefined)
  if (!file) return { found: false, text: `There is no file by that name in this chat. The files are: ${files.map((f) => f.name).join(', ')}.` }
  if (find.trim()) return { found: true, text: search(file, find) }
  if (pages.trim()) return { found: true, text: pagesOf(file, pages) }
  return { found: false, text: 'Say which pages to read, or what words to find.' }
}
