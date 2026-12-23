import { describe, expect, it } from 'vitest'
import { decided, hunks, isChange, withoutFixedFence, wordDiff } from '../diff'
import { blanked, schedule, whenWords } from '../practice'
import { parseReasons, reasonsFor } from '../reasons'

const changes = (a: string, b: string) => hunks(wordDiff(a, b)!)

describe('a rewrite, change by change', () => {
  const all = changes('I has went to the shop and buyed apples.', 'I went to the shop and bought apples.')

  it('keeps your words where you ask, and takes the rest', () => {
    expect(decided(all, new Set())).toBe('I went to the shop and bought apples.')
    expect(decided(all, new Set([1]))).toBe('I went to the shop and buyed apples.')
    expect(decided(all, new Set([0, 1]))).toBe('I has went to the shop and buyed apples.')
  })

  it('treats words changed side by side as one change', () => {
    expect(changes('it is very good', 'it looks great').filter(isChange)).toEqual([{ was: 'is very good', now: 'looks great' }])
  })

  it('pairs each reason with its change, and drops one that fits none', () => {
    const reasons = parseReasons('```why\n“buyed” → “bought”: past of buy\n"has went" → "went": simple past\n“shop” → “store”: invented\n```')
    expect(reasons).toHaveLength(3)
    expect(reasonsFor(all, reasons)).toEqual(['simple past', 'past of buy'])
  })

  it('reads a last block with no closing fence, and words that were taken out', () => {
    const answer = '```fixed\nI went.\n```\n\n```why\n“has went” → “went”: simple past\n“ to the shop” → (removed): not needed'
    expect(parseReasons(answer)).toEqual([
      { was: 'has went', now: 'went', why: 'simple past' },
      { was: 'to the shop', now: '', why: 'not needed' }
    ])
    expect(withoutFixedFence(answer)).not.toContain('```')
  })

  it('works in Chinese, a character at a time', () => {
    const zh = changes('我在說一次。', '我再說一次。')
    expect(zh.filter(isChange)).toEqual([{ was: '在', now: '再' }])
    expect(reasonsFor(zh, parseReasons('```why\n「在」→「再」：同音字\n```'))).toEqual(['同音字'])
  })

  it('copies an answer without either fence', () => {
    expect(withoutFixedFence('```fixed\nHello.\n```\n\n```why\n“a” → “b”: c\n```')).toBe('Hello.\n\n“a” → “b”: c')
  })
})

describe('practising', () => {
  const now = 1_000_000
  const DAY = 86_400_000

  it('brings a missed word back in ten minutes, a little harder', () => {
    expect(schedule({ days: 6, ease: 1.4 }, 'again', now)).toEqual({ days: 0, ease: 1.3, dueAt: now + 600_000 })
  })

  it('never brings a known word back the same day, and stops at 180 days', () => {
    expect(schedule({ days: 0, ease: 2.5 }, 'good', now).dueAt).toBe(now + DAY)
    expect(schedule({ days: 4, ease: 2.5 }, 'good', now).days).toBe(10)
    expect(schedule({ days: 4, ease: 2.5 }, 'easy', now)).toMatchObject({ days: 13, ease: 2.6 })
    expect(schedule({ days: 170, ease: 2.5 }, 'easy', now).days).toBe(180)
  })

  it('words the next time, and hides the term in its example', () => {
    expect([0, 1, 3, 7].map(whenWords)).toEqual(['10 min', 'a day', '3 days', 'a week'])
    expect(blanked('A Cache (web) helps.', 'cache (web)')).toBe('A ＿＿＿ helps.')
  })
})
