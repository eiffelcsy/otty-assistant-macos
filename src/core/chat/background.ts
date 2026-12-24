import { t } from '../../shared/i18n'
import type { AnswerLanguage } from '../../shared/types'
import { createExplainCache } from '../explainCache'
import { explainPrompt } from '../prompts'
import { activeProvider, FriendlyError, NoVisionError } from '../providers'
import { getStored } from '../settings'

// Model calls outside any chat's history: explain cards, chat titles and the connection test (split from `llm.ts`).

/** An explanation, or a failure with friendly words. Only real explanations are kept. */
async function fetchExplanation(term: string, around: string, language: AnswerLanguage): Promise<string> {
  const { text } = await activeProvider({ kind: 'explain', what: term }).complete({
    messages: [{ role: 'user', content: explainPrompt(term, around, language, getStored().homeLanguage) }],
    maxTokens: 300,
    reasoning: 'least'
  })
  if (!text) throw new FriendlyError(t('Hmm, Otty couldn’t think of a simple explanation. Try asking in the chat.'))
  return text
}

const explanations = createExplainCache(fetchExplanation)

export async function explainTerm(term: string, around: string, language: AnswerLanguage = 'en'): Promise<string> {
  try {
    return await explanations(term, around, language)
  } catch (err) {
    return err instanceof FriendlyError ? err.message : t('Otty couldn’t fetch that explanation right now.')
  }
}

/** What the explain card showed for a term, and where it appeared; nothing if it never loaded. */
export async function explained(term: string, language: AnswerLanguage): Promise<{ text: string; around: string } | null> {
  const hit = explanations.peek(term, language)
  if (!hit) return null
  return hit.text.then(
    (text) => ({ text, around: hit.around }),
    () => null
  )
}

/** One line, with no quotes or closing full stop, or nothing if there's no usable title. */
export function cleanTitle(raw: string): string {
  const line = raw.trim().split('\n')[0].trim()
  const bare = line.replace(/^title:\s*/i, '').replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』.。]+$/g, '').trim()
  return bare.length > 60 ? `${bare.slice(0, 59).trim()}…` : bare
}

/** A 32×32 grey PNG, written out so this needs no electron (D-90 stage 1). */
const GREY_SQUARE = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAAAAABWESUoAAAAFklEQVR4nGM4QQAwjCoYVTCqYKQqAABkziAuididbAAAAABJRU5ErkJggg=='

/** Sends a small grey square. True = the model can see, false = it can't, null = couldn't tell. */
async function canSeeImages(): Promise<boolean | null> {
  try {
    await activeProvider({ kind: 'check', what: 'a small grey square, to see if the model can see pictures' }).complete({
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:image/png;base64,${GREY_SQUARE}` } },
            { type: 'text', text: 'What colour is this? One word.' }
          ]
        }
      ],
      maxTokens: 10
    })
    return true
  } catch (err) {
    return err instanceof NoVisionError ? false : null
  }
}

export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const reply = await activeProvider({ kind: 'check', what: 'a test message' }).complete({ messages: [{ role: 'user', content: 'Say hi in 3 words.' }], maxTokens: 20 })
    const model = String(reply.model || getStored().model)
    const vision = await canSeeImages()
    const message =
      vision === false
        ? t('Connected to {model}. Heads up: this model can’t look at screen snips, but questions about text work fine.', { model })
        : t('Connected to {model}. Otty is ready to help.', { model })
    return { ok: true, message }
  } catch (err) {
    // They're looking at the key's own box, so not "check it in Settings".
    if (err instanceof FriendlyError && err.kind === 'key') return { ok: false, message: t('That key doesn’t look right. Check that you copied all of it.') }
    return { ok: false, message: err instanceof FriendlyError ? err.message : t('Couldn’t connect. Try again.') }
  }
}
