import { describe, expect, it } from 'vitest'
import {
  CellError, evaluateFormula, formatNumber, literalsIn, moveRefs, parseRef, refsIn, renameSheetIn, shiftFormula, supported, textNumber, toSerial,
  type Grid, type Value
} from '../formula'

// Excel's answers, the odd ones included: what a person reads in a cell.

const DATA: Value[][] = [
  ['Item', 'Price', 'Qty', 'Paid'],
  ['apple', 3, 10, true],
  ['banana', 5, 4, false],
  ['Apricot', 8, null, true],
  ['橙', 2, 7, false]
]
const ERRS: Value[][] = [[1, new CellError('#REF!'), 'x']]
const NOW = new Date(2026, 11, 24, 6, 0, 0).getTime()
const grid: Grid = {
  names: ['Sheet1', 'Bad data'],
  size: [
    { rows: DATA.length, cols: 4 },
    { rows: 1, cols: 3 }
  ],
  value: (s, r, c) => (s === 0 ? DATA : ERRS)[r]?.[c] ?? null
}
const run = (f: string): unknown => {
  const v = evaluateFormula(f, grid, 0, NOW)
  return v instanceof CellError ? v.code : v
}

const cases = (rows: [string, unknown][]) => it.each(rows)('%s → %s', (f, want) => expect(run(f)).toEqual(want))

describe('operators', () => {
  cases([
    ['=1+2*3', 7],
    ['=(1+2)*3', 9],
    ['=-2^2', 4],
    ['=+5%', 0.05],
    ['=0.1+0.2', 0.3],
    ['=10-4', 6],
    ['=1/0', '#DIV/0!'],
    ['=0^-1', '#DIV/0!'],
    ['=2^10', 1024],
    ['=10^400', '#NUM!'],
    ['="a"&1&TRUE&FALSE&Z9', 'a1TRUEFALSE'],
    ['=1=1', true],
    ['=1<>1', false],
    ['=2<1', false],
    ['=2>1', true],
    ['=1<=1', true],
    ['=1>=2', false],
    ['="a"="A"', true],
    ['="a"<"b"', true],
    ['="b">"a"', true],
    ['=1<"a"', true],
    ['=TRUE>"z"', true],
    ['=Z9=""', true],
    ['=Z9=0', true],
    ['=Z9=FALSE', true],
    ['="3"+1', 4],
    ['=TRUE+1', 2],
    ['=FALSE+Z9', 0],
    ['="x"+1', '#VALUE!'],
    ['=#N/A+1', '#N/A'],
    ['=#N/A=1', '#N/A'],
    ['=1=#N/A', '#N/A'],
    ['=#REF!&"a"', '#REF!'],
    ['=B2:B3+1', '#VALUE!'],
    ['=B2+1', 4],
    ['=Nope!A1', '#REF!'],
    ["='Bad data'!B1", '#REF!'],
    ['=BOGUS(1)', '#NAME?'],
    ['=apple', '#NAME?'],
    ['=1+', '#NAME?'],
    ['=(1', '#NAME?'],
    ['=SUM(1', '#NAME?'],
    ['=SUM(1,*)', '#NAME?'],
    ['=)', '#NAME?'],
    ['=1 2', '#NAME?'],
    ['=@', '#NAME?'],
    ['=', '#NAME?'],
    [`=${'-'.repeat(80)}1`, '#NAME?'],
    [`=1${'+1'.repeat(1200)}`, '#NAME?'],
    ['=ZZ1', '#REF!'],
    ['=A1001', '#REF!']
  ])
})

