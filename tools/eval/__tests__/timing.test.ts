import { describe, expect, it } from 'vitest'
import { heldBack } from '../../../src/core/attention'
import { goodMoment, type MomentSignals } from '../../../src/shared/moment'
import type { Offer } from '../../../src/core/attention/offers'
import { timing } from '../timing'

const fine: MomentSignals = { idleMs: 0, awayOrLocked: false, micInUse: false, cameraInUse: false, screenShared: null, fullScreenApp: false, focus: null, msSinceTyping: 60_000, quiet: false, paused: false, beside: false, hour: 12 }

describe('timing (D-105)', () => {
  it.each(timing)('$id → $expect', (c) => {
    const held = heldBack({ kind: 'deadline', key: 'essay' }, (c.past ?? []) as Offer[], c.quieted ?? 0, c.attention, +c.now)
    const got = held ? 'nothing' : goodMoment({ ...fine, ...c.signals, hour: c.now.getHours() }).ok ? 'speak' : 'wait'
    expect(got).toBe(c.expect)
  })
})
