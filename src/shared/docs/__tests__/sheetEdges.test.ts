import { describe, expect, it } from 'vitest'
import { CellError, toSerial } from '../formula'
import {
  addSheet, applySheetChanges, calculate, cellFromInput, csvRows, diffSheets, display, editText, emptyContent, fill, flagUnknown, MAX_CELLS, parseSheet,
  pasteCells, proposedContent, rebaseSheets, removeSheet, renameSheet, restructure, setCells, sheetFromCsv, sheetName, sheetPreview, shownRows, sortByColumn,
  writeSheet, type Cell, type SheetContent
} from '../sheet'

const csv = (text: string) => sheetFromCsv(text) as SheetContent
const rows = (c: SheetContent, i = 0) => shownRows(c, i).map((r) => r.join('|'))
const one = (cells: Record<string, Cell>, extra: object = {}) => parseSheet(JSON.stringify({ sheets: [{ name: 'Sheet1', cells, ...extra }] }))

describe('sheet names', () => {
  it('cleans and numbers them', () => {
    expect(sheetName("'a/b'", [])).toBe('a b')
    expect(sheetName(5, ['sheet1', 'Sheet2'])).toBe('Sheet3')
    expect(sheetName('預算', ['預算', '預算 (2)'])).toBe('預算 (3)')
    expect(sheetName('x'.repeat(40), ['x'.repeat(31)])).toBe(`${'x'.repeat(27)} (2)`)
  })
})

describe('what a typed cell becomes', () => {
  it('keeps the old format and bold', () => {
    expect(cellFromInput('', { fmt: 'money', v: 1 })).toEqual({ fmt: 'money' })
    expect(cellFromInput('', { b: true })).toEqual({ b: true })
    expect(cellFromInput('')).toBeNull()
    expect(cellFromInput('007', { fmt: 'text', b: true })).toEqual({ fmt: 'text', b: true, v: '007' })
    expect(cellFromInput('TRUE')).toEqual({ v: true })
    expect(cellFromInput('false')).toEqual({ v: false })
    expect(cellFromInput('$5')).toEqual({ v: 5, fmt: 'money' })
    expect(cellFromInput('2026-03-05')).toEqual({ v: toSerial(2026, 3, 5), fmt: 'date' })
    expect(cellFromInput('45%', { fmt: 'num2' })).toEqual({ v: 0.45, fmt: 'num2' })
    expect(cellFromInput('=')).toEqual({ v: '=' })
    expect(cellFromInput('+0123')).toEqual({ v: '+0123' })
  })

  it('takes a sheet too big as too big', () => {
    expect(sheetFromCsv(`${','.repeat(60)}`)).toBe('big')
    const wide = Array.from({ length: 500 }, () => Array(45).fill('1').join(',')).join('\n')
    expect(sheetFromCsv(wide)).toBe('big')
    expect(proposedContent(wide)).toBeNull()
    expect(csvRows('\n')).toEqual([])
    expect(csvRows('a\tb\r\n1\t2\r\n')).toEqual([['a', 'b'], ['1', '2']])
  })

  it('takes the model’s CSV or JSON, but never its “not yours” marks', () => {
    expect(rows(proposedContent('```csv\na,1\n```')!)).toEqual(['a|1'])
    const made = proposedContent(JSON.stringify({ sheets: [{ cells: { A1: { v: '2026-03-05' }, B1: { v: 3, x: true }, C1: { v: '=', fmt: 'text' } } }] }))!.sheets[0].cells
    expect(made.A1).toEqual({ v: toSerial(2026, 3, 5), fmt: 'date' })
    expect(made.B1).toEqual({ v: 3 })
    expect(made.C1).toEqual({ v: '=', fmt: 'text' })
    expect(proposedContent('{"sheets":[]}')).toBeNull()
    expect(proposedContent('{broken')).toBeNull()
  })

  it('drops nonsense cells from saved data', () => {
    const s = one({ A1: { v: true, b: true, x: true }, B1: { v: Infinity }, C1: { v: '' }, D1: { f: '  ' }, E1: { f: 'A1', fmt: 'general' } }, { widths: { A: 1, BAD: 50, B: 'x' }, frozen: 1 })
    expect(s.sheets[0]).toEqual({ name: 'Sheet1', cells: { A1: { v: true, b: true, x: true }, E1: { f: '=A1' } }, widths: { A: 32 }, frozen: 1 })
  })
})

