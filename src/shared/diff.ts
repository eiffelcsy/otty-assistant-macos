export interface DiffPart {
  kind: 'same' | 'removed' | 'added'
  text: string
}

/** Past this, comparing would be slow, because the work grows with the square of the length. */
const MAX_CHARS = 4_000

/** Words, spaces and punctuation, with each Han character on its own, since Chinese has no spaces to split on. */
export function tokens(text: string): string[] {
  return text.match(/\p{Script=Han}|\s+|[\p{L}\p{N}'’_-]+|[\s\S]/gu) ?? []
}

/** How `before` became `after`, word by word. Null when the text is too long to compare. */
export function wordDiff(before: string, after: string): DiffPart[] | null {
  if (before.length > MAX_CHARS || after.length > MAX_CHARS) return null
  const a = tokens(before)
  const b = tokens(after)
  const width = b.length + 1
  const common = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] = a[i] === b[j] ? common[(i + 1) * width + j + 1] + 1 : Math.max(common[(i + 1) * width + j], common[i * width + j + 1])
    }
  }

  const parts: DiffPart[] = []
  const push = (kind: DiffPart['kind'], text: string) => {
    const last = parts.at(-1)
    if (last?.kind === kind) last.text += text
    else parts.push({ kind, text })
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push('same', a[i])
      i++
      j++
    } else if (j >= b.length || (i < a.length && common[(i + 1) * width + j] >= common[i * width + j + 1])) {
      push('removed', a[i++])
    } else {
      push('added', b[j++])
    }
  }
  return parts
}

/** A stretch of the text: unchanged, or one change. Changes separated only by spaces are one change. */
export type Hunk = { same: string } | { was: string; now: string }

export const isChange = (h: Hunk): h is { was: string; now: string } => !('same' in h)

export function hunks(parts: DiffPart[]): Hunk[] {
  const out: Hunk[] = []
  parts.forEach((p, i) => {
    const last = out.at(-1)
    const open = last && isChange(last) ? last : null
    // A space between two changes belongs to both, so "has went" is one change, not two.
    if (p.kind === 'same' && !(open && !p.text.trim() && parts[i + 1] && parts[i + 1].kind !== 'same')) return void out.push({ same: p.text })
    const change = open ?? { was: '', now: '' }
    if (!open) out.push(change)
    if (p.kind !== 'added') change.was += p.text
    if (p.kind !== 'removed') change.now += p.text
  })
  return out
}

/** The text with every change taken, except the ones (by their place among the changes) left as they were. */
export function decided(all: Hunk[], kept: ReadonlySet<number>): string {
  let at = 0
  return all.map((h) => (isChange(h) ? (kept.has(at++) ? h.was : h.now) : h.same)).join('')
}

/** An answer without its ```fixed and ```why fences (the last may not be closed), for copying as plain text. */
export function withoutFixedFence(answer: string): string {
  return answer.replace(/^```(?:fixed|why)\n([\s\S]*?)(?:\n?```$|$(?![\s\S]))/gm, '$1')
}
