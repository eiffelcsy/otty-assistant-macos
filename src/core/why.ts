import { t, uiLocale } from '../shared/i18n'
import type { WhyKind, WhyStep } from '../shared/types'
import type { ActionRow, Because } from './ledger'
import type { RunEvent } from './runs/log'
import type { Memory } from '../shared/types'

// Why did you do that? (D-116). Code only: it walks what was written down when the change was made, back to something
// the user did. Pure over its sources. No step is ever made up: where the trail stops, it says so.

export interface MemoryRecord {
  memory: Memory
  because?: Because
}

export interface WhySources {
  action(id: number): ActionRow | undefined
  memory(id: number): MemoryRecord | undefined
  event(id: number): RunEvent | undefined
  runEvents(runId: string): RunEvent[]
  /** Undefined once the chat is deleted. */
  chatTitle(chatId: string): string | undefined
}

export const MAX_STEPS = 12

const MEMORY_TOOLS = new Set(['remember', 'forget'])

/** What happened, in words: a look-up and a memory's rows hold what the model was told, which isn't for reading. */
export function actionLabel(row: ActionRow, s: Pick<WhySources, 'memory' | 'runEvents'>): string {
  if ((row.tool === 'start_job' || row.tool === 'schedule_job') && row.ref) {
    const title = s.runEvents(row.ref)[0]?.detail
    if (title) return t('Started looking into “{title}”', { title })
  }
  if (MEMORY_TOOLS.has(row.tool)) {
    const text = row.ref ? s.memory(Number(row.ref))?.memory.text : undefined
    if (row.tool === 'forget') return t('Forgot something it knew')
    return text ? t('Noted “{text}”', { text }) : t('Noted something about you')
  }
  return row.summary
}

function lookedAt(tool: string): string {
  if (tool.startsWith('calendar_')) return t('Otty looked at your calendar')
  if (tool.startsWith('reminders_')) return t('Otty looked at your reminders')
  if (tool.startsWith('canvas_')) return t('Otty looked at Canvas')
  if (tool.startsWith('notion_')) return t('Otty looked in Notion')
  if (tool.startsWith('mail_')) return t('Otty looked at your mail')
  if (tool.startsWith('slack_')) return t('Otty looked in Slack')
  if (tool === 'find_files' || tool === 'list_folder' || tool === 'read_folder_file') return t('Otty looked in a folder you picked')
  if (tool === 'read_file') return t('Otty read a file in this chat')
  if (tool === 'recall_chats') return t('Otty looked through your earlier chats')
  if (tool === 'search_web') return t('Otty searched the web')
  return t('Otty looked something up')
}

const lost = (at: number): WhyStep => ({ line: t('Otty can’t tell any more: that chat was deleted.'), at })

function asked(s: WhySources, chatId: string | undefined, messageId: string | undefined, at: number): WhyStep {
  const chat = chatId ? s.chatTitle(chatId) : undefined
  if (!chatId || chat === undefined) return lost(at)
  return { line: t('You asked in “{chat}”', { chat }), at, ...(messageId ? { open: { chatId, messageId } } : {}) }
}

/** The steps behind an event, newest first, ending at what the user did. */
function fromEvent(s: WhySources, start: number, fallback: { chatId?: string; messageId?: string; at: number }): WhyStep[] {
  const out: WhyStep[] = []
  const seen = new Set<number>()
  let last: RunEvent | undefined
  for (let e = s.event(start); e && !seen.has(e.id) && seen.size < MAX_STEPS; e = e.cause === undefined ? undefined : s.event(e.cause)) {
    seen.add(e.id)
    last = e
    if (e.kind === 'asked' && e.runKind === 'chat') return [...out, asked(s, e.chatId, e.runId, e.at)]
    if (e.kind === 'asked') out.push({ line: t('Otty started looking into “{title}”', { title: e.detail }), at: e.at, ...(e.runId ? { open: { entry: `job:${e.runId}` } } : {}) })
    else if (e.kind === 'answered') out.push({ line: t('You answered its question'), at: e.at })
    else if (e.kind === 'timer') out.push({ line: t('Its time came'), at: e.at })
    else if (e.kind === 'wake') out.push({ line: t('Its time had passed, so it ran when your Mac woke'), at: e.at })
  }
  if (last && (last.runKind === 'morning' || last.runKind === 'nudge')) return [...out, { line: t('You turned this on in Settings'), at: last.at }]
  if (last && (last.runKind === 'recipe' || last.runKind === 'goal')) return [...out, { line: t('You started this in Plans'), at: last.at }]
  if (fallback.chatId) return [...out, asked(s, fallback.chatId, fallback.messageId, fallback.at)]
  return [...out, lost(last?.at ?? fallback.at)]
}

