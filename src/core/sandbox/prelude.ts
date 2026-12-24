// The helpers `run_data` code gets (D-119), in JavaScript because they run inside the sandbox. Assigned rather than
// declared, so code with its own `const sum` doesn't clash. `dateOf` reads dates as `shared/table.ts` does.

export const DATA_PRELUDE = `(() => {
  const read = (key) => (typeof key === 'function' ? key : (row) => (key === undefined ? row : row[key]))
  const nums = (list, key) => list.map(read(key)).filter((v) => typeof v === 'number' && Number.isFinite(v))
  const sum = (list, key) => nums(list, key).reduce((n, v) => n + v, 0)
  const mean = (list, key) => { const n = nums(list, key); return n.length ? sum(n) / n.length : null }
  const median = (list, key) => {
    const n = nums(list, key).sort((a, b) => a - b)
    if (!n.length) return null
    const mid = n.length >> 1
    return n.length % 2 ? n[mid] : (n[mid - 1] + n[mid]) / 2
  }
  const min = (list, key) => nums(list, key).reduce((a, v) => (a === null || v < a ? v : a), null)
  const max = (list, key) => nums(list, key).reduce((a, v) => (a === null || v > a ? v : a), null)
  const count = (list, key) => (key === undefined ? list.length : list.map(read(key)).filter((v) => v !== null && v !== undefined && v !== '').length)
  const groupBy = (list, key) => {
    const groups = new Map()
    for (const row of list) {
      const k = String(read(key)(row) ?? '')
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(row)
    }
    return Object.fromEntries(groups)
  }
  const sortBy = (list, key, order) => {
    const of = read(key), way = order === 'desc' ? -1 : 1
    return [...list].sort((a, b) => {
      const x = of(a), y = of(b)
      if (x === y) return 0
      if (x === null || x === undefined) return 1
      if (y === null || y === undefined) return -1
      return (x < y ? -1 : 1) * way
    })
  }
  const pivot = (list, rowKey, colKey, valueKey, how) =>
    Object.entries(groupBy(list, rowKey)).map(([label, rows]) => ({
      [typeof rowKey === 'string' ? rowKey : 'row']: label,
      ...Object.fromEntries(Object.entries(groupBy(rows, colKey)).map(([col, cells]) => [col, valueKey === undefined ? cells.length : (how || sum)(cells, valueKey)]))
    }))
  const round = (n, places = 2) => (typeof n === 'number' ? Number(Math.round(Number(n + 'e' + places)) + 'e-' + places) : n)
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const two = (n) => String(n).padStart(2, '0')
  const day = (y, m, d) => (y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate() ? y + '-' + two(m) + '-' + two(d) : null)
  const month = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1
  const dateOf = (cell) => {
    const s = String(cell ?? '').trim()
    let m
    if ((m = /^(\\d{4})[-/.](\\d{1,2})(?:[-/.](\\d{1,2}))?(?:[T\\s].*)?$/.exec(s))) return day(+m[1], +m[2], m[3] ? +m[3] : 1)
    if ((m = /^(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})$/.exec(s))) return day(+m[3], +m[2], +m[1]) ?? day(+m[3], +m[1], +m[2])
    if ((m = /^([A-Za-z]{3})[a-z]*\\.?\\s+(\\d{4})$/.exec(s))) return day(+m[2], month(m[1]), 1)
    if ((m = /^(\\d{4})\\s+([A-Za-z]{3})[a-z]*$/.exec(s))) return day(+m[1], month(m[2]), 1)
    if ((m = /^(\\d{1,2})\\s+([A-Za-z]{3})[a-z]*\\.?\\s+(\\d{4})$/.exec(s))) return day(+m[3], month(m[2]), +m[1])
    if ((m = /^([A-Za-z]{3})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$/.exec(s))) return day(+m[3], month(m[1]), +m[2])
    return null
  }
  const monthOf = (cell) => dateOf(cell)?.slice(0, 7) ?? null
  const join = (left, right, key, rightKey = key) => {
    const index = groupBy(right, rightKey)
    return left.flatMap((l) => (Object.prototype.hasOwnProperty.call(index, String(l[key] ?? '')) ? index[String(l[key] ?? '')].map((r) => ({ ...r, ...l })) : []))
  }
  let answered = false, value
  const answer = (v) => { answered = true; value = v }
  Object.assign(globalThis, { sum, mean, median, min, max, count, groupBy, sortBy, pivot, round, dateOf, monthOf, join, answer })
  globalThis.__answer = () => { if (!answered) throw new Error('The code has to end by calling answer(value).'); return value }
})()`
