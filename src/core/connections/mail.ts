// What every mail source gives, and how a mail's words are made safe to read (D-108). A mail is anyone's words: nothing
// hidden in it is read, nothing in it is fetched, codes and keys are masked, and there is no way to send from here.
import { maskSecrets } from '../../shared/secrets'
import { htmlToText } from '../pageReader'
import { LIMITS } from './types'

export interface Mail {
  /** `gmail:`, `outlook:` or `apple:` and the service's id. */
  id: string
  from: string
  to: string[]
  /** Epoch ms. */
  date: number
  subject: string
  /** A preview in a search, the body once read. */
  text: string
}

export interface MailQuery {
  query: string
  days?: number
  from?: string
  unread?: boolean
}

export interface Draft {
  to: string[]
  subject: string
  body: string
}

const CODE_WORDS = /code|verification|OTP|one[- ]time|passcode|驗證碼|验证码/i

/** Sign-in codes: 4 to 8 digits on a line near one that names a code. */
export function maskCodes(text: string): string {
  const lines = text.split('\n')
  return lines
    .map((line, i) => (CODE_WORDS.test(`${lines[i - 1] ?? ''} ${line} ${lines[i + 1] ?? ''}`) ? line.replace(/(?<![\d])\d{3}[ -]?\d{1,5}(?![\d])/g, '••••') : line))
    .join('\n')
}

/** Everything from the first quoted reply on is the past, already in the thread. */
const QUOTED = /^(>|On .{0,200}wrote:$|-{3,} ?(Original Message|Forwarded message)|_{10,}|From: .+@|寄件者[:：]|發件人[:：]|於.{0,100}寫道[:：])/

export const clean = (value: unknown, max: number): string => maskCodes(maskSecrets(typeof value === 'string' ? value : '').text).slice(0, max).trim()

export function body(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const at = lines.findIndex((l, i) => i > 0 && QUOTED.test(l.trim()))
  return clean((at > 0 ? lines.slice(0, at) : lines).join('\n').replace(/\n{3,}/g, '\n\n'), LIMITS.mailChars)
}

/** Hides an element and everything in it, whatever is inside. */
const GONE = /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?![.\d]*[1-9])|max-height\s*:\s*0(?![.\d]*[1-9])/i
/** These hide only the words they apply to: newsletters set size 0 around everything and a real size again inside. */
const SIZE = /font-size\s*:\s*([\d.]*)\s*(%|em\b)?/i
const COLOUR = /(?<![-\w])color\s*:\s*([^;]+)/i
const WHITE = /^\s*(white\b|#fff(fff)?\b|rgba?\(\s*255\s*,\s*255\s*,\s*255|transparent)/i
const BACK = /background(?:-color)?\s*:\s*([^;]+)/i
const NO_BACK = /^\s*(none|inherit|initial)\b/i
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr'])

/** What each class in a `<style>` block sets. shortcut: simple class rules only, a real CSS engine if mail starts hiding by selector. */
const classStyles = (html: string): Map<string, string> => {
  const out = new Map<string, string>()
  for (const [, css] of html.matchAll(/<style\b[^<>]*>([\s\S]*?)<\/style/gi))
    for (const [, name, rules] of css.matchAll(/\.([\w-]+)[^{}]{0,200}\{([^{}]*)\}/g)) out.set(name, `${out.get(name) ?? ''};${rules}`)
  return out
}

/** No real mail nests this far, and following one that does would take too long. */
const DEEPEST = 2000

interface Look {
  name: string
  gone: boolean
  tiny: boolean
  white: boolean
  /** On a colour, where white words show. */
  onColour: boolean
}

/** How an element looks, from its own style and what it takes from around it. */
function look(name: string, attrs: string, around: Look, classes: Map<string, string>): Look {
  const value = (attr: string) => {
    const m = attrs.match(new RegExp(`\\b${attr}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))
    return m?.[2] ?? m?.[3] ?? ''
  }
  // The element's own style wins over its classes, so it's looked at first.
  const styles = [value('style'), ...value('class').split(/\s+/).map((c) => classes.get(c) ?? '')].filter(Boolean)
  const first = (re: RegExp) => styles.map((s) => s.match(re)).find(Boolean)
  const size = first(SIZE)
  const colour = first(COLOUR)?.[1]
  const back = first(BACK)?.[1] ?? (value('bgcolor') || undefined)
  return {
    name,
    gone: around.gone || styles.some((s) => GONE.test(s)) || /(^|\s)hidden(\s|=|$)/i.test(attrs.replace(/"[^"]*"|'[^']*'/g, '""')),
    // A share of nothing is still nothing.
    tiny: size && size[1] !== '' ? Number(size[1]) === 0 || (Boolean(size[2]) && around.tiny) : around.tiny,
    white: colour === undefined ? around.white : WHITE.test(colour),
    onColour: back === undefined || NO_BACK.test(back) ? around.onColour : !WHITE.test(back)
  }
}

/** The mail without anything a reader couldn't see, in one pass over its tags. */
function visible(html: string): string {
  const classes = classStyles(html)
  const tags = /<(\/?)([a-zA-Z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/g
  const open: Look[] = [{ name: '', gone: false, tiny: false, white: false, onColour: false }]
  let out = ''
  let from = 0
  const words = (to: number) => {
    const now = open[open.length - 1]
    if (!now.gone && !now.tiny && (!now.white || now.onColour)) out += html.slice(from, to)
  }
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    const [whole, close, rawName, attrs] = m
    const name = rawName.toLowerCase()
    words(m.index)
    from = m.index + whole.length
    if (close) {
      // Closes whatever was left open inside it; one that was never opened closes nothing.
      const at = open.findLastIndex((l) => l.name === name)
      if (at > 0) open.length = at
    } else if (open.length > DEEPEST) return out
    else if (!VOID.has(name) && !attrs.endsWith('/')) open.push(look(name, attrs, open[open.length - 1], classes))
    if (!open[open.length - 1].gone) out += whole
  }
  // An element never closed hides the rest, which is the safe way to be wrong.
  words(html.length)
  return out
}

/** A link reads as its words and the host it really goes to. Pictures are never loaded. */
export function mailText(html: string): string {
  const linked = visible(html).replace(/<a\b[^<>]*?\bhref\s*=\s*["'](https?:\/\/[^"']+)["'][^<>]*>([\s\S]*?)<\/a\s*>/gi, (_all, href: string, words: string) => {
    let host = ''
    try {
      host = new URL(href).host
    } catch {
      // Not an address: the words stand alone.
    }
    return host ? `${words} (${host})` : words
  })
  return htmlToText(linked).text
}

const ADDRESS = /[^\s<>(),;:"']+@[^\s<>(),;:"']+\.[^\s<>(),;:"'.]+/

/** The bare address in “Name <a@b.c>”, or null. */
export const addressOf = (value: string): string | null => value.match(ADDRESS)?.[0].toLowerCase() ?? null
