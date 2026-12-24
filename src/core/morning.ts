import { randomUUID } from 'crypto'
import type { CalendarItem, StepCard } from '../shared/types'
import { localDay, morningDue, untilNextMorning } from '../shared/morning'
import type { Thread } from './store/types'
import { clock } from './logbook/words'
import { freeTime } from './connections/calendar'
import { happened } from './runs/log'
import { alarm, createScheduler, type Scheduler } from './runs/scheduler'
import { t, uiLocale } from '../shared/i18n'

// The morning note (D-93): once a day, at the time the user chose, Otty plans the day with them. The model reasons:
// what matters most today, why, and a first step small enough to start. Code keeps the facts: every event, free block
// and look-up goes to the model with an id, the model cites ids instead of writing times or titles, and code prints
// them from the facts, dropping anything that cites a fact Otty doesn't have. No tools, so an event's title can change
// the words but never what Otty does. No electron: `core.ts` plugs in the sources (D-90).

export interface MorningFacts {
  events: CalendarItem[]
  /** Look-ups due later today. */
  due: { title: string; dueAt: number }[]
  /** Look-ups that finished since yesterday evening. */
  finished: string[]
  /** How many things wait for the user's OK. */
  needs: number
  /** What Otty knows about the user (goals, projects, how they like to work), as the memory note words it. */
  about: string
  /** D-105: reminders and Canvas work due today, and the sources that couldn't be read. */
  dueToday?: { title: string; source: string }[]
  failed?: string[]
}

/** One fact the model may cite, with its words printed by code. */
export interface Fact {
  id: string
  /** How the note prints it: “Dentist” at 3:00 PM. */
  shown: string
  /** How the model reads it. */
  line: string
}

const timed = (e: CalendarItem) => (e.allDay ? 'all day' : `${clock(e.start)}–${clock(e.end)}`)

/** The day as facts with ids: events (e), free blocks (g), look-ups due (d) and finished (r). */
export function factsOf(f: MorningFacts, now: number): Fact[] {
  const facts: Fact[] = []
  const events = [...f.events].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start).slice(0, 12)
  events.forEach((e, i) => facts.push({ id: `e${i + 1}`, shown: e.allDay ? t('“{title}” (all day)', { title: e.title }) : t('“{title}” at {time}', { title: e.title, time: clock(e.start) }), line: `${timed(e)}: “${e.title}”` }))
  const end = new Date(now)
  end.setHours(24, 0, 0, 0)
  const gaps = freeTime(f.events.map((e) => ({ ...e, calendar: e.calendar ?? '' })), now, end.getTime()).slice(0, 4)
  gaps.forEach((g, i) => {
    const words = `free ${clock(g.start)}–${clock(g.end)}`
    facts.push({ id: `g${i + 1}`, shown: t('free {from}–{to}', { from: clock(g.start), to: clock(g.end) }), line: `${words} (${Math.round((g.end - g.start) / 60_000)} minutes)` })
  })
  f.due.slice(0, 3).forEach((d, i) => facts.push({ id: `d${i + 1}`, shown: t('looking into “{title}” at {time}', { title: d.title, time: clock(d.dueAt) }), line: `${clock(d.dueAt)}: Otty looks into “${d.title}”` }))
  f.finished.slice(0, 3).forEach((title, i) => facts.push({ id: `r${i + 1}`, shown: t('what Otty found on “{title}”', { title }), line: `ready to read: what Otty found on “${title}”` }))
  ;(f.dueToday ?? []).slice(0, 5).forEach((d, i) => facts.push({ id: `u${i + 1}`, shown: t('“{title}”, due today on {source}', { title: d.title, source: d.source }), line: `due today, from ${d.source}: “${d.title}”` }))
  return facts
}