/** What it rested on, newest first: the pages and sources read, and what Otty already knew. */
function restedOn(s: WhySources, because: Because | undefined, at: number): WhyStep[] {
  const pages = (because?.pages ?? []).map((site): WhyStep => ({ line: t('Otty read {site}', { site }), at }))
  const looked = [...new Set((because?.looked ?? []).map(lookedAt))].map((line): WhyStep => ({ line, at }))
  const knew = (because?.memories ?? []).flatMap((id): WhyStep[] => {
    const m = s.memory(id)
    return m ? [{ line: t('Otty used what it knows: “{text}”', { text: m.memory.text }), at: m.memory.createdAt }] : []
  })
  return [...pages, ...looked, ...knew]
}

/** The middle is what gets cut: the change itself and what the user did always stay. */
const capped = (steps: WhyStep[]): WhyStep[] => (steps.length > MAX_STEPS ? [...steps.slice(0, MAX_STEPS - 1), steps[steps.length - 1]] : steps)

function ofAction(s: WhySources, row: ActionRow): WhyStep[] {
  const first: WhyStep = { line: actionLabel(row, s), at: row.at, open: { entry: `act:${row.id}` } }
  const agreed: WhyStep[] = row.agreed ? [{ line: row.agreed.words, at: row.agreed.at }] : []
  const from = { chatId: row.chatId, messageId: row.answerId, at: row.at }
  const job = row.jobId ? s.runEvents(row.jobId)[0] : undefined
  const start = row.cause ?? job?.id
  const origin = start === undefined ? [asked(s, from.chatId, from.messageId, from.at)] : fromEvent(s, start, from)
  return capped([first, ...agreed, ...restedOn(s, row.because, row.at), ...origin])
}

function ofMemory(s: WhySources, { memory, because }: MemoryRecord): WhyStep[] {
  const first: WhyStep = { line: t('Noted “{text}”', { text: memory.text }), at: memory.createdAt }
  if (memory.origin === 'settings') return [first, { line: t('You added it in your Notebook'), at: memory.createdAt }]
  if (memory.origin === 'observed') return [first, { line: t('Otty noticed it from how you use Otty'), at: memory.createdAt }]
  const actions = (because?.actions ?? []).flatMap((id): WhyStep[] => {
    const row = s.action(id)
    return row ? [{ line: actionLabel(row, s), at: row.at, open: { entry: `act:${id}` } }] : []
  })
  const origin = asked(s, because?.chatId ?? memory.sourceChatId, because?.messageId, memory.createdAt)
  return capped([first, ...actions, ...restedOn(s, because, memory.createdAt), origin])
}

function ofRun(s: WhySources, runId: string): WhyStep[] {
  const events = s.runEvents(runId)
  const start = events.filter((e) => e.kind === 'asked' || e.kind === 'timer' || e.kind === 'wake').at(-1) ?? events[0]
  return start ? capped(fromEvent(s, start.id, { chatId: start.chatId, at: start.at })) : []
}

/** Newest first. Empty when there's nothing by that id. */
export function why(s: WhySources, kind: WhyKind, id: string): WhyStep[] {
  if (kind === 'run') return ofRun(s, id)
  if (kind === 'memory') {
    const m = s.memory(Number(id))
    return m ? ofMemory(s, m) : []
  }
  const row = s.action(Number(id))
  return row ? ofAction(s, row) : []
}

/** "14:02", with the day when it wasn't today. */
export function whenShort(at: number, now = Date.now()): string {
  const d = new Date(at)
  const time = d.toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' })
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString(uiLocale() ?? 'en-GB', { day: 'numeric', month: 'short' })}, ${time}`
}