describe('adding up and counting', () => {
  cases([
    ['=SUM(B:B)', 18],
    ['=SUM(2:2)', 13],
    ['=SUM(B2:B5,"2",TRUE,,Z9)', 21],
    ['=SUM("x")', '#VALUE!'],
    ["=SUM('Bad data'!A1:C1)", '#REF!'],
    ['=AVERAGE(B2:B5)', 4.5],
    ['=AVERAGE(A2:A5)', '#DIV/0!'],
    ['=MIN(B2:B5)', 2],
    ['=MAX(B2:B5)', 8],
    ['=MIN(A2:A5)', 0],
    ['=MAX(A2:A5)', 0],
    ['=COUNT(C1:C5,"4","x",TRUE,7)', 5],
    ['=COUNTA(C1:C5)', 4],
    ['=COUNTIF(A2:A5,"ap*")', 2],
    ['=COUNTIF(A2:A5,"?anana")', 1],
    ['=COUNTIF(A2:A5,"~*")', 0],
    ['=COUNTIF(A2:A5,"a.ple")', 0],
    ['=COUNTIF(B2:B5,">3")', 2],
    ['=COUNTIF(B2:B5,"<=3")', 2],
    ['=COUNTIF(B2:B5,">=5")', 2],
    ['=COUNTIF(B2:B5,"<3")', 1],
    ['=COUNTIF(B2:B5,3)', 1],
    ['=COUNTIF(B2:B5,"=3")', 1],
    ['=COUNTIF(B2:B5,"<>3")', 3],
    ['=COUNTIF(A2:A5,">b")', 2],
    ['=COUNTIF(B2:B5,">b")', 0],
    ['=COUNTIF(D2:D5,TRUE)', 2],
    ['=COUNTIF(C2:C5,"")', 1],
    ['=COUNTIF(C2:C5,Z9)', 1],
    ['=COUNTIF(A2:A5,#N/A)', '#N/A'],
    ['=COUNTIFS(B2:B5,">2",D2:D5,TRUE)', 2],
    ['=COUNTIFS(B2:B5)', '#VALUE!'],
    ['=COUNTIFS(B2:B5,">2",D2:D4,TRUE)', '#VALUE!'],
    ['=COUNTIF(B2:B5)', '#VALUE!'],
    ['=SUMIF(B2:B5,">3")', 13],
    ['=SUMIF(A2:A5,"ap*",B2:B5)', 11],
    ['=SUMIF(A2:A5)', '#VALUE!'],
    ["=SUMIF('Bad data'!A1:C1,\"<>q\")", '#REF!'],
    ['=SUMIFS(B2:B5,D2:D5,FALSE)', 7],
    ['=AVERAGEIF(B2:B5,">3")', 6.5],
    ['=AVERAGEIF(A2:A5,"ap*",B2:B5)', 5.5],
    ['=AVERAGEIF(B2:B5,">99")', '#DIV/0!'],
    ['=SUMPRODUCT(B2:B5,C2:C5)', 64],
    ['=SUMPRODUCT(B2:B5,C2:C4)', '#VALUE!'],
    ["=SUMPRODUCT('Bad data'!A1:C1)", '#REF!'],
    ['=SUMPRODUCT()', '#VALUE!'],
    ['=MEDIAN(1,3,2)', 2],
    ['=MEDIAN(1,2,3,4)', 2.5],
    ['=MEDIAN(A2:A5)', '#NUM!'],
    ['=STDEV(2,4,6)', 2],
    ['=STDEV(2)', '#DIV/0!'],
    ['=LARGE(B2:B5,1)', 8],
    ['=SMALL(B2:B5,2)', 3],
    ['=LARGE(B2:B5,9)', '#NUM!'],
    ['=RANK(5,B2:B5)', 2],
    ['=RANK(5,B2:B5,1)', 3],
    ['=RANK(9,B2:B5)', '#N/A']
  ])
})

