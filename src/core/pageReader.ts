import { lookup } from 'dns/promises'
import { isIP } from 'net'
import { checkedUrl, formatPage, WebError } from './web'
import type { LookupFunction } from 'net'
import { connectingVia, LocalOnlyError, refused, send } from './net'

// Reads a web page from the Mac, for services with no page reader of their own. A hostile page could try to send
// Otty to something only this Mac can reach, such as a router, so every address is checked before it's opened.
// No Electron imports, so it can be tested on its own.

const MAX_REDIRECTS = 4
const MAX_BYTES = 3_000_000
const TIMEOUT_MS = 15_000
const READABLE = /^(text\/(html|plain)|application\/xhtml\+xml)/i

function privateIPv4(ip: string): boolean {
  const [a, b, c] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 198 && (b === 18 || b === 19))
  )
}

/** The eight 16-bit groups of an IPv6 address, or null if it can't be read. */
function ipv6Groups(ip: string): number[] | null {
  const dotted = ip.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/)
  let text = ip
  if (dotted) {
    const [a, b, c, d] = dotted[2].split('.').map(Number)
    text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const [head, tail] = text.split('::')
  const parse = (s?: string) => (s ? s.split(':').map((g) => parseInt(g, 16)) : [])
  const start = parse(head)
  const end = parse(tail)
  const missing = 8 - start.length - end.length
  if (tail === undefined ? missing !== 0 : missing < 0) return null
  return [...start, ...Array(missing).fill(0), ...end]
}

