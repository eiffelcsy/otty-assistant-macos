import { describe, expect, it } from 'vitest'
import { applyChanges, diffBlocks, rebase, splitBlocks, toBlocks } from '../blocks'

const A = '# Brief\n\nThe intro is long.\n\n- one\n- two\n\n```js\na\n\nb\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n$$\nx\n\n+ 1\n$$'
const B = '# Brief\n\nShort intro.\n\nA new line.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 3 |'

describe('a document as blocks', () => {
  it('splits at the top level only, and keeps every block’s source', () => {
    const blocks = splitBlocks(A)
    expect(blocks).toHaveLength(6)
    expect(blocks[3]).toBe('```js\na\n\nb\n```')
    expect(blocks.join('\n\n')).toBe(A)
    expect(toBlocks('same\n\nsame').map((b) => b.key)).toHaveLength(2)
    expect(new Set(toBlocks('same\n\nsame').map((b) => b.key)).size).toBe(2)
  })

  it('takes all, none or some of the changes', () => {
    const changes = diffBlocks(A, B)
    expect(applyChanges(A, changes, new Set(changes.map((c) => c.id)))).toBe(B)
    expect(applyChanges(A, changes, new Set())).toBe(A)
    for (let mask = 0; mask < 1 << changes.length; mask++) {
      const out = applyChanges(A, changes, new Set(changes.filter((_, i) => mask & (1 << i)).map((c) => c.id)))
      expect(splitBlocks(out).join('\n\n')).toBe(out)
    }
  })

  it('carries Otty’s change onto the user’s, unless they touched the same block', () => {
    const base = 'one\n\ntwo\n\nthree'
    expect(rebase(base, 'one mine\n\ntwo\n\nthree', 'one\n\ntwo\n\nthree otty')).toBe('one mine\n\ntwo\n\nthree otty')
    expect(rebase(base, 'one mine\n\ntwo\n\nthree', 'one otty\n\ntwo\n\nthree')).toBeNull()
    expect(rebase(base, 'two\n\nthree', 'one otty\n\ntwo\n\nthree')).toBeNull()
    expect(rebase(base, base, 'x')).toBe('x')
  })
})
