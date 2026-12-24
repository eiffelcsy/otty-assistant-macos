import { t } from '../../shared/i18n'
import { randomUUID } from 'crypto'
import type { AnswerLanguage, AppInfo, Capture, ChatMessage, HomeLanguage, MemoryNote, QuickAction, Twist, UsedMemory } from '../../shared/types'
import { capturedText } from '../../shared/captures'
import { HIDDEN, maskSecrets } from '../../shared/secrets'
import { MEMORY_NOTE, type MemoryStore } from '../memory'
import type { ContentPart } from '../providers'
import type { FileOutput } from '../files/budget'
import type { Thread } from '../store'

// The parts of a chat turn that need no session: what the user sent, as the model and the chat get it (split from
// `llm.ts`, D-90 stage 1).

export type Answer = Extract<ChatMessage, { role: 'assistant' }>

/**
 * Try again with a twist (D-58): one line after the question, as the turn's other notes are, so everything before it
 * is sent as it was and the cache holds.
 */
export const TWIST: Record<Twist, string> = {
  shorter: 'Answer this again, shorter than last time.',
  simpler: 'Answer this again, in simpler words than last time.',
  detail: 'Answer this again, in more detail than last time.'
}

/** What Undo on a Noted line would do, said as an undo. */
export const UNDO_NOTE: Record<MemoryNote['action'], (text: string) => string> = {
  added: (text) => t('Forget “{text}”', { text }),
  updated: (text) => t('Undo the change to “{text}”', { text }),
  forgotten: (text) => t('Remember “{text}” again', { text })
}

/** The words of a message as the model got it, pictures left out. */
export const contentText = (content: string | ContentPart[]): string =>
  typeof content === 'string' ? content : content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n')

/** Memory is a nice extra: it must never be the reason an answer fails. */
export function safely<T>(fallback: T, fn: () => T): T {
  try {
    return fn()
  } catch (err) {
    console.error('Memory problem', err)
    return fallback
  }
}

/** What's sent with this question. An earlier note stays in the history, so if nothing's left to say, that has to be said. */
export function memoryNote(memory: MemoryStore | null, question: string, app: string | null, history: Thread['history']): { note: string; used: UsedMemory[] } {
  const none = { note: '', ids: [] as number[], matched: [] as { id: number; text: string }[] }
  const { note, ids, matched } = memory ? safely(none, () => memory.forPrompt(question, app)) : none
  safely(undefined, () => ids.length && memory?.markUsed(ids))
  const used = matched.slice(0, 2).map((m) => ({ memoryId: m.id, text: m.text }))
  if (note) return { note, used }
  const told = history.some((m) => m.role === 'user' && JSON.stringify(m.content).includes(MEMORY_NOTE))
  return { note: told ? `${MEMORY_NOTE}: nothing at the moment.]` : '', used }
}

export interface Turn {
  /** What the user typed or tapped. */
  typed: string
  /** What the model is asked: `typed`, or a quick action's own prompt. */
  prompt: string
  action?: QuickAction
  captures: Capture[]
  app: AppInfo | null
  files: FileOutput[]
  language: AnswerLanguage
  home: HomeLanguage | null
  /** Keys hidden in the typed words and highlighted text. Files carry their own count. */
  hidden: number
  /** What went with it, for "What left your Mac". */
  sent: string
  /**
   * Try again (D-36): the question is already in the history exactly as it was sent, so it's sent again unchanged
   * and the cache still holds. `used` and `outside` are what the first try had.
   */
  resend?: { used: UsedMemory[]; outside: string }
  /** One more line for this turn's note. */
  note?: string
}

/** Told with words that joined an answer under way (D-115), so they read as a correction, not a new chat. */
export const JOINED_NOTE = '[I added this while you were working. If it changes what I asked, follow it.]'

const parts = (content: string | ContentPart[]): ContentPart[] => (typeof content === 'string' ? [{ type: 'text', text: content }] : content)

/** Two sent messages as one, for Try again on a turn with things added to it. */
export const mergeContent = (a: string | ContentPart[], b: string | ContentPart[]): string | ContentPart[] =>
  typeof a === 'string' && typeof b === 'string' ? `${a}\n\n${b}` : [...parts(a), ...parts(b)]

type UserMessage = Extract<ChatMessage, { role: 'user' }>

