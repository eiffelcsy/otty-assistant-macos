import { t } from '../shared/i18n'
import type { ActivityItem, SayItem } from '../shared/types'
import type { ToolOutcome } from './tools'

// D-87, Spec 14 Part 4: which questions the pool's speech box asks, oldest first. Pure, so it's tested without a Mac;
// `notify.ts` shows the box. A question is asked from the pool once: Not now, or answering it anywhere, ends it there.

/** One key per question, so a new question from the same look-up is asked again but the same one never is. */
export const sayKey = (item: Pick<ActivityItem, 'id' | 'waitUrl'>): string => `${item.id} ${item.waitUrl ?? ''}`

/**
 * The questions to ask now: look-ups waiting in a chat, minus those the user said Not now to and those whose chat
 * a window is showing (its card is right there). Nothing while everything is paused.
 */
export function sayQueue(items: readonly ActivityItem[], shownChat: string | null, dismissed: ReadonlySet<string>, paused: boolean): SayItem[] {
  if (paused) return []
  return items.flatMap((i) =>
    i.state === 'waiting' && i.work?.asking && i.work.chatId !== shownChat && !dismissed.has(sayKey(i))
      ? [{ id: i.id, title: i.title, card: { ...i.work.asking, title: voice()[i.work.asking.kind] ?? i.work.asking.title } }]
      : []
  )
}

/** In the speech box Otty asks in its own voice (Spec 14 Part 6); in a chat the answer around the card already does. */
const voice = (): Partial<Record<SayItem['card']['kind'], string>> => ({ read: t('Can I read this page?') })

/** A spoken line is a few words: Otty says what it did, never a paragraph. */
const LINE_MAX = 70

const short = (s: string): string => (s.length > LINE_MAX ? `${s.slice(0, LINE_MAX - 1).trim()}…` : s)

/**
 * Otty speaks (D-91): the short line the pool says after a change it made, or null for anything else. Only what
 * changed something the user would look for (the clipboard, Reminders, the calendar); a look or a search says nothing.
 */
export function spokenLine(tool: string, outcome: Pick<ToolOutcome, 'status' | 'result'>): string | null {
  if (outcome.status !== 'done') return null
  if (tool === 'copy_to_clipboard') return t('Copied!')
  if (tool === 'create_reminder') return short(outcome.result.replace(/^Reminder added: (.*)$/s, (_, item: string) => t('Reminder set: {item}', { item })))
  if (tool === 'plan_event') return short(outcome.result.replace(/^Added (.+?) to the calendar:.*$/s, (_, title: string) => t('Added {title} to your calendar', { title })))
  return null
}

/** What the pool says when a look-up's report lands in a chat that isn't on show. */
export const reportLine = (title: string): string => short(t('I finished looking into “{title}”', { title }))

/** A habit Otty noticed, said the way its Noted line says it. */
export const habitLine = (text: string): string => short(t('Noticed: {text}', { text }))

/** D-93: the pool's line when the morning note is written. */
export const morningLine = (): string => t('Your morning note is ready')
