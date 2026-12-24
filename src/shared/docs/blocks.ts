// A document as its top-level blocks (D-118): what the editor draws one at a time, and what a change from Otty is
// taken or left by. Pure, so main and the window split a document the same way.
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { wordDiff, type DiffPart } from '../diff'

export interface Block {
  /** Stays the same while the block's own words do. */
  key: string
  text: string
}

export interface Change {
  id: string
  kind: 'add' | 'remove' | 'edit' | 'move'
  /** The block of `a` it replaces or removes; for an addition, the block it goes before. */
  at: number
  before?: string
  after?: string
  /** Word marks for an edit. Null when the block is too long to compare. */
  words?: DiffPart[] | null
}

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath)

export function splitBlocks(md: string): string[] {
  const source = md.replace(/\r\n?/g, '\n')
  const tree = parser.parse(source)
  return tree.children.flatMap((node) => {
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) return []
    // From the start of its line, so an indented code block keeps its indent.
    const text = source.slice(source.lastIndexOf('\n', start) + 1, end).replace(/\s+$/, '')
    return text ? [text] : []
  })
}

export const joinBlocks = (blocks: string[]): string => blocks.filter((b) => b.trim()).join('\n\n')

function hash(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

export function toBlocks(md: string): Block[] {
  const seen = new Map<string, number>()
  return splitBlocks(md).map((text) => {
    const base = hash(text)
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return { key: `${base}.${n}`, text }
  })
}

/** Which blocks of `a` and `b` are the same, as index pairs in order (longest common subsequence). */
export function matches(a: string[], b: string[]): [number, number][] {
  const width = b.length + 1
  const common = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i * width + j] = a[i] === b[j] ? common[(i + 1) * width + j + 1] + 1 : Math.max(common[(i + 1) * width + j], common[i * width + j + 1])
  const out: [number, number][] = []
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) out.push([i++, j++])
    else if (common[(i + 1) * width + j] >= common[i * width + j + 1]) i++
    else j++
  }
  return out
}

/** How `a` became `b`, block by block. Between two blocks they share, old and new ones are paired off as edits. */
export function diffBlocks(a: string, b: string): Change[] {
  const before = splitBlocks(a)
  const after = splitBlocks(b)
  const changes: Change[] = []
  let i = 0
  let j = 0
  for (const [x, y] of [...matches(before, after), [before.length, after.length]]) {
    const pairs = Math.min(x - i, y - j)
    for (let k = 0; k < pairs; k++) changes.push({ id: `e${i + k}`, kind: 'edit', at: i + k, before: before[i + k], after: after[j + k], words: wordDiff(before[i + k], after[j + k]) })
    for (let k = i + pairs; k < x; k++) changes.push({ id: `r${k}`, kind: 'remove', at: k, before: before[k] })
    for (let k = j + pairs; k < y; k++) changes.push({ id: `a${x}.${k - j}`, kind: 'add', at: x, after: after[k] })
    i = x + 1
    j = y + 1
  }
  return changes
}

/** `a` with the accepted changes made. */
export function applyChanges(a: string, changes: Change[], accepted: ReadonlySet<string>): string {
  const taken = changes.filter((c) => accepted.has(c.id))
  if (!taken.length) return a
  const blocks = splitBlocks(a)
  const out: string[] = []
  for (let i = 0; i <= blocks.length; i++) {
    for (const c of taken) if (c.kind === 'add' && c.at === i) out.push(c.after!)
    if (i === blocks.length) break
    const own = taken.find((c) => c.kind !== 'add' && c.at === i)
    if (!own) out.push(blocks[i])
    else if (own.kind === 'edit') out.push(own.after!)
  }
  return joinBlocks(out)
}

/**
 * Otty's version of `base`, carried onto what the user has since made of it (`mine`). Null when they both touched the
 * same block, or removed what the other changed: then nothing is guessed.
 */
export function rebase(base: string, mine: string, theirs: string): string | null {
  const ours = diffBlocks(base, mine)
  const out = diffBlocks(base, theirs)
  if (!ours.length) return theirs
  const touched = new Map(ours.filter((c) => c.kind !== 'add').map((c) => [c.at, c]))
  if (out.some((c) => c.kind !== 'add' && touched.has(c.at) && touched.get(c.at)!.after !== c.after)) return null
  const all: Change[] = [...ours.map((c) => ({ ...c, id: `m${c.id}` })), ...out.filter((c) => !(c.kind !== 'add' && touched.has(c.at)) && !ours.some((o) => o.kind === 'add' && o.at === c.at && o.after === c.after))]
  return applyChanges(base, all, new Set(all.map((c) => c.id)))
}

/** A block shown as a picture: a diagram, a drawing or a kept Pebble. Word gets one picture for each, in order. */
export const isDrawn = (block: string): boolean => /^(```|~~~)(mermaid|svg)\b|^!\[[^\]]*\]\(pebble:[^)]+\)$/.test(block)

/** A document's first words without Markdown marks, for its card and stone. */
export const docPreview = (md: string, max = 240): string =>
  md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)/g, ' ')
    .replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?|^\s*#{1,6}\s+|^\s*>\s?|^[|:\- ]+$/gm, '')
    .replace(/[*_~`[\]|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