/** The note's "Your day" list, from code alone. */
export function dayLines(f: MorningFacts): string[] {
  const lines = [...f.events]
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start)
    .slice(0, 8)
    .map((e) => (e.allDay ? t('All day: “{title}”', { title: e.title }) : t('{time}: “{title}”', { time: clock(e.start), title: e.title })))
  if (f.events.length > 8) lines.push(t('{n} more on your calendar', { n: f.events.length - 8 }))
  for (const d of (f.dueToday ?? []).slice(0, 5)) lines.push(t('Due today: “{title}” ({source})', { title: d.title, source: d.source }))
  for (const d of f.due.slice(0, 3)) lines.push(t('{time}: I’ll look into “{title}”', { time: clock(d.dueAt), title: d.title }))
  for (const title of f.finished.slice(0, 3)) lines.push(t('Ready: what I found on “{title}”', { title }))
  if (f.needs) lines.push(f.needs === 1 ? t('One thing is waiting for your OK') : t('{n} things are waiting for your OK', { n: f.needs }))
  return lines
}

export function planPrompt(facts: Fact[], needs: number, about: string, now: number): string {
  const day = new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  return `You are Otty, a warm otter companion. It's ${day}, ${clock(now)}. Plan the user's day with them, like a friend who knows their week: decide what matters most today and a first step small enough to start now.

Facts (cite them by id; never write a time, date or event name yourself, Otty adds those):
${facts.length ? facts.map((f) => `[${f.id}] ${f.line}`).join('\n') : '(nothing on the calendar)'}
${needs ? `${needs} thing${needs === 1 ? '' : 's'} wait for the user's OK in Otty.\n` : ''}${about ? `\nWhat you know about the user:\n${about}\n` : ''}
Reply with one JSON object and nothing else:
{"hello": "one or two warm sentences on the shape of the day", "focus": [{"what": "a short task", "why": "one short reason, tied to the facts or what you know", "refs": ["g1"]}], "first": {"step": "the very first action, under 10 words", "minutes": 5}}

Rules: at most 3 focus items, most important first, each citing the facts it rests on (refs may be empty when it rests on what you know about the user). Put deep work in free blocks. Don't invent tasks, deadlines or events; if the day is quiet, say so kindly and suggest one thing from what you know. Plain English, no emoji, no markdown.`
}

export interface Plan {
  hello: string
  focus: { what: string; why: string; refs: string[] }[]
  first: { step: string; minutes: number } | null
}

/** Times the model wasn't allowed to write: "3pm", "10:30", "9 a.m.". */
const A_TIME = /\b\d{1,2}(?::\d{2})?\s?(?:[ap]\.?m\.?)\b|\b\d{1,2}:\d{2}\b/i
/** A web address or a bare domain: "evil.example/x", "www.site.com". */
const AN_ADDRESS = /https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\//i
const words = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/**
 * The model's plan, kept only where it holds: a focus item citing an id Otty doesn't have, or writing a time of its
 * own, goes. Null when nothing usable came back, and the note falls back to the list.
 */
export function readPlan(raw: string, facts: Fact[]): Plan | null {
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)
  let data: Record<string, unknown>
  try {
    data = JSON.parse(json) as Record<string, unknown>
  } catch {
    return null
  }
  const known = new Set(facts.map((f) => f.id))
  // An invite's title is outside text: an address in the plan's words can only have come from one, so it goes.
  const clean = (x: unknown, max: number) => {
    const s = words(x, max)
    return A_TIME.test(s) || AN_ADDRESS.test(s) ? '' : s
  }
  const focus = (Array.isArray(data.focus) ? data.focus : [])
    .map((item: Record<string, unknown>) => ({
      what: clean(item?.what, 80),
      why: clean(item?.why, 160),
      refs: Array.isArray(item?.refs) ? item.refs.filter((r): r is string => typeof r === 'string') : ['?']
    }))
    .filter((i) => i.what && i.refs.every((r) => known.has(r)))
    .slice(0, 3)
  const f = data.first as Record<string, unknown> | undefined
  const step = clean(f?.step, 80)
  const minutes = typeof f?.minutes === 'number' ? Math.round(Math.min(25, Math.max(1, f.minutes))) : 5
  const hello = clean(data.hello, 240)
  if (!focus.length && !step) return null
  return { hello, focus, first: step ? { step, minutes } : null }
}

