// @vitest-environment jsdom
// What an answer's words can do when pressed: explain terms, rewrites, code, tiles and connections.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AskContext, codeLabel, HomeContext, Markdown, ProofreadContext } from '../Markdown'

vi.mock('../../draw/DrawingCard', () => ({ DrawingCard: ({ kind }: { kind: string }) => <div>drawing: {kind}</div> }))
vi.mock('../../draw/DocCard', () => ({ DocCard: ({ code }: { code: string }) => <div>doc: {code}</div> }))

const otty = {
  explain: vi.fn(async (_t: string, _a: string, l: string) => (l === 'en' ? 'A kind of fur.' : '中文：底毛\n\n一種毛。')),
  openExternal: vi.fn(),
  copyText: vi.fn(async (_t: string) => {}),
  learnSlips: vi.fn(async (_id: string, _k: number[]) => {}),
  listPhrases: vi.fn(async () => [] as object[]),
  savePhrase: vi.fn(async (term: string, lang: string) => [{ id: 'p', term, lang }]),
  removePhrase: vi.fn(async () => []),
  getSettings: vi.fn(async () => ({ myTiles: [] })),
  setSetting: vi.fn(async (_k: string, _v: unknown) => ({})),
  connections: vi.fn(async () => ({ connected: [] as { kind: string }[] })),
  connect: vi.fn(),
  cancelConnect: vi.fn()
}
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(window, { otty })
})
afterEach(() => {
  cleanup()
  delete document.documentElement.dataset.view
})

const ask = vi.fn()
const show = async (text: string, proof: Partial<React.ContextType<typeof ProofreadContext>> = {}, home: 'zh-HK' | null = null) => {
  const view = render(
    <AskContext.Provider value={ask}>
      <HomeContext.Provider value={home}>
        <ProofreadContext.Provider value={{ source: '', done: true, ...proof }}>
          <Markdown text={text} />
        </ProofreadContext.Provider>
      </HomeContext.Provider>
    </AskContext.Provider>
  )
  await act(async () => {})
  return view
}
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))

describe('explain terms', () => {
  const text = 'Otters have dense [underfur](#explain).'

  it('opens a card, saves the word, and asks for more', async () => {
    await show(text)
    await press('underfur')
    const card = screen.getByRole('dialog')
    expect(card.textContent).toContain('A kind of fur.')
    expect(otty.explain).toHaveBeenCalledWith('underfur', text, 'en')
    await press('Save to your phrasebook')
    expect(otty.savePhrase).toHaveBeenCalledWith('underfur', 'en')
    await press('Remove from your phrasebook')
    expect(otty.removePhrase).toHaveBeenCalledWith('p')
    await press(/Ask more about this/)
    expect(ask).toHaveBeenCalledWith('Tell me more about “underfur”.')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says so when the explanation never comes, instead of thinking for good', async () => {
    otty.explain.mockRejectedValueOnce(new Error('gone'))
    await show(text)
    await press('underfur')
    expect(screen.getByRole('dialog').textContent).toContain('Otty couldn’t fetch that explanation right now.')
  })

  it('offers the home language, with its own word first, and asks on in it', async () => {
    await show(text, {}, 'zh-HK')
    await press('underfur')
    await act(async () => void fireEvent.click(screen.getByTitle('Explain in 中文')))
    expect(screen.getByText('底毛')).toBeTruthy()
    expect(screen.getByText('一種毛。')).toBeTruthy()
    await press(/Ask more about this/)
    expect(ask).toHaveBeenCalledWith('請再詳細解釋「underfur」。')
  })

  it('closes on a press outside, on Esc (focus back on the word), or the word again', async () => {
    await show(text)
    await press('underfur')
    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).toBeTruthy()
    fireEvent(window, new Event('resize'))
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
    await press('underfur')
    fireEvent.keyDown(window, { key: 'a' })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement!.textContent).toBe('underfur')
    await press('underfur')
    await press('underfur')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a link opens in the browser, never in Otty', async () => {
    await show('[Otters](https://example.org)')
    fireEvent.click(screen.getByRole('link', { name: 'Otters' }))
    expect(otty.openExternal).toHaveBeenCalledWith('https://example.org')
  })
})

