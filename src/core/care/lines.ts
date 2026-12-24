// D-105b: every line Look after me says in code, and what it may never say: no health claims, people, weight, moods,
// money or guilt. The model's wording is held to the same list.
import { t } from '../../shared/i18n'

const BANNED_EN =
  /\b(health\w*|unhealthy|sick|ill(ness)?|diagnos\w*|doctor says|anxi\w+|depress\w+|stress(ed)?|weight|diet|calories?|bmi|money|salary|debts?|overspen\w+|spending|broke|friends?|partner|boyfriend|girlfriend|your (mum|mom|dad|boss|wife|husband)|you failed|failed to|missed|still haven['’]?t|haven['’]?t even|disappoint\w*|lonely|lazy|should have)\b/i
const BANNED_ZH = /健康|生病|患病|診斷|焦慮|抑鬱|壓力大|體重|減肥|卡路里|金錢|薪金|欠債|花費|朋友|伴侶|男友|女友|失敗|錯過|還沒有|仍未|失望|寂寞|孤單|懶惰|早就應該/
const ADDRESS = /https?:|www\.|@|\b[a-z0-9-]+\.[a-z]{2,}\//i

/** Whether Otty's own words are fit to say. `titles` are the user's, and aren't judged. */
export function fitToSay(line: string, titles: string[] = []): boolean {
  const own = titles.reduce((s, title) => (title ? s.split(title).join(' ') : s), line)
  return !BANNED_EN.test(own) && !BANNED_ZH.test(own) && !ADDRESS.test(line)
}

export const clashLine = (a: string, b: string, time: string): string => t('“{a}” and “{b}” are both at {time} tomorrow.', { a, b, time })
export const prepLine = (title: string, time: string): string => t('“{title}” at {time} tomorrow has no gap before it. Look at it tonight?', { title, time })
export const stretchLine = (time: string): string => t('A stretch? You’ve been at it since {time}.', { time })
export const bedLine = (): string => t('It’s later than your usual. Call it a night?')
export const pushLine = (goal: string): string => t('You said “{goal}” mattered, and it’s moved three times. Keep it, shrink it, or let it go?', { goal })