/** True for anything that isn't a public internet address. If in doubt, it counts as private. */
export function isPrivateAddress(ip: string): boolean {
  const kind = isIP(ip)
  if (kind === 4) return privateIPv4(ip)
  if (kind !== 6) return true
  const g = ipv6Groups(ip)
  if (!g) return true
  if (g.slice(0, 7).every((x) => x === 0)) return true // :: and ::1
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) {
    return privateIPv4(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`) // an IPv4 address in IPv6 clothes
  }
  if (g[0] === 0x64 && g[1] === 0xff9b) return true // NAT64 can reach IPv4 addresses
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xff00) === 0xff00
}

type Resolve = (host: string) => Promise<string[]>

const resolveHost: Resolve = async (host) => (await lookup(host, { all: true })).map((a) => a.address)

const blocked = () => new WebError('Otty can only read public web pages.', false)

/** The lookup the connection itself uses, refusing a private answer: what was checked is what gets opened. */
export function publicLookup(resolve: Resolve): LookupFunction {
  return (host, options, callback) => {
    resolve(host).then(
      (addresses) => {
        if (!addresses.length || addresses.some(isPrivateAddress)) return callback(blocked(), '', 0)
        const all = addresses.map((address) => ({ address, family: isIP(address) }))
        if (options.all) callback(null, all)
        else callback(null, all[0].address, all[0].family)
      },
      (err: NodeJS.ErrnoException) => callback(err, '', 0)
    )
  }
}

/** Refuses anything but a public address on a normal web port. */
async function assertPublic(url: URL, resolve: Resolve): Promise<void> {
  if (url.port && url.port !== '80' && url.port !== '443') throw blocked()
  const host = url.hostname.replace(/^\[|\]$/g, '')
  let addresses: string[]
  if (isIP(host)) addresses = [host]
  else {
    if (!host.includes('.')) throw blocked()
    addresses = await resolve(host).catch(() => {
      throw new WebError('Otty couldn’t find that website.', false)
    })
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) throw blocked()
}

const META_CHARSET = /<meta[^>]+charset=["']?([\w-]+)/i

/** Text in the charset its header or its <meta> tag names: many Chinese pages are still in GBK or Big5. */
function decodeBody(bytes: Buffer, type: string): string {
  const charset = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? bytes.toString('latin1', 0, 1024).match(META_CHARSET)?.[1]
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    return bytes.toString('utf8') // a charset nobody knows
  }
}

/** The body as text, stopping at the size limit. */
async function bodyText(res: Response, type: string): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.length
  }
  await reader.cancel().catch(() => {})
  return decodeBody(Buffer.concat(chunks), type)
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' }

function decode(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole
    const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole
  })
}

const HIDDEN_BLOCK = /<!--|<(head|title|script|style|noscript|template|svg|nav|footer|form|iframe)\b/gi

/**
 * The page without comments and blocks that aren't reading text. One pass with indexOf: a lazy regex rescans to the
 * end for every block that never closes, so a hostile page of unclosed tags froze the app for minutes.
 */
function withoutHidden(html: string): string {
  const lower = html.toLowerCase()
  const kept: string[] = []
  // A block with no close after it has none after any later opening either, so each is looked for to the end once.
  const unclosed = new Set<string>()
  let at = 0
  HIDDEN_BLOCK.lastIndex = 0
  for (let m = HIDDEN_BLOCK.exec(html); m; m = HIDDEN_BLOCK.exec(html)) {
    const close = m[1] ? `</${m[1].toLowerCase()}` : '-->'
    const end = unclosed.has(close) ? -1 : lower.indexOf(close, HIDDEN_BLOCK.lastIndex)
    if (end < 0) {
      unclosed.add(close) // left open (`</head>` often is): only the tag goes, as the rest of the tags do later
      continue
    }
    kept.push(html.slice(at, m.index), ' ')
    at = m[1] ? lower.indexOf('>', end) + 1 || html.length : end + 3
    HIDDEN_BLOCK.lastIndex = at
  }
  kept.push(html.slice(at))
  return kept.join('')
}

/** A page's title and readable text. */
export function htmlToText(html: string): { title: string; text: string } {
  const title = decode(html.match(/<title[^<>]*>([^<]*)/i)?.[1] ?? '').replace(/\s+/g, ' ').trim()
  const text = decode(
    withoutHidden(html)
      .replace(/<(br|hr)\b[^<>]*>/gi, '\n')
      .replace(/<\/(p|div|li|tr|section|article|blockquote|h[1-6])\s*>/gi, '\n')
      // [^<>]: a `<` that never closes would make [^>] scan to the end from every later `<`.
      .replace(/<[^<>]*>/g, ' ')
  )
    .replace(/[ \t\f\r]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { title, text }
}

/** `allowed` holds a run to its list of sites (D-100), at every hop. */
export async function readPageFromMac(address: string, fetchImpl: typeof fetch = send, resolve: Resolve = resolveHost, allowed: (url: URL) => boolean = () => true): Promise<string> {
  const dispatcher = connectingVia(publicLookup(resolve))
  try {
    return await readThrough(checkedUrl(address), dispatcher, fetchImpl, resolve, allowed)
  } finally {
    void dispatcher.close()
  }
}

/**
 * A redirect to a sign-in screen: the page is behind the user's account (Gmail, a bank), which Otty never has, since it
 * reads with no cookies. Saying so beats handing the model a login form to make sense of.
 */
const SIGN_IN = /^(accounts?|login|signin|auth|sso|id)\.|\/(login|log-in|signin|sign-in|sign_in|servicelogin|auth\/|oauth)/i
const signInPage = (url: URL): boolean => SIGN_IN.test(url.hostname) || SIGN_IN.test(url.pathname)

async function readThrough(start: URL, dispatcher: ReturnType<typeof connectingVia>, fetchImpl: typeof fetch, resolve: Resolve, allowed: (url: URL) => boolean): Promise<string> {
  let url = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (refused(url.hostname)) throw new LocalOnlyError() // before the lookup, which would ask the network
    if (!allowed(url)) throw new WebError('That site isn’t on this one’s list.', false)
    await assertPublic(url, resolve)
    let res: Response
    try {
      // Redirects are followed by hand, so each new address gets checked too. Node's fetch keeps no cookies.
      res = await fetchImpl(url.href, {
        redirect: 'manual',
        // The check above gives a clear refusal; this one holds if the name answers differently when connecting.
        dispatcher,
        headers: { Accept: 'text/html,text/plain;q=0.9', 'User-Agent': 'Mozilla/5.0 (Macintosh) Otty' },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      } as RequestInit) // the DOM's RequestInit has no `dispatcher`; Node's fetch reads it
    } catch {
      throw new WebError('That page timed out or couldn’t be reached.', false)
    }
    const next = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && next) {
      try {
        url = checkedUrl(new URL(next, url).href)
      } catch {
        throw new WebError('That page sent Otty somewhere it can’t read.', false)
      }
      if (signInPage(url)) throw new WebError('That page needs the user to be signed in, so Otty can’t see it. Highlight or snip the part you mean.', false)
      continue
    }
    if (!res.ok) throw new WebError('That page couldn’t be opened. It may need a sign-in.', false)
    const type = res.headers.get('content-type') ?? ''
    if (!READABLE.test(type)) throw new WebError('That address isn’t a page Otty can read.', false)
    const raw = await bodyText(res, type)
    const { title, text } = /plain/i.test(type) ? { title: '', text: raw.trim() } : htmlToText(raw)
    if (!text) throw new WebError('That page had no text Otty could read.', false)
    return formatPage(title, url.href, text)
  }
  throw new WebError('That page redirected too many times.', false)
}
