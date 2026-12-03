import { randomUUID } from 'crypto'
import type { CalendarItem } from '../shared/types'
import { localDay, morningDue, untilNextMorning } from '../shared/morning'
import type { Thread } from './store/types'
import { clock } from './logbook/words'

// The morning note (D-93): once a day, at the time the user chose, a short note on the day ahead, saved as its own chat
// and shown on Home. The facts are listed by code from the calendar and Otty's own look-ups; the model only writes the
// opening line, so it can't invent the day. No electron: `core.ts` plugs in the sources (D-90).

export interface MorningFacts {
  events: CalendarItem[]
  /** Look-ups due later today. */
  due: { title: string; dueAt: number }[]
  /** Look-ups that finished since yesterday evening. */
  finished: string[]
  /** How many things wait for the user's OK. */
  needs: number
}

/** The day in plain lines, each from code. Event titles are the user's own words, quoted. */
export function factLines(f: MorningFacts): string[] {
  const lines: string[] = []
  const events = [...f.events].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start)
  for (const e of events.slice(0, 8)) lines.push(e.allDay ? `All day: “${e.title}”` : `${clock(e.start)}: “${e.title}”`)
  if (events.length > 8) lines.push(`${events.length - 8} more on your calendar`)
  for (const d of f.due.slice(0, 3)) lines.push(`${clock(d.dueAt)}: I’ll look into “${d.title}”`)
  for (const t of f.finished.slice(0, 3)) lines.push(`Ready: what I found on “${t}”`)
  if (f.needs) lines.push(f.needs === 1 ? 'One thing is waiting for your OK' : `${f.needs} things are waiting for your OK`)
  return lines
}

/** The opening when the model isn't asked or doesn't answer. */
export function plainOpening(lines: string[]): string {
  return lines.length ? 'Good morning! Here’s your day.' : 'Good morning! Nothing on your calendar today, so the day is yours.'
}

/** What the model is asked for: one or two warm sentences, nothing it wasn't told. */
export function openingPrompt(lines: string[]): string {
  return `Write the opening of a friendly morning note: one or two short, warm sentences in English that set up the day below. Use only what is listed; never add events, times or advice. No lists, headings or emoji. The list follows your sentences, so don't repeat it.

Today:
${lines.map((l) => `- ${l}`).join('\n')}`
}

export function noteText(opening: string, lines: string[]): string {
  return lines.length ? `${opening}\n\n${lines.map((l) => `- ${l}`).join('\n')}` : opening
}

export const morningTitle = (now: number): string =>
  `Morning note · ${new Date(now).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`

/** A chat of its own: Otty's note in the history first, so the model knows where the note came from if the user replies. */
export function morningThread(text: string, now: number): Thread {
  return {
    id: randomUUID(),
    title: morningTitle(now),
    createdAt: now,
    updatedAt: now,
    messages: [{ id: randomUUID(), role: 'assistant', text, tools: [], language: 'en', at: now }],
    history: [
      { role: 'user', content: '[Otty wrote this morning note on its own, at the time the user chose.]' },
      { role: 'assistant', content: text }
    ]
  }
}

export interface MorningDeps {
  time(): string | null
  made(): string | null
  /** Today's note is done (or skipped), with the chat it's in, if it was kept. */
  markMade(day: string, chatId: string | null): void
  /** Pause everything: no note that day. */
  paused(): boolean
  /** Over the monthly limit (D-33): the note comes without asking the model. */
  overCap(): boolean
  facts(now: number): Promise<MorningFacts>
  /** One background call for the opening; throws or returns '' when it can't. */
  opening(prompt: string): Promise<string>
  /** Saves the chat, if chats are kept. False when it wasn't. */
  save(thread: Thread): Promise<boolean>
  onMade(chatId: string): void
  now?: () => number
}

/** One timer for the next set time (no polling); a sleeping Mac stalls it, so wake and a changed time check again. */
export function createMorning(deps: MorningDeps) {
  const now = deps.now ?? Date.now
  let timer: ReturnType<typeof setTimeout> | null = null
  let making = false

  async function make(at: number): Promise<void> {
    const day = localDay(at)
    if (deps.paused()) return deps.markMade(day, null)
    const lines = factLines(await deps.facts(at))
    let opening = ''
    if (lines.length && !deps.overCap()) opening = (await deps.opening(openingPrompt(lines)).catch(() => '')).trim().split('\n')[0] ?? ''
    const thread = morningThread(noteText(opening || plainOpening(lines), lines), at)
    const kept = await deps.save(thread).catch(() => false)
    deps.markMade(day, kept ? thread.id : null)
    if (kept) deps.onMade(thread.id)
  }

  function check(): void {
    if (timer) clearTimeout(timer)
    timer = null
    const time = deps.time()
    if (!time) return
    const at = now()
    if (morningDue(time, deps.made(), at) && !making) {
      making = true
      void make(at)
        .catch((err) => console.error('Could not write the morning note', err))
        .finally(() => {
          making = false
        })
    }
    timer = setTimeout(check, untilNextMorning(time, at))
  }

  return { check, make }
}
