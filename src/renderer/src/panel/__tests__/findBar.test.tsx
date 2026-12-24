// @vitest-environment jsdom
// D-7: find in this chat: counts, steps round, opens a folded highlight, and brings the match into view.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FindBar } from '../FindBar'

const onClose = vi.fn()
let chat: HTMLDivElement
let scrollBy: () => void
let top: number
beforeEach(() => {
  vi.useFakeTimers()
  top = 100
  chat = document.body.appendChild(document.createElement('div'))
  chat.innerHTML = '<div data-msg-id="a">otter and otter</div><div data-msg-id="b"><span class="context-text__body--fold">one more OTTER</span></div>'
  chat.scrollBy = scrollBy = vi.fn<() => void>()
  chat.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500 }) as DOMRect
  // jsdom has no layout: every match sits at `top`.
  Range.prototype.getBoundingClientRect = () => ({ top, bottom: top + 20 }) as DOMRect
})
afterEach(() => {
  cleanup()
  chat.remove()
  vi.useRealTimers()
})

const show = () => render(<FindBar chat={{ current: chat }} messages={[]} focus={1} onClose={onClose} />)
const search = async (q: string) => {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: q } })
  await act(() => vi.advanceTimersByTimeAsync(100))
}
const box = () => screen.getByRole('searchbox')
const count = () => document.querySelector('.find-bar__count')?.textContent

describe('find in this chat', () => {
  it('counts the matches and steps round them both ways', async () => {
    show()
    expect(document.activeElement).toBe(box())
    expect(count()).toBeUndefined()
    await search('otter')
    expect(count()).toBe('1 of 3')
    await act(async () => void fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true }))
    expect(count()).toBe('3 of 3')
    // The third is inside a folded highlight, which opens.
    expect(chat.querySelector('.context-text__body--open')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next (↵)' }))
    expect(count()).toBe('1 of 3')
    fireEvent.click(screen.getByRole('button', { name: 'Previous (⇧↵)' }))
    expect(count()).toBe('3 of 3')
    fireEvent.click(screen.getByRole('button', { name: 'Close (Esc)' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('says there are none, and stepping does nothing', async () => {
    show()
    await search('zebra')
    expect(count()).toBe('No matches')
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next (↵)' }).disabled).toBe(true)
  })

  it('scrolls to a match out of view, and brings one back that a glide carried off', async () => {
    top = 900
    show()
    await search('otter')
    expect(scrollBy).toHaveBeenCalledTimes(1)
    top = 100
    await act(async () => void fireEvent.keyDown(box(), { key: 'Enter' }))
    expect(scrollBy).toHaveBeenCalledTimes(1)
    top = 900
    chat.dispatchEvent(new Event('scrollend'))
    expect(scrollBy).toHaveBeenCalledTimes(2)
    await act(() => vi.advanceTimersByTimeAsync(1100))
  })
})
