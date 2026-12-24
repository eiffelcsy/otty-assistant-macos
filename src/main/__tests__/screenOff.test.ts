// NFR-3: nothing animates while the screen is locked or the Mac asleep, whichever ends first.
import { EventEmitter } from 'events'
import { describe, expect, it } from 'vitest'
import { watchScreen } from '../screenOff'

describe('watchScreen', () => {
  it('stays off until both the lock and the sleep are over', () => {
    const power = new EventEmitter()
    let off = false
    watchScreen(power, (now) => (off = now))
    power.emit('lock-screen')
    power.emit('suspend')
    power.emit('resume')
    expect(off).toBe(true)
    power.emit('unlock-screen')
    expect(off).toBe(false)
  })
})
