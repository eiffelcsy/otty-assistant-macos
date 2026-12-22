import { describe, expect, it } from 'vitest'
import { DEFAULT_PET_STATE, POOL_SIZE, ROAM_SIZE, petArtboardFor, petWindowSizeFor } from '../ottyPet'

describe('ottyPet helpers', () => {
  it('maps each posture to its Rive artboard', () => {
    expect(petArtboardFor('in-pool')).toBe('Float')
    expect(petArtboardFor('swimming')).toBe('Swim')
    expect(petArtboardFor('perched')).toBe('Sit')
    expect(petArtboardFor('peeking')).toBe('Sit')
  })

  it('maps posture to pool vs roaming BrowserWindow dimensions', () => {
    expect(petWindowSizeFor('in-pool')).toEqual(POOL_SIZE)
    expect(petWindowSizeFor('swimming')).toEqual(ROAM_SIZE)
    expect(petWindowSizeFor('perched')).toEqual(ROAM_SIZE)
    expect(petWindowSizeFor('peeking')).toEqual(ROAM_SIZE)
  })

  it('exposes the resting in-pool default snapshot', () => {
    expect(DEFAULT_PET_STATE).toEqual({
      posture: 'in-pool',
      facing: 'right',
      swimSpeed: 0,
      turn: 0,
      roaming: false
    })
  })
})
