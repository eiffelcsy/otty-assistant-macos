// A small XML reader for Office files. It never fetches or expands anything: a DOCTYPE or ENTITY declaration is
// refused outright (billion laughs), and depth and size are capped.

export type XmlToken =
  | { type: 'open'; name: string; attrs: Record<string, string>; selfClosing: boolean }
  | { type: 'close'; name: string }
  | { type: 'text'; text: string }

const MAX_DEPTH = 200
const MAX_CHARS = 100 * 1024 * 1024

const TAG = /<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y
const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decode(s: string): string {
  if (!s.includes('&')) return s
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, e: string) => {
    if (e[0] !== '#') return NAMED[e] ?? whole
    const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}

export function* scan(xml: string): Generator<XmlToken> {
  if (xml.length > MAX_CHARS) throw new Error('XML too big')
  let at = 0
  let depth = 0
  const skip = (end: string) => {
    const i = xml.indexOf(end, at)
    if (i < 0) throw new Error('XML cut short')
    at = i + end.length
  }
  while (at < xml.length) {
    const lt = xml.indexOf('<', at)
    if (lt < 0) break
    if (lt > at) yield { type: 'text', text: decode(xml.slice(at, lt)) }
    at = lt
    if (xml.startsWith('<!--', at)) skip('-->')
    else if (xml.startsWith('<![CDATA[', at)) {
      skip(']]>')
      yield { type: 'text', text: xml.slice(lt + 9, at - 3) }
    } else if (xml.startsWith('<!', at)) throw new Error('XML declarations aren’t allowed')
    else if (xml.startsWith('<?', at)) skip('?>')
    else if (xml.startsWith('</', at)) {
      skip('>')
      depth--
      yield { type: 'close', name: xml.slice(lt + 2, at - 1).trim() }
    } else {
      TAG.lastIndex = at
      const m = TAG.exec(xml)
      if (!m) throw new Error('bad XML')
      at = TAG.lastIndex
      const attrs: Record<string, string> = {}
      for (const a of m[2].matchAll(ATTR)) attrs[a[1]] = decode(a[2] ?? a[3])
      const selfClosing = m[3] === '/'
      if (!selfClosing && ++depth > MAX_DEPTH) throw new Error('XML too deep')
      yield { type: 'open', name: m[1], attrs, selfClosing }
    }
  }
  if (depth > 0) throw new Error('XML cut short')
}

/** `x:row` → `row`: writers pick their own prefixes, so elements are matched by their local name. */
export const local = (name: string): string => name.slice(name.indexOf(':') + 1)

export interface XmlNode {
  tag: string
  attrs: Record<string, string>
  kids: (XmlNode | string)[]
}

export function tree(xml: string): XmlNode {
  const root: XmlNode = { tag: '', attrs: {}, kids: [] }
  const stack = [root]
  for (const t of scan(xml)) {
    const top = stack[stack.length - 1]
    if (t.type === 'text') top.kids.push(t.text)
    else if (t.type === 'close') {
      if (stack.length > 1) stack.pop()
    } else {
      const node = { tag: local(t.name), attrs: t.attrs, kids: [] }
      top.kids.push(node)
      if (!t.selfClosing) stack.push(node)
    }
  }
  return root
}

export const elements = (n: XmlNode | undefined): XmlNode[] => (n ? n.kids.filter((k): k is XmlNode => typeof k !== 'string') : [])
export const children = (n: XmlNode | undefined, tag: string): XmlNode[] => elements(n).filter((k) => k.tag === tag)
export const child = (n: XmlNode | undefined, ...path: string[]): XmlNode | undefined => path.reduce<XmlNode | undefined>((at, tag) => children(at, tag)[0], n)

/** Every element with this tag, at any depth, in document order. */
export function all(n: XmlNode | undefined, tag: string): XmlNode[] {
  return elements(n).flatMap((k) => (k.tag === tag ? [k, ...all(k, tag)] : all(k, tag)))
}

export const textOf = (n: XmlNode | undefined): string => (n ? n.kids.map((k) => (typeof k === 'string' ? k : textOf(k))).join('') : '')

/** The relationship id (`r:id`), which sits beside a plain `id` on some elements. */
export const relId = (attrs: Record<string, string>): string | undefined => Object.entries(attrs).find(([k]) => k.endsWith(':id'))?.[1]
