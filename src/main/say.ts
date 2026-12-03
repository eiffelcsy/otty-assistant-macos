import type { ActivityItem, SayItem } from '../shared/types'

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
      ? [{ id: i.id, title: i.title, card: { ...i.work.asking, title: VOICE[i.work.asking.kind] ?? i.work.asking.title } }]
      : []
  )
}

/** In the speech box Otty asks in its own voice (Spec 14 Part 6); in a chat the answer around the card already does. */
const VOICE: Partial<Record<SayItem['card']['kind'], string>> = { read: 'Can I read this page?' }