describe('choosing and rounding', () => {
  cases([
    ['=IF(B2>1,"yes","no")', 'yes'],
    ['=IF(B2>9,"yes","no")', 'no'],
    ['=IF(FALSE,1)', false],
    ['=IF(TRUE,,2)', 0],
    ['=IF(FALSE,1,)', 0],
    ['=IF("true",1,2)', 1],
    ['=IF("False",1,2)', 2],
    ['=IF("maybe",1,2)', '#VALUE!'],
    ['=IF(#N/A,1,2)', '#N/A'],
    ['=IF(1)', '#VALUE!'],
    ['=IFS(FALSE,1,TRUE,2)', 2],
    ['=IFS(FALSE,1)', '#N/A'],
    ['=IFS(TRUE)', '#N/A'],
    ['=AND(TRUE,D2:D2,1)', true],
    ['=AND(D2:D5)', false],
    ['=OR(D2:D5)', true],
    ['=OR(A2:A5)', '#VALUE!'],
    ["=OR('Bad data'!A1:C1)", '#REF!'],
    ['=NOT(TRUE)', false],
    ['=IFERROR(1/0,"no")', 'no'],
    ['=IFERROR(#N/A,"no")', 'no'],
    ['=IFERROR(5,"no")', 5],
    ['=ROUND(2.345,2)', 2.35],
    ['=ROUND(-2.5,0)', -3],
    ['=ROUND(1234,-2)', 1200],
    ['=ROUNDUP(2.01,1)', 2.1],
    ['=ROUNDDOWN(2.99,1)', 2.9],
    ['=INT(-1.5)', -2],
    ['=ABS(-3)', 3],
    ['=MOD(-3,2)', 1],
    ['=MOD(1,0)', '#DIV/0!'],
    ['=SQRT(9)', 3],
    ['=SQRT(-1)', '#NUM!'],
    ['=POWER(2,3)', 8],
    ['=POWER(10,400)', '#NUM!'],
    ['=ABS(1,2)', '#VALUE!']
  ])
})

describe('looking things up', () => {
  cases([
    ['=INDEX(A1:D5,2,1)', 'apple'],
    ['=INDEX(B2:B5,3)', 8],
    ['=INDEX(A1:D1,3)', 'Qty'],
    ['=INDEX(A1:D5,9,1)', '#REF!'],
    ['=INDEX(7,1)', 7],
    ['=MATCH("banana",A2:A5,0)', 2],
    ['=MATCH("AP*",A2:A5,0)', 1],
    ['=MATCH("kiwi",A2:A5,0)', '#N/A'],
    ['=MATCH(5,B2:B4,1)', 2],
    ['=MATCH(4,B2:B4)', 1],
    ['=MATCH(1,B2:B4,1)', '#N/A'],
    ['=MATCH(4,B1:B4,1)', 2],
    ['=MATCH(#N/A,A2:A5,0)', '#N/A'],
    ['=VLOOKUP("banana",A2:C5,2,FALSE)', 5],
    ['=VLOOKUP("kiwi",A2:C5,2,FALSE)', '#N/A'],
    ['=VLOOKUP("banana",A2:C5,0)', '#VALUE!'],
    ['=VLOOKUP("banana",A2:C5,4)', '#REF!'],
    ['=VLOOKUP(6,B2:C4,1)', 5],
    ['=XLOOKUP("橙",A2:A5,B2:B5)', 2],
    ['=XLOOKUP("kiwi",A2:A5,B2:B5,"none")', 'none'],
    ['=XLOOKUP("kiwi",A2:A5,B2:B5)', '#N/A'],
    ['=XLOOKUP("橙",A2:A5,B2:B3)', null]
  ])
})