describe('working it out and showing it', () => {
  it('follows chains far longer than the stack, and names circles', { timeout: 30_000 }, () => {
    const cells: Record<string, Cell> = { A1: { v: 1 } }
    for (let r = 2; r <= 1000; r++) cells[`A${r}`] = { f: `=A${r - 1}+1` }
    expect(calculate(one(cells)).value(0, 999, 0)).toBe(1000)
    const loop = calculate(one({ A1: { f: '=B1' }, B1: { f: '=A1' } }))
    expect((loop.value(0, 0, 0) as CellError).code).toBe('#CIRC!')
    const long: Record<string, Cell> = { A1: { f: '=A1000' } }
    for (let r = 2; r <= 1000; r++) long[`A${r}`] = { f: `=A${r - 1}` }
    expect((calculate(one(long)).value(0, 0, 0) as CellError).code).toBe('#CIRC!')
  })

  it('keeps the last value of a formula Otty can’t work out', () => {
    expect(rows(one({ A1: { f: '=IMPORTXML(1)', v: 9 }, B1: { f: '=IMPORTXML(1)' } }))).toEqual(['9|#NAME?'])
  })

  it('shows each format', () => {
    expect(display(null)).toBe('')
    expect(display(new CellError('#N/A'))).toBe('#N/A')
    expect(display(false)).toBe('FALSE')
    expect(display(true)).toBe('TRUE')
    expect(display(1234.6, 'int')).toBe('1,235')
    expect(display(1234.5, 'num2')).toBe('1,234.50')
    expect(display(5, 'money')).toBe('$5.00')
    expect(display(0.1234, 'percent')).toBe('12.34%')
    expect(display(toSerial(2026, 3, 5), 'date')).toBe('2026-03-05')
    expect(display(-4, 'date')).toBe('-4')
    expect(display(0.1 + 0.2)).toBe('0.3')
  })

  it('starts editing with what would read back the same', () => {
    expect(editText(undefined)).toBe('')
    expect(editText({ f: '=A1' })).toBe('=A1')
    expect(editText({ v: 0.45, fmt: 'percent' })).toBe('45%')
    expect(editText({ v: toSerial(2026, 3, 5), fmt: 'date' })).toBe('2026-03-05')
    expect(editText({ v: 7 })).toBe('7')
    expect(editText({ v: true })).toBe('TRUE')
    expect(editText({ v: false })).toBe('FALSE')
    expect(editText({ fmt: 'money' })).toBe('')
    for (const word of ['=1', "'x", '12']) expect(editText({ v: word })).toBe(`'${word}`)
    expect(editText({ v: '12', fmt: 'text' })).toBe('12')
  })

  it('previews the first rows and columns', () => {
    expect(sheetPreview(writeSheet(csv('a,b,c,d\n1,2,3,4')))).toBe('a · b · c\n1 · 2 · 3')
  })
})

describe('editing', () => {
  it('sets and clears cells, ignores bad names, and refuses past the limit', () => {
    const c = setCells(csv('a,b'), 0, { A1: null, B1: { v: 'z' }, ZZ1: { v: 1 } })
    expect(c.sheets[0].cells).toEqual({ B1: { v: 'z' } })
    const full = emptyContent()
    for (let i = 0; i < MAX_CELLS; i++) full.sheets[0].cells[`${String.fromCharCode(65 + (i % 26))}${Math.floor(i / 26) + 1}`] = { v: 1 }
    expect(setCells(full, 0, { AZ1: { v: 1 } })).toBe(full)
  })

  it('moves widths and other sheets’ formulas with columns', () => {
    const c = parseSheet(JSON.stringify({ sheets: [{ name: 'S', cells: { A1: { v: 1 }, C1: { v: 3 } }, widths: { A: 50, B: 60, C: 70 } }, { name: 'T', cells: { A1: { f: '=S!C1' } }, widths: {} }] }))
    const wider = restructure(c, 0, 'col', 1, 1)
    expect(wider.sheets[0].widths).toEqual({ A: 50, C: 60, D: 70 })
    expect(wider.sheets[1].cells.A1.f).toBe('=S!D1')
    const narrower = restructure(c, 0, 'col', 1, -1)
    expect(narrower.sheets[0].widths).toEqual({ A: 50, B: 70 })
    expect(Object.keys(narrower.sheets[0].cells)).toEqual(['A1', 'B1'])
    expect(restructure(one({ A1000: { v: 1 } }), 0, 'row', 0, 1).sheets[0].cells).toEqual({})
  })

  it('pastes, moving formulas only when they were copied', () => {
    const c = one({ A1: { v: 1 } })
    const block: (Cell | null)[][] = [[{ f: '=A1', x: true }, null]]
    expect(pasteCells(c, 0, { row: 1, col: 1 }, block, { row: 0, col: 1 }).sheets[0].cells.B2).toEqual({ f: '=A2' })
    expect(pasteCells(c, 0, { row: 1, col: 1 }, block).sheets[0].cells.B2).toEqual({ f: '=A1', x: true })
    expect(pasteCells(c, 0, { row: 999, col: 51 }, [[{ v: 1 }, { v: 2 }], [{ v: 3 }]]).sheets[0].cells).toEqual({ A1: { v: 1 }, AZ1000: { v: 1 } })
  })

  it('fills across, a date by the day, and repeats words and blanks', () => {
    const d = fill(one({ A1: { v: toSerial(2026, 3, 5), fmt: 'date' } }), 0, { top: 0, left: 0, bottom: 0, right: 0 }, { top: 0, left: 0, bottom: 2, right: 0 })
    expect(rows(d)).toEqual(['2026-03-05', '2026-03-06', '2026-03-07'])
    const across = fill(one({ A1: { v: 'a' }, C1: { v: 'gone' } }), 0, { top: 0, left: 0, bottom: 0, right: 1 }, { top: 0, left: 0, bottom: 0, right: 3 })
    expect(rows(across)).toEqual(['a||a'])
    expect(rows(fill(csv('1\n2\n4'), 0, { top: 0, left: 0, bottom: 2, right: 0 }, { top: 0, left: 0, bottom: 4, right: 0 }))).toEqual(['1', '2', '4', '1', '2'])
  })

  it('sorts both ways, empty cells last, numbers before words before true and false', () => {
    const mixed = one({ A1: { v: 2 }, A2: { v: true }, A3: { v: 'b' }, A4: { v: 'a' }, B5: { v: 'keeps the row' }, A6: { f: '=1/0' } })
    const col = (c: SheetContent) => [1, 2, 3, 4, 5, 6].map((r) => display(calculate(c).value(0, r - 1, 0)))
    expect(col(sortByColumn(mixed, 0, 0, 0, 1))).toEqual(['2', 'a', 'b', '#DIV/0!', 'TRUE', ''])
    expect(col(sortByColumn(mixed, 0, 0, 0, -1))).toEqual(['TRUE', '#DIV/0!', 'b', 'a', '2', ''])
    expect(sortByColumn(mixed, 0, 40, 0, 1)).toBe(mixed)
    // A table of words only has no header to leave behind.
    expect(rows(sortByColumn(csv('b\na'), 0, 0, 0, 1))).toEqual(['a', 'b'])
  })

  it('adds, renames and removes sheets, keeping one', () => {
    let c = addSheet(one({ A1: { v: 1 } }))
    c = setCells(c, 1, { A1: { f: '=Sheet1!A1' }, B1: { v: 2 } })
    const named = renameSheet(c, 0, 'My data')
    expect(named.sheets[1].cells.A1.f).toBe("='My data'!A1")
    expect(renameSheet(c, 0, 'Sheet2').sheets[0].name).toBe('Sheet2 (2)')
    expect(removeSheet(c, 0).sheets.map((s) => s.name)).toEqual(['Sheet2'])
    expect(removeSheet(one({}), 0).sheets).toHaveLength(1)
    let many = c
    for (let i = 0; i < 20; i++) many = addSheet(many)
    expect(many.sheets).toHaveLength(10)
  })
})

