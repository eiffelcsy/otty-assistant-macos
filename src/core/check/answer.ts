import { t } from '../../shared/i18n'
import { claims } from './citations'
import { wrongNumbers } from './numbers'

/** How many cited numbers make an answer worth working through again. */
const ENOUGH = 3

/** For an answer that read pages: a short note when its own numbers don't add up. Code only, so it costs nothing. */
export function answerMismatch(text: string): string | undefined {
  const cited = claims(text).flatMap((c) => (c.urls.length ? (c.sentence.match(/\d[\d,.]*/g) ?? []) : []))
  if (cited.length < ENOUGH) return undefined
  const [wrong] = wrongNumbers(text)
  return wrong && t('One number didn’t add up: “{said}” should be {should}.', { said: wrong.said, should: wrong.should })
}
