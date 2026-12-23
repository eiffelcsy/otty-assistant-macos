import { describe, expect, it } from 'vitest'
import { CellError, moveRefs, shiftFormula, supported, toSerial } from '../formula'
import { calculate, parseSheet, writeSheet, type SheetContent } from '../sheet'

// Expected values are Excel's, from its function documentation and documented behaviour.

const DATA: Record<string, unknown> = {
  A1: 10, A2: 20, A3: 30, A4: 40, A5: '',
  B1: 'apple', B2: 'Banana', B3: 'cherry', B4: 'apple', B5: 'fig',
  C1: 1, C2: 2, C3: 'x', C4: true, C5: '5',
  D1: 5, D2: 5, D3: 1, D4: 9,
  E1: '2026-03-01', E2: '2026-03-15'
}
const NOW = new Date(2026, 2, 10, 12, 0, 0).getTime()

function book(cells: Record<string, unknown>, extra: { name: string; cells: Record<string, unknown> }[] = []): SheetContent {
  const sheet = (name: string, c: Record<string, unknown>) => ({ name, cells: Object.fromEntries(Object.entries(c).map(([ref, v]) => [ref, typeof v === 'string' && v.startsWith('=') ? { f: v } : { v }])), widths: {} })
  return parseSheet(JSON.stringify({ sheets: [sheet('Sheet1', cells), ...extra.map((e) => sheet(e.name, e.cells))] }))
}
const run = (formula: string): unknown => {
  const content = book({ ...DATA, H20: `=${formula}` }, [{ name: 'Sheet2', cells: { A1: 7, B2: 3 } }, { name: 'My sheet', cells: { A1: 100 } }])
  const v = calculate(content, NOW).value(0, 19, 7)
  return v instanceof CellError ? v.code : v
}

