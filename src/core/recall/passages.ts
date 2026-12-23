import { capturedText } from '../../shared/captures'
import type { ChatMessage } from '../../shared/types'
import type { MeaningLang } from './meaning'

// A chat's messages in pieces small enough to mean one thing: about 120 words, or 200 Chinese characters, ending on a
// sentence. Pure and repeatable, because `passages` keeps no text: a piece is found again by its message and number.

const FULL = 120
/** How much of the question goes along with each piece of its answer. */
const QUESTION = 24

const HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu
const words = (s: string) => s.replace(HAN, ' ').match(/[\p{L}\p{N}]+/gu)?.length ?? 0
const han = (s: string) => s.match(HAN)?.length ?? 0
/** In words; 200 Chinese characters count as 120. */
const size = (s: string) => words(s) + han(s) * 0.6

export const langOf = (s: string): MeaningLang => (han(s) > words(s) ? 'zh' : 'en')

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' })

/** A sentence too long for one piece (a table, a log) is cut where it gets full. */
function* units(text: string): Generator<string> {
  for (const { segment } of sentences.segment(text)) {
    if (size(segment) <= FULL) {
      yield segment
      continue
    }
    let piece = ''
    for (const word of segment.match(/[\p{Script=Han}]|[^\s\p{Script=Han}]+\s*|\s+/gu) ?? []) {
      if (piece && size(piece + word) > FULL) {
        yield piece
        piece = ''
      }
      piece += word
    }
    yield piece
  }
}

export function split(text: string): string[] {
  const out: string[] = []
  let piece = ''
  for (const unit of units(text)) {
    if (piece && size(piece + unit) > FULL) {
      out.push(piece)
      piece = ''
    }
    piece += unit
  }
  out.push(piece)
  return out.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** The start of the question, so an answer's pieces say what they're about. */
function opening(text: string): string {
  let out = ''
  for (const word of text.match(/[\p{Script=Han}]|[^\s\p{Script=Han}]+\s*|\s+/gu) ?? []) {
    if (size(out + word) > QUESTION) break
    out += word
  }
  return out.replace(/\s+/g, ' ').trim()
}

/** Each message's pieces, by message id. A message with nothing to say has none. */
export function passagesOf(messages: ChatMessage[]): Map<string, string[]> {
  const out = new Map<string, string[]>()
  let question = ''
  for (const m of messages) {
    if (m.role === 'user') {
      const text = [m.text, capturedText(m.captures)].filter(Boolean).join('\n')
      question = opening(text)
      out.set(m.id, split(text))
    } else {
      const asked = m.report ? '' : question
      out.set(m.id, split(m.text).map((p) => (asked ? `${asked} / ${p}` : p)))
    }
  }
  return out
}
