// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { parseDeck, serializeDeck } from '../../../../shared/docs/deck'
import { DeckEditor } from '../deck/DeckEditor'

afterEach(cleanup)

const START = serializeDeck(parseDeck(JSON.stringify({ slides: [{ id: 'a', title: 'One' }, { id: 'b', title: 'Two' }] })))
let now = START
function Page() {
  const [body, setBody] = useState(START)
  return <DeckEditor body={body} width={1200} onChange={(b) => ((now = b), setBody(b))} />
}
const titles = () => parseDeck(now).slides.map((s) => s.title)

describe('undo in a deck', () => {
  it('brings back a deleted slide and what was typed, and takes them away again', () => {
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete slide' }))
    expect(titles()).toEqual(['Two'])
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes for you' }), { target: { value: 'Say hi' } })
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true })
    expect(parseDeck(now).slides[0].notes).toBeUndefined()
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true })
    expect(titles()).toEqual(['One', 'Two'])
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true, shiftKey: true })
    expect(titles()).toEqual(['Two'])
  })
})
