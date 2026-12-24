// NFR-3's arithmetic: which processes are Otty's, what they used, and what's over.
import { describe, expect, it } from 'vitest'
import { judge, parsePs, parseTop, total } from '../stats.mjs'

const ps = (main: string, child: string) => `  10     1 ${main}\n  11    10 ${child}\n  99     1 9:00.00\n`

describe('otty-cpu', () => {
  it('counts Otty and what it started, against one core', () => {
    const before = parsePs(ps('0:01.00', '1:00.00'), 10)
    const after = parsePs(ps('0:02.20', '1:01.20'), 10)
    expect(total(before, after, 12_000, parseTop('PID MEM\n10   2048K\n11   1.5M+\n99   1G\n'))).toEqual({ cpu: 20, memoryMb: 4 })
  })

  it('allows 25% on show, 0.5% unseen and 900 MB', () => {
    expect(judge([{ state: 'a', shown: true, cpu: 25, memoryMb: 900 }, { state: 'b', shown: false, cpu: 0.5, memoryMb: 1 }])).toEqual([])
    expect(judge([{ state: 'c', shown: false, cpu: 0.6, memoryMb: 901 }])).toHaveLength(2)
  })
})
