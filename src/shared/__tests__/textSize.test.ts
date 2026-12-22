import { expect, it } from 'vitest'
import { nextTextSize } from '../textSize'

it('steps through the sizes and stops at the ends', () => {
  expect(nextTextSize(1, 1)).toBe(1.15)
  expect(nextTextSize(1.3, 1)).toBe(1.3)
  expect(nextTextSize(1.15, -1)).toBe(1)
  expect(nextTextSize(1, -1)).toBe(1)
})
