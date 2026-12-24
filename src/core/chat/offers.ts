import { t, uiLocale } from '../../shared/i18n'
import { randomUUID } from 'crypto'
import type { AnswerLanguage, ChatEvent, ConfirmCard } from '../../shared/types'
import { describeWhen, parseDue } from '../../shared/when'
import { firstRun, parseRepeat, repeatWords, runsPerMonth } from '../../shared/repeat'
import { cleanFields, parseLocal, whenWords } from '../calendar/fields'
import type { EventStore, StoredEvent } from '../calendar/store'
import { eventCard, jobCard } from '../cards'
import { isKnownUrl, urlsIn } from '../knownUrls'
import type { SessionHooks } from '../llm'
import type { Thread } from '../store'
import { text, type ToolOutcome } from '../tools'
import { capitalised, type Answer } from './turn'

// What a chat's model may only ask for, and a card decides: an event on Otty's calendar, and a look-up (split from
// `llm.ts`). The model's words are checked here, never trusted.

/** Shows a card in the turn and resolves to the user's answer. */
export type Confirm = (card: ConfirmCard) => Promise<boolean>

/**
 * D-73: the model only asks. The times are checked here, never trusted, and the card is what adds the event. An all-day
 * end written as a day is the last day, so it's stored as the midnight after it.
 */
export async function planEvent(confirm: Confirm, events: EventStore, thread: Thread, answer: Answer, args: Record<string, unknown>): Promise<ToolOutcome> {
  const bad: ToolOutcome = { result: 'That needs a title, and a start before its end in YYYY-MM-DDTHH:MM, at most 14 days long.', status: 'error' }
  const s = typeof args.start === 'string' ? args.start : ''
  const e = typeof args.end === 'string' ? args.end : ''
  const start = parseLocal(s)
  const parsedEnd = parseLocal(e)
  if (start === null || parsedEnd === null) return bad
  const allDay = args.all_day === true || (!s.includes('T') && !e.includes('T'))
  const endDay = new Date(parsedEnd)
  const end = allDay && !e.includes('T') ? new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate() + 1).getTime() : parsedEnd
  const fields = cleanFields({ title: args.title, start, end, allDay, notes: args.notes })
  if (!fields) return bad
  const when = whenWords(fields.start, fields.end, fields.allDay)
  if (!(await confirm(eventCard(fields.title, whenWords(fields.start, fields.end, fields.allDay, uiLocale()))))) return { result: 'The user declined.', status: 'denied' }
  const now = Date.now()
  const event: StoredEvent = {
    id: randomUUID(),
    title: fields.title,
    start: fields.start,
    end: fields.end,
    allDay: fields.allDay,
    ...(fields.notes ? { notes: fields.notes } : {}),
    madeBy: 'otty',
    chatId: thread.id,
    answerId: answer.id,
    created: now,
    updated: now
  }
  events.save(event)
  return { result: `Added “${fields.title}” to the calendar: ${when}.`, status: 'done', undo: { ref: event.id, label: t('Remove “{title}” from the calendar', { title: fields.title }) } }
}

/** The model only asks. The card is what starts a job, so a hostile page can't. */
export async function offerJob(
  { confirm, hooks, tell, cause }: { confirm: Confirm; hooks: SessionHooks; tell: (e: ChatEvent) => void; cause?: number },
  thread: Thread,
  answer: Answer,
  args: Record<string, unknown>,
  language: AnswerLanguage,
  later = false
): Promise<ToolOutcome> {
  const title = text(args, 'title').trim().slice(0, 80)
  const brief = text(args, 'brief').trim().slice(0, 2_000)
  if (!title || !brief || !hooks.startJob) return { result: 'That needs a title and a brief.', status: 'error' }
  const asked = later ? parseDue(args.at) : null
  if (later && !asked) return { result: 'That time isn’t usable: it has passed, is under a minute away, is more than a month off, or isn’t a time. Ask the user when they mean.', status: 'error' }
  const repeat = asked && args.repeat !== undefined && args.repeat !== 'once' ? parseRepeat(args.repeat, asked) : null
  if (asked && args.repeat !== undefined && args.repeat !== 'once' && !repeat) return { result: 'Repeats can be daily, weekdays or weekly. Ask the user which they mean.', status: 'error' }
  const dueAt = asked && repeat ? firstRun(repeat, asked) : asked
  const deep = !later && args.depth === 'deep'
  const cost = (await hooks.jobCost?.(deep).catch(() => '')) ?? ''
  const costLine = `${deep ? `\n\n${t('A deep look: about 40 pages, up to half an hour.')}` : ''}${cost ? `\n\n${cost}` : ''}`
  const when = repeat && dueAt ? t('{repeat}, starting {when}', { repeat: capitalised(repeatWords(repeat, dueAt)), when: describeWhen(dueAt) }) : dueAt ? capitalised(describeWhen(dueAt)) : ''
  const often = repeat ? `${uiLocale() ? '' : ' '}${t('That’s about {n} looks a month, each with its own note, until you cancel it in the Logbook.', { n: runsPerMonth(repeat) })}` : ''
  const detail = dueAt
    ? `${t('{when}, Otty will look this up on public web pages, using your AI key, and leave a note in the Logbook. It won’t send or change anything.', { when })}${often}${uiLocale() ? '' : ' '}${t('Otty has to be running then; if your Mac is asleep, it looks when it wakes.')}\n\n${brief}\n\n${t('Only this text goes with it.')}${costLine}`
    : `${brief}\n\n${t('Otty will look this up on public web pages using your AI key, and only this text goes with it.')}${costLine}`
  const heading = repeat ? t('Check this regularly?') : dueAt ? t('Look into this later?') : t('Look into this in the background?')
  if (!(await confirm(jobCard(heading, title, detail, Boolean(dueAt), Boolean(hooks.overCap?.()))))) return { result: 'The user declined.', status: 'denied' }
  const seedUrls = urlsIn(brief).filter((url) => isKnownUrl(url, thread.history))
  const jobId = randomUUID()
  const problem = await hooks.startJob({ id: jobId, title, brief, sourceThread: thread.id, seedUrls, language, ...(deep ? { deep } : {}), ...(dueAt ? { dueAt } : {}), ...(repeat ? { repeat } : {}), ...(cause !== undefined ? { cause } : {}) })
  if (problem) return { result: problem, status: 'error' }
  answer.jobs = [...(answer.jobs ?? []), { id: jobId, title }]
  tell({ type: 'job', id: answer.id, job: { id: jobId, title } })
  const undo = { ref: jobId, label: t('Stop looking into “{title}”', { title }) }
  if (repeat && dueAt) return { result: `Scheduled ${repeatWords(repeat, dueAt, false)}, starting ${describeWhen(dueAt, undefined, false)}. Each look leaves its own note in the Logbook.`, status: 'done', undo }
  return { result: dueAt ? `Scheduled for ${describeWhen(dueAt, undefined, false)}. The user will find the note in the Logbook.` : 'Started. Its card in this chat shows how it’s going, and the report will arrive at the end of this chat.', status: 'done', undo }
}
