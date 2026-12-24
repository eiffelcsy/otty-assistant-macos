import { describe, expect, it } from 'vitest'
import { blockType, enter, heading, indent, link, parseTable, toggleCheck, wrap, writeTable } from '../edit'

describe('the editor’s keys', () => {
  it('cuts a paragraph, carries a list on, and leaves it on an empty item', () => {
    expect(enter('one two', 4, 4)).toEqual({ split: ['one ', 'two'] })
    expect(enter('- [x] a', 7, 7)).toEqual({ edit: { text: '- [x] a\n- [ ] ', from: 14, to: 14 } })
    expect(enter('2. a', 4, 4)).toMatchObject({ edit: { text: '2. a\n3. ' } })
    expect(enter('- a\n- ', 6, 6)).toEqual({ split: ['- a', ''] })
    expect(enter('```\nx', 5, 5)).toMatchObject({ edit: { text: '```\nx\n' } })
  })

  it('indents list lines only', () => {
    expect(indent('- a\n- b', 6, 6, false)).toMatchObject({ text: '- a\n  - b', from: 8 })
    expect(indent('- a\n  - b', 8, 8, true)).toMatchObject({ text: '- a\n- b' })
    expect(indent('words', 0, 0, false)).toBeNull()
  })

  it('styles a selection and takes the style off', () => {
    expect(wrap('a word', 2, 6, '**')).toEqual({ text: 'a **word**', from: 4, to: 8 })
    expect(wrap('a **word**', 4, 8, '**')).toEqual({ text: 'a word', from: 2, to: 6 })
    expect(link('see this', 4, 8).text).toBe('see [this](https://)')
    expect(heading('## a', 1)).toBe('# a')
    expect(heading('# a', 1)).toBe('a')
    expect(toggleCheck('- [ ] a\n- [ ] b', 1)).toBe('- [ ] a\n- [x] b')
  })

  it('reads and writes a table', () => {
    const t = '| a | b \\| c |\n|:--|--:|\n| 1 |'
    expect(blockType(t)).toBe('table')
    expect(parseTable(t).rows).toEqual([['a', 'b \\| c'], ['1', '']])
    expect(writeTable(parseTable(t))).toBe('| a | b \\| c |\n|:--|--:|\n| 1 |  |')
  })
})