describe('words', () => {
  cases([
    ['=LEFT("Otty")', 'O'],
    ['=LEFT("Otty",2)', 'Ot'],
    ['=LEFT("Otty",-1)', '#VALUE!'],
    ['=RIGHT("Otty")', 'y'],
    ['=RIGHT("Otty",0)', ''],
    ['=RIGHT("Otty",-1)', '#VALUE!'],
    ['=MID("Otty",2,2)', 'tt'],
    ['=MID("Otty",0,2)', '#VALUE!'],
    ['=MID("Otty",1,-1)', '#VALUE!'],
    ['=LEN("水獺")', 2],
    ['=TRIM("  a   b  ")', 'a b'],
    ['=UPPER("ab")', 'AB'],
    ['=LOWER("AB")', 'ab'],
    ['=PROPER("hELLO o\'neil")', "Hello O'Neil"],
    ['=CONCAT(A2:A3,"!")', 'applebanana!'],
    ['=CONCATENATE("a",1)', 'a1'],
    ['=TEXTJOIN("-",TRUE,"a","","b")', 'a-b'],
    ['=TEXTJOIN("-",FALSE,"a","","b")', 'a--b'],
    ['=TEXTJOIN("-",TRUE)', '#VALUE!'],
    ['=SUBSTITUTE("a.a.a",".","-")', 'a-a-a'],
    ['=SUBSTITUTE("aaa","a","b",2)', 'aba'],
    ['=SUBSTITUTE("aaa","a","b",9)', 'aaa'],
    ['=SUBSTITUTE("aaa","a","b",0)', '#VALUE!'],
    ['=SUBSTITUTE("aaa","","b")', 'aaa'],
    ['=FIND("t","Otty")', 2],
    ['=FIND("t","Otty",3)', 3],
    ['=FIND("T","Otty")', '#VALUE!'],
    ['=FIND("t","Otty",9)', '#VALUE!'],
    ['=SEARCH("T?y","Otty")', 2],
    ['=SEARCH("z","Otty")', '#VALUE!'],
    ['=VALUE("HK$1,200.50")', 1200.5],
    ['=VALUE("45%")', 0.45],
    ['=TEXT("abc","0.00")', 'abc'],
    ['=TEXT(0.256,"0.0%")', '25.6%']
  ])
})

describe('dates and money over time', () => {
  cases([
    ['=DATE(2026,3,1)', toSerial(2026, 3, 1)],
    ['=DATE(126,3,1)', toSerial(2026, 3, 1)],
    ['=DATE(20000,1,1)', '#NUM!'],
    ['=YEAR("2026-03-05")', 2026],
    ['=MONTH("2026-03-05")', 3],
    ['=DAY("2026-03-05")', 5],
    ['=DAY(-1)', '#NUM!'],
    ['=WEEKDAY("2026-12-24")', 5],
    ['=WEEKDAY("2026-12-24",2)', 4],
    ['=WEEKDAY("2026-12-24",3)', 3],
    ['=WEEKDAY("2026-12-24",9)', '#NUM!'],
    ['=TODAY()', toSerial(2026, 12, 24)],
    ['=NOW()', toSerial(2026, 12, 24) + 0.25],
    ['=TODAY(1)', '#VALUE!'],
    ['=EDATE("2026-01-31",1)', toSerial(2026, 2, 28)],
    ['=EOMONTH("2026-01-15",-1)', toSerial(2025, 12, 31)],
    ['=DATEDIF("2024-01-10","2026-03-09","D")', toSerial(2026, 3, 9) - toSerial(2024, 1, 10)],
    ['=DATEDIF("2024-01-10","2026-03-09","M")', 25],
    ['=DATEDIF("2024-01-10","2026-03-09","y")', 2],
    ['=DATEDIF("2024-01-10","2026-03-09","YM")', 1],
    ['=DATEDIF("2024-01-10","2026-03-09","MD")', 27],
    ['=DATEDIF("2024-01-10","2026-03-09","YD")', 58],
    ['=DATEDIF("2024-01-10","2026-03-09","Q")', '#NUM!'],
    ['=DATEDIF("2026-01-10","2024-03-09","D")', '#NUM!'],
    ['=NETWORKDAYS("2026-12-21","2026-12-27")', 5],
    ['=NETWORKDAYS("2026-12-27","2026-12-21")', -5],
    ['=NETWORKDAYS("2026-12-21","2026-12-27",DATE(2026,12,25))', 4],
    ['=NETWORKDAYS("1900-01-01","2999-01-01")', '#NUM!'],
    ['=ROUND(PMT(0.01,12,1000),2)', -88.85],
    ['=ROUND(PMT(0.01,12,1000,0,1),2)', -87.97],
    ['=PMT(0,10,1000)', -100],
    ['=PMT(0.1,0,1000)', '#NUM!'],
    ['=ROUND(FV(0.01,12,-100),2)', 1268.25],
    ['=ROUND(FV(0.01,12,-100,-500,1),2)', 1844.35],
    ['=FV(0,10,-100,50)', 950],
    ['=ROUND(PV(0.01,12,-100),2)', 1125.51],
    ['=ROUND(PV(0.01,12,-100,-500,1),2)', 1580.49],
    ['=PV(0,10,-100,50)', 950]
  ])
})

