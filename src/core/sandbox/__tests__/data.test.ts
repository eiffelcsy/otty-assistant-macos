import { describe, expect, it } from 'vitest'
import { parseTable, toDate, type Table } from '../../../shared/table'
import type { Worked } from '../../../shared/types'
import { copyOf, dataRunner, shortResult } from '../data'
import { createSealed, runSealed } from '../engine'
import { createSealed as hostCreate, runSealed as hostRun, setSandboxHost } from '../host'
import { DATA_PRELUDE } from '../prelude'
import type { Json } from '../types'

const sales = parseTable('Date,Region,Sales\n2026-01-04,North,"$1,000"\n2026-01-19,South,50\n2026-02-02,North,\n2026-02-20,South,30', 'sales.csv') as Table
const other = parseTable('a,b\nsecret,1\nmore,2', 'other.csv') as Table

const runner = (tables = [sales, other]) => {
  setSandboxHost({ run: runSealed, create: createSealed })
  const kept: Worked[] = []
  return { kept, run: dataRunner(() => tables, (w) => kept.push(w)) }
}
const inside = async (code: string) => {
  const r = await runSealed({ code, prelude: DATA_PRELUDE, after: '__answer()' })
  if (!r.ok) throw new Error(r.message)
  return r.value
}

describe('the plug', () => {
  // First in the file, while nothing is plugged in.
  it('says code can’t run until the shell plugs a host in', async () => {
    expect(await hostRun({ code: '1' })).toMatchObject({ ok: false })
    expect(await (await hostCreate({ code: '' })).call('a')).toMatchObject({ ok: false })
  })

  it('reaches the host that was plugged in', async () => {
    setSandboxHost({ run: runSealed, create: createSealed })
    expect(await hostRun({ code: '1' })).toMatchObject({ value: 1 })
    const s = await hostCreate({ code: 'exports.a = () => 2' })
    expect(await s.call('a')).toMatchObject({ value: 2 })
    s.dispose()
  })
})

describe('run_data', () => {
  it('totals a messy table by month, and keeps how', async () => {
    const { run, kept } = runner()
    const code = 'answer(Object.entries(groupBy(input.tables["sales.csv"].rows, r => monthOf(r.Date))).map(([month, rows]) => ({ month, total: sum(rows, "Sales") })))'
    const out = await run({ code, tables: ['Sales.csv'], explain: 'Adds sales by month.' })
    expect(out.status).toBe('done')
    expect(out.result).toContain('[{"month":"2026-01","total":1050},{"month":"2026-02","total":30}]')
    expect(out.chip).toEqual({ label: 'Worked it out from sales.csv', copy: 'month,total\n2026-01,1050\n2026-02,30' })
    expect(kept).toEqual([{ table: 'sales.csv', explain: 'Adds sales by month.', code }])
  })

  it('gives the code only the tables it named', async () => {
    const out = await runner().run({ code: 'answer(Object.keys(input.tables))', tables: ['sales.csv'], explain: '' })
    expect(out.result).toContain('["sales.csv"]')
    expect(out.result).not.toContain('other')
  })

  it('refuses a table this chat doesn’t have', async () => {
    const { run, kept } = runner([sales])
    expect(await run({ code: 'answer(1)', tables: ['other.csv'], explain: '' })).toMatchObject({ status: 'error', result: expect.stringContaining('sales.csv') })
    expect(kept).toEqual([])
  })

  it('returns the line, and stops after three failures', async () => {
    const { run } = runner()
    const bad = { code: 'const a = 1\nnope()', tables: ['sales.csv'], explain: '' }
    expect((await run(bad)).result).toContain('line 2')
    await run(bad)
    await run(bad)
    expect((await run({ ...bad, code: 'answer(1)' })).result).toContain('three times')
  })

  it('says when answer was never called', async () => {
    expect((await runner().run({ code: '1 + 1', tables: ['sales.csv'], explain: '' })).result).toContain('answer(value)')
  })

  it('has helpers that work', async () => {
    expect(await inside('const n = [3, 1, 2, null]; answer([sum(n), mean(n), median(n), min(n), max(n), count(n), round(1.005, 2)])')).toEqual([6, 2, 2, 1, 3, 4, 1.01])
    expect(await inside('const r = [{k:"b",n:1},{k:"a",n:2}]; answer(sortBy(r, "n", "desc").map(x => x.k))')).toEqual(['a', 'b'])
    expect(await inside('answer(pivot([{r:"N",m:"Jan",v:1},{r:"N",m:"Jan",v:2},{r:"S",m:"Feb",v:4}], "r", "m", "v"))')).toEqual([{ r: 'N', Jan: 3 }, { r: 'S', Feb: 4 }])
    expect(await inside('answer(join([{id:1,a:2},{id:9}], [{id:1,b:3}], "id"))')).toEqual([{ id: 1, a: 2, b: 3 }])
    // A code's own name for a helper is its own.
    expect(await inside('const sum = 2; answer(sum)')).toBe(2)
  })

  it('reads dates as the rest of Otty does', async () => {
    const cells = ['2026-01-04', '2026/3', '4/1/2026', '1/13/2026', '31.12.2025', 'Jan 2026', '2026 March', '4 Feb 2026', 'February 4, 2026', '30/2/2026', 'soon', '']
    const iso = (d: ReturnType<typeof toDate>) => d && `${d[0]}-${String(d[1]).padStart(2, '0')}-${String(d[2]).padStart(2, '0')}`
    expect(await inside(`answer(${JSON.stringify(cells)}.map(dateOf))`)).toEqual(cells.map((c) => iso(toDate(c))))
  })

  it('cuts a long result with a count', () => {
    const short = shortResult(Array.from({ length: 2000 }, (_, i) => ({ row: i })))
    expect(short.length).toBeLessThanOrEqual(8000)
    expect(short).toMatch(/\d+ more rows/)
    expect(shortResult('x'.repeat(20_000)).length).toBeLessThanOrEqual(8000)
  })

  it('copies no cell a spreadsheet would run', () => {
    const rows: Json = [{ name: '=HYPERLINK("http://x")', n: -2, note: '@a,b' }]
    expect(copyOf(rows)).toBe('name,n,note\n"\'=HYPERLINK(""http://x"")",-2,"\'@a,b"')
  })
})
