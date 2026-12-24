import { describe, expect, it } from 'vitest'
import { applySheetChanges, cellFromInput, csvRows, diffSheets, fill, flagUnknown, numbersIn, parseSheet, proposedContent, rebaseSheets, restructure, sheetFromCsv, shownRows, sortByColumn, toCsv, writeSheet, type SheetContent } from '../sheet'

const csv = (text: string) => sheetFromCsv(text) as SheetContent
const rows = (c: SheetContent) => shownRows(c, 0)

describe('sheets', () => {
  it('never throws on what it’s given, and keeps to the grid', () => {
    for (const bad of ['', 'x', '[]', '{"sheets":5}', '{"sheets":[null]}']) expect(parseSheet(bad).sheets).toHaveLength(1)
    const s = parseSheet(JSON.stringify({ sheets: [{ name: 'a|b!', cells: { ZZ9: { v: 1 }, A1001: { v: 1 }, A1: { v: '=1+1', fmt: 'nope' } }, widths: { A: 9999 } }] })).sheets[0]
    // A stored word stays a word, so a quoted "=1+1" survives a reload; only the model's own are read as formulas.
    expect(s).toEqual({ name: 'a b', cells: { A1: { v: '=1+1' } }, widths: { A: 600 } })
    expect(proposedContent('{"sheets":[{"cells":{"A1":{"v":"=1+1"}}}]}')!.sheets[0].cells.A1).toEqual({ f: '=1+1' })
    const many = { sheets: Array.from({ length: 20 }, () => ({ name: 'S', cells: {} })) }
    expect(parseSheet(JSON.stringify(many)).sheets.map((x) => x.name).slice(0, 2)).toEqual(['S', 'S (2)'])
    expect(parseSheet(JSON.stringify(many)).sheets).toHaveLength(10)
  })

  it('reads typing and CSV', () => {
    expect(cellFromInput('1,200')).toEqual({ v: 1200 })
    expect(cellFromInput('45%')).toEqual({ v: 0.45, fmt: 'percent' })
    expect(cellFromInput('007')).toEqual({ v: '007' })
    expect(cellFromInput("'=1")).toEqual({ v: '=1' })
    expect(csvRows('a;b\n"x;y";"say ""hi"""')).toEqual([['a', 'b'], ['x;y', 'say "hi"']])
    expect(rows(csv('Item,Cost\nTent,"1,200"\nTotal,=SUM(B2:B2)'))[2]).toEqual(['Total', '1200'])
    expect(sheetFromCsv('a\n'.repeat(1001))).toBe('big')
    expect(csv('=WEBSERVICE("x")').sheets[0].cells.A1).toEqual({ v: '=WEBSERVICE("x")' })
  })

  it('writes CSV that no spreadsheet will run', () => {
    const c = parseSheet(JSON.stringify({ sheets: [{ name: 'S', cells: { A1: { v: '=HYPERLINK(1)' }, B1: { v: -3 }, C1: { v: '@x,y' } } }] }))
    expect(toCsv(c, 0)).toBe(`'=HYPERLINK(1),-3,"'@x,y"`)
  })

  it('keeps formulas right through inserting, filling and sorting', () => {
    const c = csv('Item,Cost,Twice\nb,2,=B2*2\na,1,=B3*2\nc,3,=B4*2')
    expect(rows(restructure(c, 0, 'row', 1, 1))[2]).toEqual(['b', '2', '4'])
    expect(restructure(c, 0, 'col', 1, -1).sheets[0].cells.B2.f).toBe('=#REF!*2')
    const sorted = sortByColumn(c, 0, 1, 1, 1)
    expect(rows(sorted).map((r) => r.join(' '))).toEqual(['Item Cost Twice', 'a 1 2', 'b 2 4', 'c 3 6'])
    const series = fill(csv('1,x,=A1\n3,y,=A2'), 0, { top: 0, left: 0, bottom: 1, right: 2 }, { top: 0, left: 0, bottom: 3, right: 2 })
    expect(rows(series).slice(2)).toEqual([['5', 'x', '5'], ['7', 'y', '7']])
  })

  it('keeps the header on top when sorting by a column of names', () => {
    const sorted = sortByColumn(csv('Item,Cost\nTea,40\nHall,240'), 0, 2, 0, -1)
    expect(rows(sorted).map((r) => r.join(' '))).toEqual(['Item Cost', 'Tea 40', 'Hall 240'])
    expect(rows(sortByColumn(sorted, 0, 1, 0, 1)).map((r) => r[0])).toEqual(['Item', 'Hall', 'Tea'])
  })

  it('splits Otty’s changes into areas that can be kept or left', () => {
    const before = writeSheet(csv('a,1\nb,2\n,\nc,3'))
    const after = writeSheet(csv('a,10\nb,20\n,\nc,30'))
    const changes = diffSheets(before, after)
    expect(changes.map((c) => c.id)).toEqual(['c|Sheet1|B1', 'c|Sheet1|B4'])
    expect(rows(parseSheet(applySheetChanges(before, changes, new Set([changes[1].id])))).map((r) => r[1])).toEqual(['1', '2', '', '30'])
    expect(applySheetChanges(before, changes, new Set(changes.map((c) => c.id)))).toBe(after)
    const mine = writeSheet(csv('a,1\nb,2\nmine,\nc,3'))
    expect(rows(parseSheet(rebaseSheets(before, mine, after)!))[2][0]).toBe('mine')
    expect(rebaseSheets(before, writeSheet(csv('a,5\nb,2\n,\nc,3')), after)).toBeNull()
  })

  it('flags numbers that aren’t from the user’s data', () => {
    const known = numbersIn('rent is $1,200, food 3k, tax 5%')
    const made = proposedContent(JSON.stringify({ sheets: [{ name: 'S', cells: { A1: { v: 1200 }, A2: { v: 3000 }, A3: { v: 0.05, fmt: 'percent' }, A4: { v: 4321, x: true }, A5: { f: '=A1*12' }, A6: { f: '=A1+777' }, A7: { v: '2026-01-02' } } }] }))!
    expect(flagUnknown(made, null, known)).toEqual(['A4', 'A6'])
    // Unchanged cells keep their mark, and a flagged number doesn't vouch for itself.
    const again = parseSheet(writeSheet(made))
    again.sheets[0].cells.B1 = { v: 4321 }
    expect(flagUnknown(again, made, known)).toEqual(['A4', 'A6', 'B1'])
  })
})
