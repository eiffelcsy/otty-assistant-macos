// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Broken } from '../Broken'

it('draws nothing and tells main, cut to what the channel takes', () => {
  const windowBroke = vi.fn()
  Object.assign(window, { otty: { windowBroke } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const Bad = (): never => {
    throw new Error('x'.repeat(900))
  }
  const { container } = render(
    <Broken>
      <Bad />
    </Broken>
  )
  expect(container.innerHTML).toBe('')
  expect(windowBroke).toHaveBeenCalledExactlyOnceWith('x'.repeat(500), expect.any(String))
  expect(windowBroke.mock.calls[0][1].length).toBeLessThanOrEqual(4000)
})