describe('TEXT formats', () => {
  const when = toSerial(2026, 3, 5) + (9 * 3600 + 7 * 60 + 4) / 86_400
  it.each([
    [when, 'yyyy-mm-dd', '2026-03-05'],
    [when, 'd/m/yy', '5/3/26'],
    [when, 'dddd, mmmm d', 'Thursday, March 5'],
    [when, 'ddd mmm', 'Thu Mar'],
    [when, 'hh:mm:ss', '09:07:04'],
    [when, 'h:m:s', '9:7:4'],
    [when, '"day" d', 'day 5'],
    [1234.5, '#,##0.00', '1,234.50'],
    [-1234.5, '"HK$"#,##0', '-HK$1,235'],
    [-0.001, '0.00', '0.00'],
    [7, '000', '007'],
    [7, '"n/a"', 'n/a']
  ])('%s as %s', (n, code, want) => expect(formatNumber(n, code)).toBe(want))

  it('reads typed text as a number only when it is one', () => {
    expect(textNumber('-$1,000')).toBe(-1000)
    expect(textNumber('1,00')).toBeNull()
    expect(textNumber('12 apples')).toBeNull()
    expect(textNumber('1e999')).toBeNull()
  })
})

describe('reading and moving references', () => {
  it('reads cell names inside the grid only', () => {
    expect(parseRef('AZ1000')).toEqual({ row: 999, col: 51 })
    expect(parseRef('BA1')).toBeNull()
    expect(parseRef('A1001')).toBeNull()
    expect(parseRef('a1')).toBeNull()
  })

  it('lists what a half-typed formula points at', () => {
    expect(refsIn("=SUM('My ''data'''!A1:B2)+C3").map((r) => r.sheet)).toEqual(["My 'data'", undefined])
    expect(literalsIn('=A1*1.5+2')).toEqual([1.5, 2])
    expect(refsIn('=@')).toEqual([])
    expect(literalsIn('=@')).toEqual([])
  })

  it('knows which formulas it can work out', () => {
    expect(supported('=SUM(-A1,50%,B1+1)')).toBe(true)
    expect(supported('=SUM(IMPORTXML("x"))')).toBe(false)
    expect(supported('=1+')).toBe(false)
  })

  it('moves what isn’t pinned when copied, and says #REF! past the edge', () => {
    expect(shiftFormula('=A1+$B$2+C:C+3:3', 1, 1)).toBe('=B2+$B$2+D:D+4:4')
    expect(shiftFormula('=A1', -1, 0)).toBe('=#REF!')
    expect(shiftFormula('=A1:B2', 0, 60)).toBe('=#REF!')
    expect(shiftFormula('A1', 1, 0)).toBe('A2')
  })

  it('keeps pointing at the same cells when rows or columns go in or out', () => {
    const move = (f: string, at: number, count: number, axis: 'row' | 'col' = 'row') => moveRefs(f, 'Sheet1', 'sheet1', axis, at, count)
    expect(move('=SUM(A2:A5)', 2, 2)).toBe('=SUM(A2:A7)')
    expect(move('=A5', 1, -2)).toBe('=A3')
    expect(move('=A2', 1, -1)).toBe('=#REF!')
    expect(move('=SUM(A2:A9)', 3, -2)).toBe('=SUM(A2:A7)')
    expect(move('=SUM(A4:A9)', 1, -4)).toBe('=SUM(A2:A5)')
    expect(move('=SUM(A1:A4)', 2, -5)).toBe('=SUM(A1:A2)')
    expect(move('=C1+A1', 1, 1, 'col')).toBe('=D1+A1')
    expect(move('=A:A+Other!A5', 0, 1)).toBe('=A:A+Other!A5')
  })

  it('follows a sheet to its new name, quoting one that needs it', () => {
    expect(renameSheetIn('=Data!A1+A2', 'data', 'My data')).toBe("='My data'!A1+A2")
    expect(renameSheetIn('=Data!A1:B2', 'Data', 'A1')).toBe("='A1'!A1:B2")
  })
})