const TABLE: [string, unknown][] = [
  ['1+2*3', 7], ['(1+2)*3', 9], ['10/4', 2.5], ['2^10', 1024], ['2^3^2', 64], ['-2^2', 4], ['50%', 0.5], ['200*10%', 20], ['0.1+0.2', 0.3], ['1.1*3', 3.3],
  ['"a"&"b"', 'ab'], ['1&2', '12'], ['"3"+4', 7], ['"1,200"+1', 1201], ['"45%"*2', 0.9], ['"a"+1', '#VALUE!'], ['TRUE+1', 2], ['1/0', '#DIV/0!'], ['A1=10', true], ['A1<>10', false],
  ['A2>A1', true], ['A1>=10', true], ['A1<=9', false], ['"ABC"="abc"', true], ['"a"<"b"', true], ['"1">100', true], ['TRUE>"z"', true], ['A5=0', true], ['A5=""', true], ['-A1', -10],
  ['SUM(A1:A4)', 100], ['SUM(A1:A4,5)', 105], ['SUM(C1:C5)', 3], ['SUM("5",TRUE)', 6], ['SUM(A:A)', 100], ['SUM(1:1)', 16], ['AVERAGE(A1:A4)', 25], ['AVERAGE(F1:F3)', '#DIV/0!'], ['MIN(A1:A4)', 10], ['MAX(A1:A4)', 40],
  ['MIN(F1:F2)', 0], ['MAX(-3,-9)', -3], ['COUNT(C1:C5)', 2], ['COUNT(A1:A5)', 4], ['COUNTA(C1:C5)', 5], ['COUNTA(F1:F9)', 0], ['COUNTIF(B1:B5,"apple")', 2], ['COUNTIF(B1:B5,"APPLE")', 2], ['COUNTIF(B1:B5,"*an*")', 1], ['COUNTIF(B1:B5,"?ig")', 1],
  ['COUNTIF(B1:B5,"<>apple")', 3], ['COUNTIF(A1:A4,">15")', 3], ['COUNTIF(A1:A4,30)', 1], ['COUNTIF(A1:A4,"<=20")', 2], ['COUNTIFS(B1:B4,"apple",A1:A4,">10")', 1], ['SUMIF(B1:B4,"apple",A1:A4)', 50], ['SUMIF(A1:A4,">25")', 70], ['SUMIFS(A1:A4,B1:B4,"apple",A1:A4,"<40")', 10], ['AVERAGEIF(B1:B4,"apple",A1:A4)', 25], ['AVERAGEIF(A1:A4,">100")', '#DIV/0!'],
  ['IF(A1>5,"big","small")', 'big'], ['IF(A1>50,"big")', false], ['IF(A1,1,2)', 1], ['IF(A1>5,,2)', 0], ['IF("x",1,2)', '#VALUE!'], ['IFS(A1>50,1,A1>5,2)', 2], ['IFS(A1>50,1)', '#N/A'], ['AND(TRUE,A1>5)', true], ['AND(TRUE,FALSE)', false], ['OR(FALSE,1)', true],
  ['OR(FALSE,0)', false], ['NOT(TRUE)', false], ['IFERROR(1/0,"none")', 'none'], ['IFERROR(A1,"none")', 10], ['IFERROR(VLOOKUP("kiwi",B1:C5,2,FALSE),0)', 0], ['ROUND(2.15,1)', 2.2], ['ROUND(2.149,1)', 2.1], ['ROUND(-1.475,2)', -1.48], ['ROUND(21.5,-1)', 20], ['ROUNDUP(3.2,0)', 4],
  ['ROUNDUP(-3.14159,1)', -3.2], ['ROUNDDOWN(3.9,0)', 3], ['ROUNDDOWN(31415.92654,-2)', 31400], ['INT(8.9)', 8], ['INT(-8.9)', -9], ['ABS(-4)', 4], ['MOD(3,2)', 1], ['MOD(-3,2)', 1], ['MOD(3,-2)', -1], ['MOD(1,0)', '#DIV/0!'],
  ['SQRT(16)', 4], ['SQRT(-1)', '#NUM!'], ['POWER(5,2)', 25], ['MEDIAN(1,2,3,4,5)', 3], ['MEDIAN(A1:A4)', 25], ['STDEV(1345,1301,1368,1322,1310,1370,1318,1350,1303,1299)', 27.4639157198435], ['STDEV(1)', '#DIV/0!'], ['LARGE(A1:A4,2)', 30], ['SMALL(A1:A4,1)', 10], ['LARGE(A1:A4,9)', '#NUM!'],
  ['RANK(30,A1:A4)', 2], ['RANK(30,A1:A4,1)', 3], ['RANK(5,D1:D4)', 2], ['RANK(99,A1:A4)', '#N/A'], ['SUMPRODUCT(A1:A2,D1:D2)', 150], ['SUMPRODUCT(A1:A2,D1:D3)', '#VALUE!'], ['INDEX(A1:B4,2,2)', 'Banana'], ['INDEX(A1:A4,3)', 30], ['INDEX(A1:B4,9,1)', '#REF!'], ['MATCH("cherry",B1:B5,0)', 3],
  ['MATCH(25,A1:A4)', 2], ['MATCH(25,A1:A4,1)', 2], ['MATCH("b*",B1:B5,0)', 2], ['MATCH(5,A1:A4)', '#N/A'], ['VLOOKUP(20,A1:B4,2,FALSE)', 'Banana'], ['VLOOKUP(35,A1:B4,2)', 'cherry'], ['VLOOKUP(5,A1:B4,2)', '#N/A'], ['VLOOKUP(20,A1:B4,3,FALSE)', '#REF!'], ['VLOOKUP("fig",B1:C5,2,FALSE)', '5'], ['XLOOKUP("Banana",B1:B5,A1:A5)', 20],
  ['XLOOKUP("kiwi",B1:B5,A1:A5,"no")', 'no'], ['XLOOKUP("kiwi",B1:B5,A1:A5)', '#N/A'], ['LEFT("Sale Price",4)', 'Sale'], ['LEFT("Sweden")', 'S'], ['RIGHT("Sale Price",5)', 'Price'], ['RIGHT("abc",0)', ''], ['MID("Fluid Flow",1,5)', 'Fluid'], ['MID("Fluid Flow",7,20)', 'Flow'], ['LEN("Phoenix, AZ")', 11], ['TRIM(" First  Quarter ")', 'First Quarter'],
  ['UPPER("total")', 'TOTAL'], ['LOWER("E. E. Cummings")', 'e. e. cummings'], ['PROPER("this is a TITLE")', 'This Is A Title'], ['PROPER("76BudGet")', '76Budget'], ['CONCAT(B1:B2)', 'appleBanana'], ['CONCATENATE("a",1)', 'a1'], ['TEXTJOIN(", ",TRUE,B1:B3)', 'apple, Banana, cherry'], ['TEXTJOIN("-",FALSE,"a","","b")', 'a--b'], ['SUBSTITUTE("Sales Data","Sales","Cost")', 'Cost Data'], ['SUBSTITUTE("Quarter 1, 2011","1","2",3)', 'Quarter 1, 2012'],
  ['FIND("M","Miriam McGovern")', 1], ['FIND("m","Miriam McGovern")', 6], ['FIND("M","Miriam McGovern",3)', 8], ['FIND("z","abc")', '#VALUE!'], ['SEARCH("e","Statements",6)', 7], ['SEARCH("MARGIN","Profit Margin")', 8], ['SEARCH("b?d","abad bed")', 2], ['VALUE("$1,000")', 1000], ['VALUE("abc")', '#VALUE!'], ['TEXT(1234.567,"$#,##0.00")', '$1,234.57'],
  ['TEXT(0.285,"0.0%")', '28.5%'], ['TEXT(1234567,"#,##0")', '1,234,567'], ['TEXT(5,"000")', '005'], ['TEXT(E1,"yyyy-mm-dd")', '2026-03-01'], ['TEXT(E1,"d mmm yyyy")', '1 Mar 2026'], ['TEXT(E1,"dddd")', 'Sunday'], ['TEXT(E1,"mmmm")', 'March'], ['TEXT(0.5,"hh:mm")', '12:00'], ['DATE(2008,1,1)', 39448], ['DATE(1900,1,1)', 1],
  ['DATE(2026,14,1)', toSerial(2027, 2, 1)], ['DATE(2026,3,0)', toSerial(2026, 2, 28)], ['YEAR(E1)', 2026], ['MONTH(E1)', 3], ['DAY(E2)', 15], ['DAY("2026-04-09")', 9], ['WEEKDAY(DATE(2008,2,14))', 5], ['WEEKDAY(DATE(2008,2,14),2)', 4], ['WEEKDAY(DATE(2008,2,14),3)', 3], ['E2-E1', 14],
  ['TODAY()', toSerial(2026, 3, 10)], ['NOW()', toSerial(2026, 3, 10) + 0.5], ['EDATE(DATE(2011,1,15),1)', toSerial(2011, 2, 15)], ['EDATE(DATE(2011,1,31),1)', toSerial(2011, 2, 28)], ['EDATE(DATE(2011,1,15),-1)', toSerial(2010, 12, 15)], ['EOMONTH(DATE(2011,1,1),1)', toSerial(2011, 2, 28)], ['EOMONTH(DATE(2011,1,1),-3)', toSerial(2010, 10, 31)], ['DATEDIF(DATE(2001,1,1),DATE(2003,1,1),"Y")', 2], ['DATEDIF(DATE(2001,6,1),DATE(2002,8,15),"D")', 440], ['DATEDIF(DATE(2001,6,1),DATE(2002,8,15),"YD")', 75],
  ['DATEDIF(DATE(2001,6,1),DATE(2002,8,15),"M")', 14], ['DATEDIF(DATE(2001,6,1),DATE(2002,8,15),"YM")', 2], ['DATEDIF(E2,E1,"D")', '#NUM!'], ['NETWORKDAYS(DATE(2012,10,1),DATE(2013,3,1))', 110], ['NETWORKDAYS(DATE(2012,10,1),DATE(2013,3,1),DATE(2012,11,22))', 109], ['NETWORKDAYS(E2,E1)', -10], ['ROUND(PMT(8%/12,10,10000),2)', -1037.03], ['ROUND(PMT(8%/12,10,10000,0,1),2)', -1030.16], ['PMT(0,10,1000)', -100], ['ROUND(FV(6%/12,10,-200,-500,1),2)', 2581.4],
  ['ROUND(FV(12%/12,12,-1000),2)', 12682.5], ['ROUND(PV(8%/12,240,500),2)', -59777.15], ['PV(0,10,-100)', 1000],
  ['Sheet2!A1+Sheet2!B2', 10], ["SUM(Sheet2!A1:B2)", 10], ["'My sheet'!A1", 100], ['Nope!A1', '#REF!'], ['$A$1+A$2', 30], ['FOO(1)', '#NAME?'], ['1+', '#NAME?'], ['#N/A', '#N/A'], ['SUM(1/0,1)', '#DIV/0!'], ['A1:A3+1', '#VALUE!'], ['H20+1', '#CIRC!']
]

