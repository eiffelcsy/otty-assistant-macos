import { describe, expect, it } from 'vitest'
import { withPngText } from '../png'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

describe('withPngText', () => {
  it('adds the words after the header, once', () => {
    const out = withPngText(PNG, { Software: 'Otty', Source: 'OpenAI · gpt-image' })
    expect(out.indexOf('tEXtSoftware\0Otty')).toBe(37)
    expect(out.toString('latin1')).toContain('tEXtSource\0OpenAI · gpt-image')
    expect(out.subarray(out.length - PNG.length + 33)).toEqual(PNG.subarray(33))
    expect(withPngText(out, { Software: 'Otty' })).toEqual(out)
  })

  it('leaves anything else alone', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff])
    expect(withPngText(jpeg, { Software: 'Otty' })).toBe(jpeg)
  })
})