/** A question and what joined it, read as one: the words parted by blank lines, everything else together. */
export function asOneQuestion([first, ...rest]: UserMessage[]): UserMessage {
  if (!rest.length) return first
  const all = [first, ...rest]
  const files = all.flatMap((m) => m.files ?? [])
  const hidden = all.reduce((n, m) => n + (m.hidden ?? 0), 0)
  return {
    ...first,
    text: all.map((m) => m.text).filter((t) => t.trim()).join('\n\n'),
    captures: all.flatMap((m) => m.captures),
    ...(files.length ? { files } : {}),
    ...(hidden ? { hidden } : {})
  }
}

export const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Hides keys in what the user typed and highlighted before anything is sent or saved (D-32). Highlighted text gets
 * the full check; typed words only lose well-known key shapes, because "my password is…" may be meant.
 */
export function hideKeys(typed: string, captures: Capture[]): { typed: string; captures: Capture[]; hidden: number; lines: string[] } {
  const own = maskSecrets(typed, { shapesOnly: true, lines: true })
  let hidden = own.hidden
  const lines = [...(own.lines ?? [])]
  const masked = captures.map((c): Capture => {
    if (c.context.kind !== 'text') return c
    const m = maskSecrets(c.context.text, { lines: true })
    hidden += m.hidden
    lines.push(...(m.lines ?? []))
    return m.hidden ? { ...c, context: { ...c.context, text: m.text } } : c
  })
  return { typed: own.text, captures: masked, hidden, lines }
}

/** Told to the model, so it doesn't ask what the gap is or guess at it. */
export const hiddenNote = (n: number): string =>
  n ? `[Otty hid ${n === 1 ? 'something that looked like a key or password' : `${n} things that looked like keys or passwords`} before sending: they show as ${HIDDEN}. Don’t guess what they were.]` : ''

function appLine(app: AppInfo | null): string {
  if (!app) return ''
  const where = [app.title && `“${app.title}”`, app.url && `(${app.url})`].filter(Boolean).join(' ')
  return `[I'm using ${app.name}${where ? `, on ${where}` : ''}.]\n\n`
}

/** "from Safari (“Pricing”)", for labelling one of several captures. */
function fromApp(app: AppInfo | null): string {
  if (!app) return ''
  return ` · from ${app.name}${app.title ? ` (“${app.title}”)` : ''}`
}

export function userContent(text: string, captures: Capture[], app: AppInfo | null, files: FileOutput[] = []): string | ContentPart[] {
  const fileText = files.map((f) => f.text + '\n\n').join('')
  const filePictures = files.flatMap((f) => (f.image ? [f.image] : []))
  const snips = captures.flatMap((c) => (c.context.kind === 'image' ? [c.context.dataUrl] : []))
  const pictures = [...snips, ...filePictures]
  let body: string

  if (captures.length <= 1) {
    // One capture keeps the wording models have seen since the start.
    const ctx = captures[0]?.context
    const prefix = appLine(captures[0]?.app ?? app) + fileText
    body = prefix + text
    if (ctx?.kind === 'text') {
      body = `${prefix}Here is the text I highlighted on my screen:\n"""\n${ctx.text}\n"""\n\n${text}`
    } else if (ctx?.kind === 'image') {
      const which = pictures.length > 1 ? 'The first picture' : 'This'
      body = `${prefix}${which} is ${ctx.wholeScreen ? 'a picture of my whole screen' : 'a snip of part of my screen'}.\n\n${text}`
    }
  } else {
    let picture = 0
    const blocks = captures.map((c, i) => {
      const label = `[Capture ${i + 1}${fromApp(c.app)}]`
      if (c.context.kind === 'text') return `${label} Text I highlighted:\n"""\n${c.context.text}\n"""`
      picture++
      return `${label} ${c.context.wholeScreen ? 'A picture of my whole screen' : 'A snip of part of my screen'}: picture ${picture}.`
    })
    body = `I've collected ${captures.length} things from my screen:\n\n${blocks.join('\n\n')}\n\n${fileText}${text}`
  }

  if (!pictures.length) return body
  return [...pictures.map((url): ContentPart => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: body }]
}

export function titleFor(text: string, captures: Capture[], fileName?: string): string {
  const q = text.trim().replace(/[.?!]$/, '')
  const highlighted = capturedText(captures.slice(0, 1))
  const about = highlighted
    ? ` “${highlighted.replace(/\s+/g, ' ').slice(0, 40).trim()}…”`
    : fileName
      ? ` “${fileName}”`
      : ''
  const title = q + about
  return title.length > 80 ? title.slice(0, 79) + '…' : title
}

export function newThread(): Thread {
  const now = Date.now()
  return { id: randomUUID(), title: 'New chat', createdAt: now, updatedAt: now, messages: [], history: [] }
}
