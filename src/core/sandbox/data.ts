import { t } from '../../shared/i18n'
import { toNumber, type Table } from '../../shared/table'
import type { Worked } from '../../shared/types'
import { text, type ToolOutcome } from '../tools/types'
import { runSealed } from './host'
import { DATA_PRELUDE } from './prelude'
import type { Json } from './types'

// Questions over the user's own table (D-119): the model writes a few lines of code, and they run sealed off, over
// the tables of this chat that it named and nothing else.

const MAX_CODE = 20_000
const MAX_RESULT = 8_000
/** Runs that may fail in one answer before Otty stops trying. */
const MAX_FAILURES = 3

/** Rows as objects. A column is numbers when every filled cell in it is one. */
function sheet(table: Table): Json {
  const columns = table.columns.map((c, i) => (table.columns.indexOf(c) === i ? c : `${c} (${i + 1})`))
  const numeric = columns.map((_, i) => table.rows.some((r) => r[i].trim()) && table.rows.every((r) => !r[i].trim() || toNumber(r[i]) !== null))
  return {
    columns,
    rows: table.rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, numeric[i] ? toNumber(r[i]) : r[i]])))
  }
}

/** The result for the model, at most 8,000 characters. A long list is cut with a count. */
export function shortResult(value: Json): string {
  const all = JSON.stringify(value)
  if (all.length <= MAX_RESULT) return all
  if (Array.isArray(value)) {
    let size = 100
    const kept = value.findIndex((v) => (size += JSON.stringify(v).length + 1) > MAX_RESULT)
    if (kept > 0) return `${JSON.stringify(value.slice(0, kept))}\n(${value.length - kept} more rows aren’t shown. Ask for totals or fewer rows.)`
  }
  return `${all.slice(0, MAX_RESULT - 100)}\n(Cut here. Ask for less.)`
}

const isRow = (v: Json): v is { [key: string]: Json } => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.values(v!).every((c) => c === null || typeof c !== 'object')

/** A CSV cell. One a spreadsheet would run as a formula gets a quote mark first. */
function cell(v: Json): string {
  let s = v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && toNumber(s) === null) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** What tapping the chip copies: CSV for a list of rows, else the value itself. */
export function copyOf(value: Json): string {
  if (Array.isArray(value) && value.length && value.every(isRow)) {
    const rows = value as { [key: string]: Json }[]
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))]
    return [columns, ...rows.map((r) => columns.map((c) => r[c] ?? null))].map((line) => line.map(cell).join(',')).join('\n')
  }
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}

const failed = (result: string): ToolOutcome => ({ result, status: 'error' })

/** `run_data` for one answer. `tables` are this chat's, newest first; `keep` saves what "How this was worked out" shows. */
export function dataRunner(tables: () => Table[], keep: (worked: Worked) => void): (args: Record<string, unknown>) => Promise<ToolOutcome> {
  let failures = 0
  return async (args) => {
    if (failures >= MAX_FAILURES) return failed('This has failed three times, so stop here. Tell the user plainly that you couldn’t work it out.')
    const code = typeof args.code === 'string' ? args.code : ''
    if (!code.trim() || code.length > MAX_CODE) return failed('Send the code, at most 20,000 characters.')
    const all = tables()
    if (!all.length) return failed('There’s no table in this chat that Otty can read. Ask the user to attach the CSV or highlight the table again.')
    const names = Array.isArray(args.tables) ? args.tables.map((n) => String(n).trim().toLowerCase()) : []
    const found = names.map((n) => all.find((table) => table.source.toLowerCase() === n))
    if (!names.length || found.some((f) => !f)) return failed(`Name the tables to read, from these: ${[...new Set(all.map((table) => table.source))].join(', ')}.`)
    const used = found as Table[]
    const out = await runSealed({
      code,
      input: { tables: Object.fromEntries(used.map((table) => [table.source, sheet(table)])) },
      prelude: DATA_PRELUDE,
      after: '__answer()',
      limits: { now: Date.now() }
    })
    if (!out.ok) {
      failures++
      return failed(`The code didn’t work${out.line ? ` (line ${out.line})` : ''}: ${out.message}${out.why === 'time' ? ' It may loop forever.' : ''}`)
    }
    const source = used.map((table) => table.source).join(', ')
    keep({ table: source, explain: text(args, 'explain').replace(/\s+/g, ' ').trim().slice(0, 500), code })
    return {
      result: `Worked out from ${source}:\n${shortResult(out.value)}${out.printed ? `\nPrinted:\n${out.printed.slice(0, 1000)}` : ''}`,
      status: 'done',
      chip: { label: t('Worked it out from {table}', { table: source }), copy: copyOf(out.value) }
    }
  }
}
