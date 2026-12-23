import type { Message } from '../providers'

// Citations by code (ROADMAP 1.8): a linked claim has to point at a page Otty read, and that page has to hold the
// claim's numbers and names. What fails here is only a suspect; the model gets a second look at it.

export interface Page {
  url: string
  title: string
  text: string
}

export interface Claim {
  /** The sentence in plain words, links reduced to their text. */
  sentence: string
  urls: string[]
  /** Under a heading, or in a table, a list of sources or "What I couldn’t find". */
  aside: boolean
}

const href = (url: string): string => {
  try {
    const u = new URL(url)
    u.hash = ''
    return u.href
  } catch {
    return url
  }
}

/** What `read_page` returned in these steps, by address. */
export function pagesRead(history: readonly Message[]): Map<string, Page> {
  const asked = new Map<string, string>()
  const out = new Map<string, Page>()
  for (const m of history) {
    if (m.role === 'assistant') {
      for (const c of m.tool_calls ?? []) {
        if (c.function.name !== 'read_page') continue
        try {
          asked.set(c.id, String((JSON.parse(c.function.arguments) as { url?: unknown }).url))
        } catch {
          // Bad JSON: nothing was read.
        }
      }
    }
    if (m.role !== 'tool' || !asked.has(m.tool_call_id)) continue
    const got = /^(?:# (.*)\n)?Source: (\S+)\n\n([\s\S]*)$/.exec(m.content)
    if (!got) continue
    const page = { url: got[2], title: got[1] ?? '', text: got[3] }
    out.set(href(got[2]), page)
    out.set(href(asked.get(m.tool_call_id)!), page)
  }
  return out
}

/** What each search came back with. A claim cited from a result rests on its summary, though the page wasn't opened. */
export function searchesSeen(history: readonly Message[]): string[] {
  const ids = new Set(history.flatMap((m) => (m.role === 'assistant' ? (m.tool_calls ?? []).filter((c) => c.function.name === 'search_web').map((c) => c.id) : [])))
  return history.flatMap((m) => (m.role === 'tool' && ids.has(m.tool_call_id) ? [m.content] : []))
}

export const pageAt = (pages: Map<string, Page>, url: string): Page | undefined => pages.get(href(url))

/** A claim the user is told is Otty's own thinking, so it needs no page. */
export const OWN = /\(my own reasoning\)|（我自己的推[斷論]）/i
export const NOT_FOUND_HEADING = /^#{1,6}\s.*(?:couldn[’']t find|could not find|找不到|未能找到|查不到)/im
export const SOURCES_HEADING = /^#{1,6}\s+(?:sources|來源|資料來源|参考|參考資料)\s*:?\s*$/i

const LINK = /\[([^\]]*)\]\(<?(https?:\/\/[^)\s>]+)>?[^)]*\)|<(https?:\/\/[^>\s]+)>|(https?:\/\/[^\s)<>]+)/g

/** Every sentence of a report's text, with the addresses it cites. */
export function claims(markdown: string): Claim[] {
  const out: Claim[] = []
  let aside = false
  for (const line of markdown.replace(/```(?!doc\b)\w+[\s\S]*?```/g, '').split('\n')) {
    if (/^\s*(?:```|$)/.test(line)) continue
    if (/^#{1,6}\s/.test(line)) {
      aside = NOT_FOUND_HEADING.test(line) || SOURCES_HEADING.test(line)
      continue
    }
    const table = line.trim().startsWith('|')
    const links: string[] = []
    const held = line.replace(LINK, (_, text: string | undefined, a?: string, b?: string, c?: string) => {
      const url = (a ?? b ?? c)!
      links.push(url)
      return `⁅${links.length - 1}:${text ?? ''}⁆`
    })
    for (const part of table ? [held] : held.split(/(?<=[.!?](?:⁆|\)|\*)*)\s+|(?<=[。！？])/)) {
      const urls = [...part.matchAll(/⁅(\d+):/g)].map((m) => links[Number(m[1])])
      const sentence = part
        .replace(/\s*[（(]\s*(?:⁅\d+:[^⁆]*⁆[\s,;，、]*)+[）)]/g, '')
        .replace(/⁅\d+:([^⁆]*)⁆/g, '$1')
        .replace(/^\s*(?:[-*>]|\d+\.)\s+/, '')
        .replace(/\*\*|__/g, '')
        .trim()
      // A link with nothing said about it (a list of places) claims nothing.
      const only = part.replace(/⁅\d+:[^⁆]*⁆/g, '')
      if (sentence && (/\p{L}|\d/u.test(only) || !urls.length)) out.push({ sentence, urls, aside: aside || table })
    }
  }
  return out
}

const plainNumber = (n: string) => n.replace(/,/g, '').replace(/\.0+$/, '')
const numbersIn = (s: string) => (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(plainNumber)

const NOT_NAMES = new Set(
  'A An And As At But By For From He Her His I If In It Its My No Not Of On Or Our She So That The Their There These They This Those To We What When Where Which While With You Your Also Both Each All Most Some However Here Otty Yes Then Than Take'.split(' ')
)

function namesIn(sentence: string): string[] {
  return [...sentence.matchAll(/\b[A-Z][A-Za-z0-9’'&-]*/g)].flatMap((m) => {
    const opens = m.index === 0 && !/^[A-Z][A-Za-z0-9’'&-]*\s+[A-Z]/.test(sentence)
    return opens || NOT_NAMES.has(m[0]) ? [] : [m[0].replace(/[’']s$/, '')]
  })
}

const HAN = /\p{Script=Han}/u
const hanWords = (s: string) => [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(s)].flatMap((w) => (w.isWordLike && w.segment.length > 1 && HAN.test(w.segment) ? [w.segment] : []))

/** True when the page holds the claim's numbers and names, however they're formatted. */
export function holds(sentence: string, page: Page): boolean {
  const text = `${page.title}\n${page.text}`
  const numbers = new Set(numbersIn(text))
  const lower = text.toLowerCase()
  // What comes after an equals sign is worked out, not quoted; `numbers.ts` checks it.
  if (!numbersIn(sentence.replace(/[=≈＝]\s*\S+/g, '')).every((n) => numbers.has(n))) return false
  if (!namesIn(sentence).every((n) => lower.includes(n.toLowerCase()))) return false
  // Chinese is only compared with a Chinese page; across languages the numbers are what code can check.
  if (!HAN.test(text)) return true
  const words = hanWords(sentence)
  return !words.length || words.filter((w) => text.includes(w)).length * 2 >= words.length
}

/** The part of the page that shares the most with the claim, for the second look. */
export function bestPassage(sentence: string, page: Page, size = 800): string {
  const facts = [...numbersIn(sentence), ...namesIn(sentence), ...hanWords(sentence)].map((f) => f.toLowerCase())
  let best = page.text.slice(0, size)
  let score = 0
  for (let at = 0; at < page.text.length; at += size / 2) {
    const window = page.text.slice(at, at + size)
    const flat = window.toLowerCase().replace(/(?<=\d),(?=\d)/g, '')
    const n = facts.filter((f) => flat.includes(f)).length
    if (n > score) [best, score] = [window, n]
  }
  return best
}
