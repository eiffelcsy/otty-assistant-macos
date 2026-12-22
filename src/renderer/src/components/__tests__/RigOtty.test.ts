import { describe, expect, it } from 'vitest'
import { gaze, poolToMood } from '../RigOtty'

describe('gaze (D-95)', () => {
  const face = { x: 40, y: 25 }
  it('rests when the pointer is on the face', () => expect(gaze(face, 40, 25)).toEqual({ x: 0, y: 0 }))
  it('turns partway for a pointer close by', () => expect(gaze(face, 100, 25)).toEqual({ x: 0.5, y: 0 }))
  it('keeps only the direction for a pointer far across the screen', () => {
    const g = gaze(face, 40 - 3000, 25 + 3000)
    expect(Math.hypot(g.x, g.y)).toBeCloseTo(1)
    expect(g.x).toBeCloseTo(-Math.SQRT1_2)
    expect(g.y).toBeCloseTo(Math.SQRT1_2)
  })
})

describe('poolToMood (D-95)', () => {
  it('maps active pool poses directly to rig moods', () => {
    expect(poolToMood('waiting', 'idle')).toBe('waiting')
    expect(poolToMood('munching', 'idle')).toBe('munch')
    expect(poolToMood('feeding', 'idle')).toBe('hungry')
    expect(poolToMood('working', 'idle')).toBe('working')
    expect(poolToMood('carried', 'idle')).toBe('caught')
    expect(poolToMood('asleep', 'idle')).toBe('sleepy')
    expect(poolToMood('startled', 'idle')).toBe('oops')
    expect(poolToMood('paused', 'idle')).toBe('sleepy')
  })

  it('uses main bubble state while resting', () => {
    expect(poolToMood('resting', 'idle')).toBe('idle')
    expect(poolToMood('resting', 'thinking')).toBe('thinking')
    expect(poolToMood('working', 'thinking')).toBe('thinking')
    expect(poolToMood('resting', 'happy')).toBe('happy')
    expect(poolToMood('resting', 'oops')).toBe('oops')
  })
})