describe('the rewrite card’s changes', () => {
  const answer = '```fixed\nShe went home now.\n```\n\n```why\n"go" -> "went": past tense\n```'

  it('keeping your own words copies them and tells Otty which fixes were turned down', async () => {
    await show(answer, { source: 'She go home.', answer: { id: 'a1' } })
    const mark = () => document.querySelector<HTMLButtonElement>('.change__mark')!
    fireEvent.click(mark())
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Keep mine' }))
    expect(mark().textContent).toBe('go')
    await press(/Copy/)
    expect(otty.copyText).toHaveBeenCalledWith('She go home now.')
    expect(otty.learnSlips).toHaveBeenCalledWith('a1', [0])
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    fireEvent.click(mark())
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Use this' }))
    expect(mark().querySelector('ins')!.textContent).toBe('went')
  })

  it('a change’s menu closes on Esc or a press elsewhere', async () => {
    await show(answer, { source: 'She go home.' })
    const mark = document.querySelector<HTMLButtonElement>('.change__mark')!
    fireEvent.click(mark)
    fireEvent.keyDown(mark, { key: 'x' })
    fireEvent.keyDown(mark, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(mark)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('code and drawings', () => {
  it('copies code without its line numbers, and names its language', async () => {
    await show('```python\n1│ print(1)\n2│ print(2)\n```')
    await press('Copy code')
    expect(otty.copyText).toHaveBeenCalledWith('print(1)\nprint(2)')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    expect([codeLabel('language-c++'), codeLabel(undefined)]).toEqual(['c++', null])
  })

  it('hands drawings and documents to their cards, and draws sums', async () => {
    const { container } = await show('```mermaid\ngraph TD\n```\n\n```doc\n# Report\n```\n\n$$x^2$$', { answer: { id: 'a1' } })
    expect(screen.getByText('drawing: mermaid')).toBeTruthy()
    expect(screen.getByText('doc: # Report')).toBeTruthy()
    expect(container.querySelector('.katex')).toBeTruthy()
  })

  it('offers to save a looked-up word', async () => {
    await show('**Meaning:** fur.', { source: ' underfur ', answer: { id: 'a1' } })
    expect(screen.getByRole('button', { name: 'Save to your phrasebook' })).toBeTruthy()
  })
})

describe('a tile draft', () => {
  const draft = '```tile\n{"name":"Recap","prompt":"Sum this up","when":"text"}\n```'

  it('saves only when pressed', async () => {
    await show(draft)
    expect(otty.setSetting).not.toHaveBeenCalled()
    await press('Save tile')
    expect(otty.setSetting).toHaveBeenCalledWith('myTiles', [expect.objectContaining({ name: 'Recap', prompt: 'Sum this up' })])
    expect(screen.getByText(/Saved “Recap” to My tiles/)).toBeTruthy()
  })

  it('says where to add it when main refuses', async () => {
    otty.setSetting.mockRejectedValueOnce(new Error('full'))
    await show(draft)
    await press('Save tile')
    expect(screen.getByText('Couldn’t save that tile. Add it in Settings › My tiles.')).toBeTruthy()
  })

  it('a damaged or unfinished one shows nothing', async () => {
    const { container } = await show('```tile\nnot json\n```')
    expect(container.querySelector('.tile-card')).toBeNull()
  })
})

describe('a connection draft', () => {
  const block = (json: string) => '```connection\n' + json + '\n```'

  it('asks for the key in a form, under the service’s name', async () => {
    await show(block('{"service":"canvas"}'))
    expect(screen.getByText('Connect Canvas')).toBeTruthy()
    expect(screen.getByLabelText('Token')).toBeTruthy()
  })

  it('says when it’s already connected', async () => {
    otty.connections.mockResolvedValueOnce({ connected: [{ kind: 'canvas' }] })
    await show(block('{"service":"canvas"}'))
    expect(screen.getByText(/Canvas is already connected\./)).toBeTruthy()
    expect(screen.queryByLabelText('Token')).toBeNull()
  })

  it('sends the quick view on to the chat rather than taking a key there', async () => {
    document.documentElement.dataset.view = 'quick'
    await show(block('{"service":"mcp","name":"Linear","url":"https://mcp.linear.app/mcp"}'))
    expect(screen.getByText('Add “Linear”')).toBeTruthy()
    expect(screen.getByText('mcp.linear.app')).toBeTruthy()
    expect(screen.getByText('Continue in chat to set this up.')).toBeTruthy()
  })

  it('shows nothing until the answer finishes, and a bad draft is just code', async () => {
    const view = await show(block('{"service":"canvas"}'), { done: false })
    expect(view.container.querySelector('.connect-card')).toBeNull()
    cleanup()
    await show(block('{"service":"fax"}'))
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy()
  })
})