describe('Otty’s changes to a sheet', () => {
  const book = (sheets: object[]) => writeSheet(parseSheet(JSON.stringify({ sheets })))
  const before = book([{ name: 'S', cells: { A1: { v: 1 }, B1: { v: 2 } }, widths: {}, frozen: 1 }, { name: 'Old', cells: {} }])
  const after = book([{ name: 'S', cells: { A1: { v: 1 } }, widths: { A: 80 } }, { name: 'New', cells: { A1: { v: 5 } } }])

  it('offers a removed sheet, a new one, a cleared cell and new widths, each on its own', () => {
    const changes = diffSheets(before, after)
    expect(changes.map((c) => c.id).sort()).toEqual(['c|S|B1', 'm|S', 's+|New', 's-|Old'])
    expect(applySheetChanges(before, changes, new Set(changes.map((c) => c.id)))).toBe(after)
    expect(applySheetChanges(before, changes, new Set())).toBe(before)
    const framed = diffSheets(after, before).find((c) => c.id === 'm|S')!
    expect(parseSheet(applySheetChanges(after, [framed], new Set([framed.id]))).sheets[0].frozen).toBe(1)
  })

  it('never leaves a document with no sheet', () => {
    const gone = diffSheets(book([{ name: 'S', cells: {} }]), book([{ name: 'T', cells: {} }])).filter((c) => c.kind === 'remove')
    expect(parseSheet(applySheetChanges(book([{ name: 'S', cells: {} }]), gone, new Set(gone.map((c) => c.id)))).sheets).toHaveLength(1)
  })

  it('carries Otty’s version onto the user’s, unless both changed one thing', () => {
    const mine = book([{ name: 'S', cells: { A1: { v: 100 }, B1: { v: 2 } }, frozen: 1 }, { name: 'Old', cells: {} }])
    expect(parseSheet(rebaseSheets(before, mine, after)!).sheets[0].cells).toEqual({ A1: { v: 100 } })
    const clash = book([{ name: 'S', cells: { A1: { v: 1 }, B1: { v: 9 } }, frozen: 1 }, { name: 'Old', cells: {} }])
    expect(rebaseSheets(before, clash, after)).toBeNull()
  })

  it('marks only numbers that didn’t come from the user', () => {
    const next = parseSheet(book([{ name: 'S', cells: { A1: { v: 42 }, B1: { v: -42 }, C1: { v: 0.5, fmt: 'percent' }, D1: { f: '=A1*99' }, E1: { f: '=A1*12' }, F1: { v: 7.5 } } }, { name: 'T', cells: { A1: { v: 1234 } } }]))
    expect(flagUnknown(next, null, new Set([42, 50]))).toEqual(['S!D1', 'S!F1', 'T!A1'])
    // Unchanged cells keep the mark they had.
    const again = parseSheet(writeSheet(next))
    expect(flagUnknown(again, next, new Set())).toEqual(['S!D1', 'S!F1', 'T!A1'])
  })
})
