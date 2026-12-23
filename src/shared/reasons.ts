import { isChange, tokens, type Hunk } from './diff'

// The model's reasons for a rewrite, in a ```why block: `“old words” → “new words”: reason`. The marks themselves come
// from comparing the texts (diff.ts); a reason is only shown beside a change it is really about.

export interface Reason {
  was: string
  now: string
  why: string
}

// Words taken out have no new ones: the model writes “…” → (removed).
const LINE = /^[\s•*-]*[“"「]([^”"」]*)[”"」]\s*(?:→|->)\s*(?:[“"「]([^”"」]*)[”"」]|[(（][^)）]*[)）])\s*[:：]\s*(.+)$/

export function parseReasons(answer: string): Reason[] {
  // A block that ends the answer may be missing its closing fence.
  const block = answer.match(/^```why\n([\s\S]*?)(?:\n?```$|$(?![\s\S]))/m)?.[1] ?? ''
  return block.split('\n').flatMap((line) => {
    const m = line.trim().match(LINE)
    return m ? [{ was: m[1].trim(), now: (m[2] ?? '').trim(), why: m[3].trim() }] : []
  })
}

/** Whether one side of a change and one side of a reason are about the same words, compared word by word. */
function about(change: string, said: string): boolean {
  if (!change) return true
  const a = tokens(change).filter((t) => t.trim())
  const b = tokens(said).filter((t) => t.trim())
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  return short.length > 0 && long.some((_, i) => short.every((t, j) => long[i + j] === t))
}

/** The reason for each change, in the changes' order; undefined where the model gave none that fits. */
export function reasonsFor(all: Hunk[], reasons: Reason[]): (string | undefined)[] {
  return all.filter(isChange).map((h) => {
    const [was, now] = [h.was.trim(), h.now.trim()]
    return reasons.find((r) => (was || now) && about(was, r.was) && about(now, r.now))?.why
  })
}
