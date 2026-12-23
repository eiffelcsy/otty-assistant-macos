import { fold } from '../shared/match'

// D-106: a search made only of words the user typed in this chat can't carry out what Otty read, so it needs no card.
// Whatever can't be checked word by word (an address, a number with separators) must appear whole.

const STOP = new Set('a an and are as at be best between by can compare do does for from how i in is it me my of on or the to versus vs what when where which who why with'.split(' '))
/** A chunk that's an address or a number with separators: split apart, its pieces could be put together differently. */
const WHOLE = /[\p{L}\p{N}][.@:/\\_=&?#%+-]+[\p{L}\p{N}]/u
const HAN = /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u
const trim = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

function words(text: string): string[] {
  return (fold(text).match(/[\p{L}\p{N}]+/gu) ?? []).flatMap((word) => {
    if (!HAN.test(word)) return [word]
    // Chinese has no spaces, so it's compared in pairs of characters.
    const chars = Array.from(word)
    return chars.length < 2 ? chars : chars.slice(1).map((c, i) => chars[i] + c)
  })
}

const whole = (text: string) => fold(text).split(/\s+/).map(trim).filter((c) => WHOLE.test(c) && !HAN.test(c))

export function onlyOwnWords(query: string, typed: string): boolean {
  const said = new Set(words(typed))
  for (const c of typed) if (HAN.test(c)) said.add(c)
  const chunks = new Set(whole(typed))
  const asked = words(query)
  return asked.some((w) => !STOP.has(w)) && asked.every((w) => STOP.has(w) || said.has(w)) && whole(query).every((c) => chunks.has(c))
}