describe('formulas', () => {
  it('has a table worth the name', () => expect(TABLE.length).toBeGreaterThanOrEqual(150))
  it.each(TABLE)('=%s', (formula, expected) => {
    const got = run(formula)
    if (typeof expected === 'number') expect(got).toBeCloseTo(expected, 9)
    else expect(got).toBe(expected)
  })

  it('finds cycles, long ones too, and doesn’t mind long chains either way', () => {
    const two = calculate(book({ A1: '=B1', B1: '=A1+1' }))
    expect((two.value(0, 0, 0) as CellError).code).toBe('#CIRC!')
    expect((two.value(0, 0, 1) as CellError).code).toBe('#CIRC!')
    const cells: Record<string, unknown> = {}
    for (let r = 1; r < 1000; r++) cells[`A${r}`] = `=A${r + 1}+1`
    cells.A1000 = 1
    expect(calculate(book(cells)).value(0, 0, 0)).toBe(1000)
    cells.A1000 = '=A1'
    expect((calculate(book(cells)).value(0, 0, 0) as CellError).code).toBe('#CIRC!')
  })

  it('works 5,000 formulas out in under 100 ms', () => {
    const cells: Record<string, unknown> = {}
    for (let r = 1; r <= 1000; r++) {
      cells[`A${r}`] = r
      cells[`B${r}`] = `=A${r}*1.1`
      cells[`C${r}`] = `=B${r}+A${r}`
      cells[`D${r}`] = r > 1 ? `=D${r - 1}+C${r}` : '=C1'
      cells[`E${r}`] = `=IF(D${r}>100,ROUND(C${r},1),0)`
      cells[`F${r}`] = `=E${r}&" x"`
    }
    const content = book(cells)
    calculate(content) // the first run parses each formula once
    const from = performance.now()
    calculate(content)
    expect(performance.now() - from).toBeLessThan(100)
  })

  it('moves relative references when copied', () => {
    expect(shiftFormula('=A1+$B$2+C$3+$D4&"A1"', 1, 2)).toBe('=C2+$B$2+E$3+$D5&"A1"')
    expect(shiftFormula('=SUM(A1:A3)', -1, 0)).toBe('=SUM(#REF!)')
  })

  it('rewrites references when rows and columns come and go', () => {
    const add = (f: string) => moveRefs(f, 'S', 'S', 'row', 1, 2)
    expect(add('=SUM(A1:A3)+A2+A1')).toBe('=SUM(A1:A5)+A4+A1')
    const cut = (f: string) => moveRefs(f, 'S', 'S', 'row', 1, -1)
    expect(cut('=SUM(A1:A3)+A2+A3')).toBe('=SUM(A1:A2)+#REF!+A2')
    expect(cut('=Other!A3')).toBe('=Other!A3')
    expect(moveRefs("='S'!B1", 'T', 'S', 'col', 0, 1)).toBe('=S!C1')
  })

  it('knows what it can’t work out', () => {
    expect(supported('=SUM(A1,2)')).toBe(true)
    for (const f of ['=WEBSERVICE("http://x")', "=cmd|' /c calc'!A1", '=HYPERLINK("x")', '=[1]Sheet1!A1']) expect(supported(f)).toBe(false)
    const content = parseSheet(writeSheet({ sheets: [{ name: 'S', widths: {}, cells: { A1: { f: '=CUBEVALUE("x")', v: 42 }, A2: { f: '=A1*2' } } }] }))
    expect(calculate(content).value(0, 1, 0)).toBe(84)
  })
})
