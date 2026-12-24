// The words inside kept things (D-121): a Markdown answer's tables as CSV, and back again. Pure.
import { csvRows } from './table'

export interface TextTable {
  csv: string
  /** The answer's text before it, which names it. */
  before: string
  /** Where it starts and ends in the text, in lines. */
  from: number
  to: number
}

const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) =>
      c
        .trim()
        .replace(/\\\|/g, '|')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\*\*|__|`/g, '')
        .replace(/^\*(.*)\*$/, '$1')
    )

const quote = (c: string): string => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)

export const toCsvText = (rows: string[][]): string => rows.map((r) => r.map(quote).join(',')).join('\n')

/** Every table in an answer's own text, not those inside code or document blocks. */
export function tablesOf(markdown: string): TextTable[] {
  const lines = markdown.replace(/^(```|~~~)[\s\S]*?^\1\s*$/gm, (block) => block.replace(/[^\n]/g, '')).split('\n')
  const out: TextTable[] = []
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].includes('|') || !DELIMITER.test(lines[i]) || !lines[i - 1].includes('|')) continue
    let end = i + 1
    while (end < lines.length && lines[end].includes('|')) end++
    const head = cells(lines[i - 1])
    const rows = lines.slice(i + 1, end).map((l) => head.map((_, n) => cells(l)[n] ?? ''))
    out.push({ csv: toCsvText([head, ...rows]), before: lines.slice(0, i - 1).join('\n'), from: i - 1, to: end })
    i = end
  }
  return out
}

export const tableRows = (csv: string): string[][] => csvRows(csv)

/** A kept table as Markdown, for reading it big. */
export function tableMarkdown(csv: string): string {
  const [head = [], ...rows] = csvRows(csv)
  const line = (r: string[]) => `| ${r.map((c) => c.replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n')
}
