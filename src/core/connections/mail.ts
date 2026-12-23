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

const HIDDEN =
  /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d]*[1-9])|opacity\s*:\s*0(?![.\d]*[1-9])|max-height\s*:\s*0(?![.\d]*[1-9])|(?<![-\w])color\s*:\s*(white\b|#fff(fff)?\b|rgba?\(\s*255\s*,\s*255\s*,\s*255|transparent)/i
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr'])

/** Classes a `<style>` block hides. shortcut: simple class rules only, a real CSS engine if mail starts hiding by selector. */
const hiddenClasses = (html: string): Set<string> => {
  const out = new Set<string>()
  for (const [, css] of html.matchAll(/<style\b[^<>]*>([\s\S]*?)<\/style/gi))
    for (const [, name, rules] of css.matchAll(/\.([\w-]+)[^{}]{0,200}\{([^{}]*)\}/g)) if (HIDDEN.test(rules)) out.add(name)
  return out
}

/** The mail without anything a reader couldn't see, in one pass over its tags. */
function visible(html: string): string {
  const classes = hiddenClasses(html)
  const tags = /<(\/?)([a-zA-Z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/g
  let out = ''
  let from = 0
  let skipping = ''
  let depth = 0
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    const [whole, close, rawName, attrs] = m
    const name = rawName.toLowerCase()
    if (skipping) {
      if (name === skipping && !attrs.endsWith('/')) depth += close ? -1 : 1
      if (!depth) {
        skipping = ''
        from = m.index + whole.length
      }
      continue
    }
    if (close || VOID.has(name)) continue
    const style = attrs.match(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/i)
    const cls = attrs.match(/\bclass\s*=\s*("([^"]*)"|'([^']*)')/i)
    const hidden =
      (style && HIDDEN.test(style[2] ?? style[3] ?? '')) ||
      /(^|\s)hidden(\s|=|$)/i.test(attrs.replace(/"[^"]*"|'[^']*'/g, '""')) ||
      (cls && (cls[2] ?? cls[3] ?? '').split(/\s+/).some((c) => classes.has(c)))
    if (!hidden || attrs.endsWith('/')) continue
    out += html.slice(from, m.index)
    skipping = name
    depth = 1
  }
  // An element never closed hides the rest, which is the safe way to be wrong.
  return skipping ? out : out + html.slice(from)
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
