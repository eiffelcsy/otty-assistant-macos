import type { AnswerLanguage, PracticeAnswer } from '../../shared/types'
import { explained } from '../../core/chat/background'
import { denDid } from '../../core/den'
import { definedIn, exampleFrom, firstSentence, phraseStore } from '../../core/phrases'
import { slipStore } from '../../core/slips'
import * as settings from '../../core/settings'
import { chat, setHomeWidgets } from '../core'
import { handle } from './check'

// The phrasebook and the mistakes that keep coming back (ROADMAP 4.11, 5.6).

/** What the card on screen said about a term: an explain card, or a looked-up word in the chat. */
async function meaningOf(term: string, lang: AnswerLanguage): Promise<{ meaning: string; example: string } | null> {
  const card = await explained(term, lang)
  if (card) return { meaning: firstSentence(card.text), example: exampleFrom(card.around, term) }
  return definedIn(chat.shown.messages, term)
}

export function registerWriting(): void {
  handle('slips:learn', (_e, answerId: string, kept: number[]) => chat.learnSlips(answerId, kept))
  handle('slips:list', () => slipStore().recurring())
  handle('slips:remove', (_e, id: number) => {
    slipStore().remove(id)
    return slipStore().recurring()
  })
  handle('phrases:list', () => phraseStore().all())
  handle('phrases:save', async (_e, term: string, lang: AnswerLanguage) => {
    const found = await meaningOf(term, lang)
    if (found?.meaning) {
      const first = !phraseStore().all().length
      phraseStore().save({ term, lang, ...found, source: chat.shown.app })
      denDid('phrase')
      const widgets = settings.getStored().homeWidgets
      if (first && !widgets.includes('phrases')) setHomeWidgets([...widgets, 'phrases'])
    }
    return phraseStore().all()
  })
  handle('phrases:remove', (_e, id: string) => {
    phraseStore().remove(id)
    return phraseStore().all()
  })
  handle('phrases:answer', (_e, id: string, answer: PracticeAnswer) => {
    phraseStore().answer(id, answer)
    return phraseStore().all()
  })
}
