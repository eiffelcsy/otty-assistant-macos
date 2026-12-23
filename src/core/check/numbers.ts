// Numbers by code (ROADMAP 1.8): sums, percentage changes, unit prices and table totals stated with their parts are
// worked out again. Anything not plainly one of these is left alone, so a clean report stays silent.

export interface Wrong {
  /** The words as written. */
  said: string
  /** What the parts come to. */
  should: string
}

const CUR = '(?:HK\\$|US\\$|NZ\\$|[$£€¥])'
const N = '\\d[\\d,]*(?:\\.\\d+)?'
const UNIT = '(?:\\s?%|\\s?(?!x\\s)[A-Za-z]{1,8}(?![A-Za-z])|[晚天個元人次日年月萬億万])'
const OPERAND = `${CUR}?${N}${UNIT}?`
const OP = '(?:\\s*[+−×*÷]\\s*|\\s+[-x]\\s+)'
const EXPRESSION = new RegExp(`(${OPERAND}(?:${OP}${OPERAND})+)\\s*(=|≈|＝|equals|等於)\\s*((?:about |around )?)(${OPERAND})`, 'g')
const SCALE = /^(?:k|m|bn|million|billion|thousand|萬|億|万)$/i

interface Figure {
  value: number
  decimals: number
  currency: string
  unit: string
}

function figure(s: string): Figure | null {
  const m = new RegExp(`(${CUR})?(${N})(${UNIT})?`).exec(s)
  if (!m) return null
  const digits = m[2].replace(/,/g, '')
  return { value: Number(digits), decimals: digits.split('.')[1]?.length ?? 0, currency: m[1] ?? '', unit: (m[3] ?? '').trim().toLowerCase().replace(/(?<=..)s$/, '') }
}

const said = (value: number, decimals: number, like: Figure) =>
  `${like.currency}${value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: Math.max(decimals, 2) })}${like.unit === '%' ? '%' : ''}`

/** Within half of the last place written, or 2% when it says "about". */
const off = (stated: Figure, real: number, about: boolean) => Math.abs(stated.value - real) > Math.max(0.5 * 10 ** -stated.decimals, about ? Math.abs(real) * 0.02 : 0) + 1e-9

function expression(parts: string, result: Figure, about: boolean): number | null {
  const tokens = parts.split(new RegExp(`(${OP})`)).filter(Boolean)
  const figures = tokens.filter((_, i) => i % 2 === 0).map(figure)
  const ops = tokens.filter((_, i) => i % 2 === 1).map((o) => o.trim())
  if (figures.some((f) => !f || SCALE.test(f.unit)) || SCALE.test(result.unit)) return null
  const all = figures as Figure[]
  const adds = ops.every((o) => o === '+' || o === '-' || o === '−')
  // Adding different things up ("2 hours + 30 minutes") isn't a sum Otty can redo.
  const units = new Set(all.map((f) => f.unit).filter(Boolean))
  if (adds && (units.size > 1 || (units.has('%') && all.some((f) => f.unit !== '%')))) return null
  if (new Set([...all, result].map((f) => f.currency).filter(Boolean)).size > 1) return null
  const worth = (f: Figure) => (!adds && f.unit === '%' ? f.value / 100 : f.value)
  let total = 0
  let sign = 1
  let term = worth(all[0])
  ops.forEach((op, i) => {
    const next = worth(all[i + 1])
    if (op === '×' || op === '*' || op === 'x') term *= next
    else if (op === '÷') term /= next
    else {
      total += sign * term
      sign = op === '+' ? 1 : -1
      term = next
    }
  })
  total += sign * term
  if (!Number.isFinite(total)) return null
  return off(result, total, about) ? total : null
}

