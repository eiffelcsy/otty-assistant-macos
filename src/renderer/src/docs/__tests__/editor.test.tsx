// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Editor } from '../Editor'

afterEach(cleanup)

const changed = vi.fn()
function Page({ start }: { start: string }) {
  const [body, setBody] = useState(start)
  return <Editor body={body} onChange={(b) => (changed(b), setBody(b))} />
}
const box = (): HTMLTextAreaElement => screen.getByRole('textbox') as HTMLTextAreaElement
const open = (words: string): void => {
  fireEvent.click(screen.getByText(words))
}

describe('the block editor', () => {
  it('splits on Enter, joins on Backspace, and undoes', () => {
    render(<Page start={'Hello world'} />)
    open('Hello world')
    box().setSelectionRange(5, 5)
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(changed).toHaveBeenLastCalledWith('Hello \n\nworld')
    fireEvent.keyDown(box(), { key: 'Backspace' })
    expect(changed).toHaveBeenLastCalledWith('Hello world')
    fireEvent.keyDown(box(), { key: 'z', metaKey: true })
    expect(changed).toHaveBeenLastCalledWith('Hello \n\nworld')
  })

  it('leaves every key to a Chinese input method while it composes', () => {
    render(<Page start={'你好'} />)
    open('你好')
    changed.mockClear()
    for (const key of ['Enter', 'Backspace', 'ArrowDown', 'Escape']) fireEvent.keyDown(box(), { key, isComposing: true })
    expect(changed).not.toHaveBeenCalled()
    expect(box().value).toBe('你好')
  })

  it('ticks a box without opening the block', () => {
    render(<Page start={'- [ ] Book the hall'} />)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(changed).toHaveBeenLastCalledWith('- [x] Book the hall')
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