/** The note in markdown: the plan (with each fact printed by code), then the day as listed by code. */
export function noteText(plan: Plan | null, facts: Fact[], lines: string[]): string {
  const byId = new Map(facts.map((f) => [f.id, f.shown]))
  const parts: string[] = []
  if (plan) {
    parts.push(plan.hello ? t('Good morning! {hello}', { hello: plan.hello }) : t('Good morning!'))
    if (plan.focus.length)
      parts.push(
        `**${t('What matters today')}**\n${plan.focus
          .map((f, i) => {
            const when = f.refs.map((r) => byId.get(r)).filter(Boolean)
            return `${i + 1}. **${f.what}**${f.why ? `: ${f.why}` : ''}${when.length ? ` (${when.join(', ')})` : ''}`
          })
          .join('\n')}`
      )
  } else parts.push(lines.length ? t('Good morning! Here’s your day.') : t('Good morning! Nothing on your calendar today, so the day is yours.'))
  if (lines.length) parts.push(`**${t('Your day')}**\n${lines.map((l) => `- ${l}`).join('\n')}`)
  return parts.join('\n\n')
}

/** The first step as a step card, so **Start the first one** puts it on Otty's calendar with Undo (D-92). */
export function firstCard(plan: Plan | null): StepCard | undefined {
  return plan?.first ? { title: t('Start small'), steps: [{ text: plan.first.step }], start: { minutes: plan.first.minutes } } : undefined
}

export const morningTitle = (now: number): string =>
  t('Morning note · {date}', { date: new Date(now).toLocaleDateString(uiLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) })

/** A chat of its own: Otty's note in the history first, so the model knows where the note came from if the user replies. */
export function morningThread(text: string, now: number, steps?: StepCard): Thread {
  return {
    id: randomUUID(),
    title: morningTitle(now),
    createdAt: now,
    updatedAt: now,
    messages: [{ id: randomUUID(), role: 'assistant', text, tools: [], language: 'en', at: now, ...(steps ? { steps } : {}) }],
    history: [
      { role: 'user', content: '[Otty wrote this morning note on its own, at the time the user chose.]' },
      { role: 'assistant', content: steps ? `${text}\n\nFirst step: ${steps.steps[0].text}` : text }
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
  /** One background call with no tools; throws or returns '' when it can't. */
  ask(prompt: string): Promise<string>
  /** Saves the chat, if chats are kept. False when it wasn't. */
  save(thread: Thread): Promise<boolean>
  onMade(chatId: string): void
  now?: () => number
  scheduler?: Scheduler
}

/** One alarm for the next set time (no polling); wake and a changed time check again. */
export function createMorning(deps: MorningDeps) {
  const now = deps.now ?? Date.now
  const set = alarm(deps.scheduler ?? createScheduler({ now }), 'morning', () => check())
  let making = false

  async function make(at: number): Promise<void> {
    const day = localDay(at)
    if (deps.paused()) return deps.markMade(day, null)
    const f = await deps.facts(at)
    const facts = factsOf(f, at)
    const lines = dayLines(f)
    // Something to plan around: the day itself (free time alone isn't), or what Otty knows about the user.
    const plan = (lines.length || f.about) && !deps.overCap() ? readPlan(await deps.ask(planPrompt(facts, f.needs, f.about, at)).catch(() => ''), facts) : null
    // Written by code, so the model can't leave it out or word it away.
    const missed = (f.failed ?? []).map((name) => t('I couldn’t read {name} this morning.', { name }))
    const thread = morningThread([noteText(plan, facts, lines), ...missed].join('\n\n'), at, firstCard(plan))
    const kept = await deps.save(thread).catch(() => false)
    deps.markMade(day, kept ? thread.id : null)
    happened({ kind: 'timer', runKind: 'morning', runId: thread.id, ...(kept ? { chatId: thread.id } : {}), detail: thread.title })
    if (kept) deps.onMade(thread.id)
  }

  function check(): void {
    const time = deps.time()
    if (!time) return set(null)
    const at = now()
    if (morningDue(time, deps.made(), at) && !making) {
      making = true
      void make(at)
        .catch((err) => console.error('Could not write the morning note', err))
        .finally(() => {
          making = false
        })
    }
    set(at + untilNextMorning(time, at))
  }

  return { check, make }
}