function sums(text: string): Wrong[] {
  return [...text.matchAll(EXPRESSION)].flatMap((m) => {
    const before = text.slice(0, m.index).trimEnd().at(-1) ?? ''
    const after = text.slice(m.index + m[0].length)
    // Part of something longer than what was read: leave it.
    if (/[\d+−×*÷=(/-]/.test(before) || new RegExp(`^${OP}\\d`).test(after)) return []
    const result = figure(m[4])!
    const real = expression(m[1], result, m[2] === '≈' || Boolean(m[3]))
    return real === null ? [] : [{ said: m[0].trim(), should: said(real, result.decimals, result) }]
  })
}

const FIG = `${CUR}?${N}`
const UP = 'up|rose|risen|increase[ds]?|rise|grew|grown|升|增'
const DOWN = 'down|fell|fallen|decrease[ds]?|dropped|drops?|fall|跌|降|減'
const WAY = `(${UP}|${DOWN})`
const CHANGES: [RegExp, way: number, pct: number, from: number, to: number][] = [
  [new RegExp(`\\b${WAY}\\b(?: by)?(?: about| around)? (${N})\\s?% from (${FIG}) to (${FIG})`, 'gi'), 1, 2, 3, 4],
  [new RegExp(`\\bfrom (${FIG}) to (${FIG})\\s?[,(]\\s?(?:an? )?${WAY}(?: of| by)?(?: about| around)? (${N})\\s?%`, 'gi'), 3, 4, 1, 2],
  [new RegExp(`由\\s?(${FIG})[^\\d。，]{0,6}?${WAY}[^\\d。，]{0,4}?(?:至|到)\\s?(${FIG})[^\\d。]{0,8}?(${N})\\s?%`, 'g'), 2, 4, 1, 3]
]

function changes(text: string): Wrong[] {
  return CHANGES.flatMap(([re, way, pct, from, to]) =>
    [...text.matchAll(re)].flatMap((m) => {
      const a = figure(m[from])!
      const b = figure(m[to])!
      const p = figure(m[pct])!
      if (!a.value) return []
      const real = ((b.value - a.value) / a.value) * 100
      const down = new RegExp(`^(?:${DOWN})$`, 'i').test(m[way])
      const wrongWay = real !== 0 && real < 0 !== down
      if (!wrongWay && !off(p, Math.abs(real), /about|around|約/.test(m[0]))) return []
      return [{ said: m[0].trim(), should: `${real < 0 ? 'down' : 'up'} ${Number(Math.abs(real).toFixed(1))}%` }]
    })
  )
}

const MONEY = `${CUR}${N}`
const EACH = '\\s?(?:each|apiece|per \\w+)'
const PRICES: [RegExp, count: number, cost: number, unit: number][] = [
  [new RegExp(`\\b(\\d+) (?:[A-Za-z-]+ )?for (${MONEY})[^.\\d$£€¥]{0,30}?(${MONEY})${EACH}`, 'g'), 1, 2, 3],
  [new RegExp(`(${MONEY}) for (\\d+)[^.\\d$£€¥]{0,30}?(${MONEY})${EACH}`, 'g'), 2, 1, 3]
]

function prices(text: string): Wrong[] {
  return PRICES.flatMap(([re, count, cost, unit]) =>
    [...text.matchAll(re)].flatMap((m) => {
      const n = Number(m[count])
      const each = figure(m[unit])!
      const real = figure(m[cost])!.value / n
      return n && off(each, real, /about|around/.test(m[0])) ? [{ said: m[0].trim(), should: said(real, each.decimals, each) }] : []
    })
  )
}

const TOTAL = /^(?:grand )?(?:total|合計|總計|总计|總數)(?![a-z])/i
const CELL = new RegExp(`^(${CUR})?(${N})(\\s?%|\\s?[A-Za-z]{1,8}|[晚天個元人次日])?$`)

function tables(text: string): Wrong[] {
  const blocks = text.match(/^\|.*\|[ \t]*$(?:\n^\|.*\|[ \t]*$)+/gm) ?? []
  return blocks.flatMap((block) => {
    const rows = block.split('\n').map((r) => r.trim().slice(1, -1).split('|').map((c) => c.replace(/\*/g, '').trim()))
    const body = rows.slice(1).filter((r) => !r.every((c) => /^:?-+:?$/.test(c)))
    const totals = body.filter((r) => TOTAL.test(r[0]))
    if (totals.length !== 1 || body.some((r) => /sub-?total|小計/i.test(r[0]))) return []
    const items = body.filter((r) => r !== totals[0])
    if (items.length < 2) return []
    return totals[0].flatMap((cell, col) => {
      const stated = col && CELL.test(cell) ? figure(cell) : null
      if (!stated || stated.unit === '%' || !items.every((r) => CELL.test(r[col] ?? ''))) return []
      const parts = items.map((r) => figure(r[col])!)
      if (new Set([...parts, stated].map((f) => f.currency + f.unit).filter(Boolean)).size > 1) return []
      const real = parts.reduce((n, f) => n + f.value, 0)
      return off(stated, real, false) ? [{ said: `${totals[0][0]} ${cell}`, should: said(real, stated.decimals, stated) }] : []
    })
  })
}

export function wrongNumbers(text: string): Wrong[] {
  // Code isn't a claim; a report's own ```doc block is.
  const plain = text.replace(/```(?!doc\b)\w+[\s\S]*?```/g, '').replace(/\*\*|__/g, '')
  return [...sums(plain), ...changes(plain), ...prices(plain), ...tables(plain)]
}
