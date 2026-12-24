import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {} }))
const { readEmbedded } = await import('../meaning')

describe('otty-meaning’s answer', () => {
  it('reads vectors, and takes anything else as not done', () => {
    const v = Buffer.from(new Float32Array([0.5, -0.5]).buffer).toString('base64')
    expect(readEmbedded(JSON.stringify({ id: 1, model: 'm', floor: 0.2, vectors: [v] }))?.made?.vectors).toEqual([new Float32Array([0.5, -0.5])])
    expect(readEmbedded('{"id":2,"model":"","floor":1,"vectors":[]}')).toEqual({ id: 2, made: null })
    expect(readEmbedded('not json')).toBeNull()
  })
})
