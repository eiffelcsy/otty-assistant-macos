import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Change } from '../../../shared/docs/blocks'
import { CellError, colName, MAX_COL, MAX_ROW, parseRef, refName, refsIn, supported, type ErrCode, type Value } from '../../../shared/docs/formula'
import {
  addSheet,
  applySheetChanges,
  calculate,
  cellFromInput,
  csvRows,
  display,
  editText,
  extent,
  fill,
  FORMATS,
  parseSheet,
  pasteCells,
  removeSheet,
  renameSheet,
  restructure,
  setCells,
  sortByColumn,
  writeSheet,
  type Cell,
  type Format,
  type Rect,
  type SheetContent
} from '../../../shared/docs/sheet'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { MenuButton } from '../components/MenuButton'

// A sheet's grid (D-118c): only the cells in view are drawn. All typing goes through one text box that sits on the cell
// in hand, so a Chinese input method composes there from the first key.

const ROW = 28
const HEAD = 44
const WIDTH = 104

interface At {
  row: number
  col: number
}
interface Editing {
  text: string
  /** Typed in the formula bar, not in the cell. */
  inBar: boolean
}

/** What was last copied here, so a paste inside Otty keeps formulas and formats. */
let copied: { text: string; cells: (Cell | null)[][]; from: At | null } | null = null

const rectOf = (a: At, b: At): Rect => ({ top: Math.min(a.row, b.row), left: Math.min(a.col, b.col), bottom: Math.max(a.row, b.row), right: Math.max(a.col, b.col) })
const inside = (r: Rect, row: number, col: number): boolean => row >= r.top && row <= r.bottom && col >= r.left && col <= r.right
const clamp = (n: number, max: number): number => Math.max(0, Math.min(max - 1, n))

const formatName = (f: Format): string =>
  ({ general: t('Automatic'), int: t('Whole number'), num2: t('Two decimals'), percent: t('Percent'), money: t('Money'), date: t('Date'), text: t('Plain text') })[f]

const errorLine = (code: ErrCode): string =>
  ({
    '#DIV/0!': t('This divides by zero'),
    '#REF!': t('This points at a cell that isn’t there'),
    '#NAME?': t('Otty doesn’t know a word in this formula'),
    '#VALUE!': t('This needs a number where there are words'),
    '#N/A': t('Nothing was found to match'),
    '#NUM!': t('This number can’t be worked out'),
    '#CIRC!': t('This formula goes round in a circle')
  })[code]

export const flagLine = (n: number): string => (n === 1 ? t('1 number isn’t from your data') : t('{n} numbers aren’t from your data', { n }))

/** Marked numbers among Otty's waiting changes, else in the whole sheet. */
export function flaggedCells(content: SheetContent, changes: Change[] = []): string[] {
  const only = changes.length
    ? new Set(changes.filter((c) => c.id.startsWith('c|')).flatMap((c) => Object.keys(JSON.parse(c.after!) as object).map((ref) => `${c.id.split('|')[1]}!${ref}`)))
    : null
  return content.sheets.flatMap((s) => Object.entries(s.cells).flatMap(([ref, c]) => (c.x && (!only || only.has(`${s.name}!${ref}`)) ? [ref] : [])))
}

interface Props {
  body: string
  onChange: (body: string) => void
  readOnly?: boolean
  changes?: Change[]
  onDecide?: (ids: string[], keep: boolean) => void
  /** The sheet on show, for CSV and Copy. */
  onTab?: (index: number) => void
}

export function SheetView({ body, onChange, readOnly = false, changes = [], onDecide, onTab }: Props) {
  const content = useMemo(() => parseSheet(body), [body])
  const shown = useMemo(() => (changes.length ? parseSheet(applySheetChanges(body, changes, new Set(changes.map((c) => c.id)))) : content), [body, content, changes])
  const calc = useMemo(() => calculate(shown), [shown])
  const before = useMemo(() => (changes.length ? calculate(content) : null), [content, changes])
  const [picked, setTab] = useState(0)
  const tab = Math.min(picked, shown.sheets.length - 1)
  const sheet = shown.sheets[tab]
  // Where the same sheet is in what's saved; a sheet Otty suggests isn't there yet.
  const own = content.sheets.findIndex((s) => s.name === sheet.name)

  const [active, setActive] = useState<At>({ row: 0, col: 0 })
  const [anchor, setAnchor] = useState<At>({ row: 0, col: 0 })
  const [editing, setEditing] = useState<Editing | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [name, setName] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [view, setView] = useState({ top: 0, left: 0, width: 800, height: 600 })
  const [dragWidth, setDragWidth] = useState<{ col: string; px: number } | null>(null)
  const [filling, setFilling] = useState<Rect | null>(null)
  const [hover, setHover] = useState<At | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const past = useRef<string[]>([])
  const future = useRef<string[]>([])
  /** Where the last pointed reference starts in the formula being typed, while a drag extends it. */
  const pointing = useRef<{ start: number; end: number; from: At } | null>(null)

  const sel = rectOf(anchor, active)
  const size = extent(sheet)
  const rows = Math.min(MAX_ROW, Math.max(size.rows + 20, 40, active.row + 2))
  const cols = Math.min(MAX_COL, Math.max(size.cols + 4, 12, active.col + 2))
  const widthOf = (c: number) => (dragWidth?.col === colName(c) ? dragWidth.px : (sheet.widths[colName(c)] ?? WIDTH))
  const lefts: number[] = [HEAD]
  for (let c = 0; c < cols; c++) lefts.push(lefts[c] + widthOf(c))
  const frozen = Boolean(sheet.frozen)
  const narrow = view.width < 640

  useEffect(() => {
    onTab?.(tab)
  }, [tab, onTab])
  useEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const seen = new ResizeObserver(() => el.clientWidth && setView((v) => ({ ...v, width: el.clientWidth, height: el.clientHeight })))
    seen.observe(el)
    return () => seen.disconnect()
  }, [])
  useEffect(() => {
    if (!readOnly) input.current?.focus({ preventScroll: true })
  }, [readOnly])
  useEffect(() => {
    const up = () => (pointing.current = null)
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [])

  /** Brings a cell into view. */
  const reveal = (at: At) => {
    const el = scroller.current
    if (!el) return
    const top = ROW + at.row * ROW
    const head = frozen ? ROW * 2 : ROW
    if (!(frozen && at.row === 0)) {
      if (top - head < el.scrollTop) el.scrollTop = top - head
      else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight
    }
    const left = lefts[at.col] ?? HEAD
    const right = lefts[at.col + 1] ?? left + WIDTH
    if (left - HEAD < el.scrollLeft) el.scrollLeft = left - HEAD
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth
  }
  const go = (to: At, extend = false) => {
    const at = { row: clamp(to.row, MAX_ROW), col: clamp(to.col, MAX_COL) }
    setActive(at)
    if (!extend) setAnchor(at)
    reveal(at)
  }

  const save = (next: SheetContent) => {
    const written = writeSheet(next)
    if (written === writeSheet(content)) return
    past.current = [...past.current.slice(-99), body]
    future.current = []
    onChange(written)
  }
  const step = (from: typeof past, to: typeof past) => {
    const was = from.current.pop()
    if (was === undefined) return
    to.current.push(body)
    onChange(was)
  }
  const editable = !readOnly && own >= 0
  const cellAt = (at: At): Cell | undefined => sheet.cells[refName(at.row, at.col)]
  const shownText = (at: At): string => display(calc.value(tab, at.row, at.col), cellAt(at)?.fmt)

  const start = (text = editText(cellAt(active)), inBar = false) => {
    if (!editable) return
    reveal(active)
    setEditing({ text, inBar })
  }
  const commit = () => {
    if (!editing) return
    setEditing(null)
    const ref = refName(active.row, active.col)
    if (editing.text !== editText(cellAt(active))) save(setCells(content, own, { [ref]: cellFromInput(editing.text, content.sheets[own].cells[ref]) }))
  }
  const eachSelected = (change: (cell: Cell | undefined, ref: string) => Cell | null) => {
    if (!editable) return
    const changes: Record<string, Cell | null> = {}
    for (let r = sel.top; r <= Math.min(sel.bottom, Math.max(size.rows - 1, sel.top)); r++)
      for (let c = sel.left; c <= sel.right; c++) changes[refName(r, c)] = change(content.sheets[own].cells[refName(r, c)], refName(r, c))
    save(setCells(content, own, changes))
  }
  const clear = () => eachSelected((c) => (c?.fmt || c?.b ? { fmt: c.fmt, b: c.b } : null))
  const bold = () => {
    const on = !cellAt(active)?.b
    eachSelected((c) => ({ ...c, b: on ? true : undefined }))
  }
  const format = (fmt: Format) => eachSelected((c) => ({ ...c, fmt: fmt === 'general' ? undefined : fmt }))
  const fillDown = () => editable && sel.bottom > sel.top && save(fill(content, own, { ...sel, bottom: sel.top }, sel))

  const toClipboard = (e: React.ClipboardEvent, cut: boolean) => {
    if (editing) return
    e.preventDefault()
    const bottom = Math.min(sel.bottom, Math.max(size.rows - 1, sel.top))
    const block: (Cell | null)[][] = []
    const words: string[][] = []
    for (let r = sel.top; r <= bottom; r++) {
      block.push([])
      words.push([])
      for (let c = sel.left; c <= sel.right; c++) {
        block.at(-1)!.push(cellAt({ row: r, col: c }) ?? null)
        words.at(-1)!.push(shownText({ row: r, col: c }))
      }
    }
    const text = words.map((line) => line.map((w) => (/[\t\n"]/.test(w) ? `"${w.replace(/"/g, '""')}"` : w)).join('\t')).join('\n')
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    e.clipboardData.setData('text/plain', text)
    e.clipboardData.setData('text/html', `<table>${words.map((line) => `<tr>${line.map((w) => `<td>${esc(w)}</td>`).join('')}</tr>`).join('')}</table>`)
    copied = { text, cells: block, from: cut ? null : { row: sel.top, col: sel.left } }
    if (cut) clear()
  }
  const paste = (e: React.ClipboardEvent) => {
    if (editing) return
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    if (!text || !editable) return
    const mine = copied?.text === text ? copied : null
    let block = mine?.cells ?? csvRows(text, '\t').map((line) => line.map((v) => cellFromInput(v)))
    const from = mine?.from ?? undefined
    // One cell pasted over a selection fills it.
    if (block.length === 1 && block[0].length === 1 && (sel.bottom > sel.top || sel.right > sel.left)) {
      const one = block[0][0]
      save(
        setCells(
          content,
          own,
          Object.fromEntries(
            Array.from({ length: sel.bottom - sel.top + 1 }, (_, r) =>
              Array.from({ length: sel.right - sel.left + 1 }, (_, c) => {
                const next = pasteCells(content, own, { row: sel.top + r, col: sel.left + c }, [[one]], from).sheets[own].cells[refName(sel.top + r, sel.left + c)]
                return [refName(sel.top + r, sel.left + c), next ?? null] as const
              })
            ).flat()
          )
        )
      )
      return
    }
    block = block.slice(0, MAX_ROW)
    save(pasteCells(content, own, { row: sel.top, col: sel.left }, block, from))
    setAnchor({ row: sel.top, col: sel.left })
    setActive({ row: clamp(sel.top + block.length - 1, MAX_ROW), col: clamp(sel.left + Math.max(...block.map((l) => l.length)) - 1, MAX_COL) })
  }

  /** The next filled or empty edge, as ⌘arrows go. */
  const edge = (dr: number, dc: number): At => {
    const filled = (at: At) => Boolean(cellAt(at))
    const within = (at: At) => at.row >= 0 && at.col >= 0 && at.row < rows && at.col < cols
    let at = active
    const next = () => ({ row: at.row + dr, col: at.col + dc })
    const running = filled(at) && within(next()) && filled(next())
    while (within(next())) {
      if (running && !filled(next())) break
      at = next()
      if (!running && filled(at)) break
    }
    return at
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    const done = () => {
      e.preventDefault()
      e.stopPropagation()
    }
    if (editing) {
      if (e.key === 'Enter' && !e.altKey) {
        done()
        commit()
        go({ row: active.row + (e.shiftKey ? -1 : 1), col: active.col })
        input.current?.focus({ preventScroll: true })
      } else if (e.key === 'Tab') {
        done()
        commit()
        go({ row: active.row, col: active.col + (e.shiftKey ? -1 : 1) })
        input.current?.focus({ preventScroll: true })
      } else if (e.key === 'Escape') {
        done()
        setEditing(null)
        input.current?.focus({ preventScroll: true })
      }
      return
    }
    const key = e.key.toLowerCase()
    const arrow = ({ arrowup: [-1, 0], arrowdown: [1, 0], arrowleft: [0, -1], arrowright: [0, 1] } as Record<string, [number, number]>)[key]
    if (arrow) {
      done()
      const [dr, dc] = arrow
      go(e.metaKey ? edge(dr, dc) : { row: active.row + dr, col: active.col + dc }, e.shiftKey)
    } else if (key === 'tab') {
      // Past either end, Tab leaves the grid.
      const col = active.col + (e.shiftKey ? -1 : 1)
      if (col < 0 || col >= cols) return
      done()
      go({ row: active.row, col })
    } else if (key === 'enter' || key === 'f2') {
      done()
      start()
    } else if (key === 'delete' || key === 'backspace') {
      done()
      clear()
    } else if (e.metaKey && key === 'd') {
      done()
      fillDown()
    } else if (e.metaKey && key === 'b') {
      done()
      bold()
    } else if (e.metaKey && key === 'z') {
      done()
      if (readOnly) return
      if (e.shiftKey) step(future, past)
      else step(past, future)
    } else if (e.metaKey && key === 'a') {
      done()
      setAnchor({ row: 0, col: 0 })
      setActive({ row: Math.max(0, size.rows - 1), col: Math.max(0, size.cols - 1) })
    }
  }

  /** While a formula is typed, a clicked cell goes into it. True when it did. */
  const point = (at: At, dragging: boolean): boolean => {
    const box = input.current
    if (!editing || !editing.text.startsWith('=') || !box) return false
    const held = pointing.current
    if (dragging && !held) return false
    const caret = editing.inBar ? editing.text.length : (box.selectionStart ?? editing.text.length)
    const startAt = held ? held.start : caret
    if (!held && !/[=(,+\-*/^&<>:]\s*$/.test(editing.text.slice(0, startAt))) return false
    const from = held?.from ?? at
    const r = rectOf(from, at)
    const ref = r.top === r.bottom && r.left === r.right ? refName(r.top, r.left) : `${refName(r.top, r.left)}:${refName(r.bottom, r.right)}`
    setEditing({ ...editing, text: editing.text.slice(0, startAt) + ref + editing.text.slice(held ? held.end : startAt) })
    pointing.current = { start: startAt, end: startAt + ref.length, from }
    return true
  }

  const down = (e: React.MouseEvent, at: At) => {
    if (e.button !== 0) return
    e.preventDefault()
    setMenu(null)
    if (point(at, false)) return
    commit()
    go(at, e.shiftKey)
    input.current?.focus({ preventScroll: true })
  }
  const over = (e: React.MouseEvent, at: At) => {
    if (changes.length) setHover(at)
    if (e.buttons !== 1) return
    if (pointing.current) point(at, true)
    else if (filling) setFilling(at.row > sel.bottom ? { ...sel, bottom: at.row } : at.col > sel.right ? { ...sel, right: at.col } : sel)
    else if (!editing) go(at, true)
  }
  const startFill = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setFilling(sel)
  }
  const finishFill = () => {
    if (!filling || !editable) return
    setFilling(null)
    if (filling.bottom === sel.bottom && filling.right === sel.right) return
    save(fill(content, own, sel, filling))
    setActive({ row: filling.bottom, col: filling.right })
    setAnchor({ row: filling.top, col: filling.left })
  }
  useEffect(() => {
    if (!filling) return
    window.addEventListener('mouseup', finishFill)
    return () => window.removeEventListener('mouseup', finishFill)
  })

  const resize = (e: React.PointerEvent, c: number) => {
    e.preventDefault()
    e.stopPropagation()
    if (!editable) return
    const from = e.clientX
    const was = widthOf(c)
    const col = colName(c)
    let px = was
    const move = (ev: PointerEvent) => setDragWidth({ col, px: (px = Math.round(Math.max(32, Math.min(600, was + ev.clientX - from)))) })
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDragWidth(null)
      if (px !== was) setWidth(col, px)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const setWidth = (col: string, px: number) => save({ sheets: content.sheets.map((s, i) => (i === own ? { ...s, widths: { ...s.widths, [col]: px } } : s)) })
  const fit = (c: number) => {
    if (!editable) return
    let px = 48
    // Chinese characters take about twice the room of Latin ones.
    for (let r = 0; r < size.rows; r++) px = Math.max(px, Array.from(shownText({ row: r, col: c })).reduce((n, ch) => n + (ch > '⺀' ? 13 : 7.5), 18))
    setWidth(colName(c), Math.round(Math.min(600, px)))
  }

  // The cells in view.
  const firstRow = Math.max(frozen ? 1 : 0, Math.floor(view.top / ROW) - 4)
  const lastRow = Math.min(rows, Math.ceil((view.top + view.height) / ROW) + 4)
  const inView: number[] = []
  for (let c = 0; c < cols; c++) if (lefts[c + 1] >= view.left - WIDTH && lefts[c] <= view.left + view.width + WIDTH) inView.push(c)

  // What Otty suggests changing on this sheet.
  const areas = changes.flatMap((c) => {
    const [kind, on] = c.id.split('|')
    if (kind !== 'c' || on !== sheet.name) return []
    const at = Object.keys(JSON.parse(c.after!) as object).map((ref) => parseRef(ref)!)
    const rect = { top: Math.min(...at.map((p) => p.row)), left: Math.min(...at.map((p) => p.col)), bottom: Math.max(...at.map((p) => p.row)), right: Math.max(...at.map((p) => p.col)) }
    return [{ id: c.id, rect, refs: new Set(at.map((p) => refName(p.row, p.col))) }]
  })
  const changed = new Set(areas.flatMap((a) => [...a.refs]))

  const cell = (r: number, c: number) => {
    const ref = refName(r, c)
    const data = sheet.cells[ref]
    const value: Value = calc.value(tab, r, c)
    const words = display(value, data?.fmt)
    const isChanged = changed.has(ref)
    const old = isChanged && before && own >= 0 ? display(before.value(own, r, c), content.sheets[own].cells[ref]?.fmt) : ''
    const fits = old !== '' && (words.length + old.length) * 7.5 + 24 < widthOf(c)
    const stuck = data?.f && !supported(data.f)
    const title =
      value instanceof CellError
        ? errorLine(value.code)
        : stuck
          ? t('Otty can’t work this formula out, so it keeps the last value.')
          : data?.x
            ? t('This number isn’t from your data')
            : old && !fits
              ? t('Before: {value}', { value: old })
              : undefined
    const classes = [
      'sheet__cell',
      typeof value === 'number' && 'sheet__cell--num',
      value instanceof CellError && 'sheet__cell--error',
      data?.b && 'sheet__cell--bold',
      data?.x && 'sheet__cell--flag',
      isChanged && 'sheet__cell--changed',
      inside(sel, r, c) && (sel.top !== sel.bottom || sel.left !== sel.right) && 'sheet__cell--sel'
    ]
    return (
      <div
        key={ref}
        id={`sheet-${ref}`}
        role="gridcell"
        aria-colindex={c + 1}
        aria-selected={inside(sel, r, c)}
        data-ref={ref}
        className={classes.filter(Boolean).join(' ')}
        style={{ left: lefts[c], top: ROW + r * ROW, width: widthOf(c) }}
        title={title}
        onMouseDown={(e) => down(e, { row: r, col: c })}
        onMouseEnter={(e) => over(e, { row: r, col: c })}
        onDoubleClick={() => start()}
        onContextMenu={(e) => {
          e.preventDefault()
          if (!inside(sel, r, c)) go({ row: r, col: c })
          if (editable) setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        {fits && <del>{old}</del>}
        <span>{words}</span>
      </div>
    )
  }

  const box = (r: Rect, className: string, key?: string, style?: CSSProperties, children?: React.ReactNode) => (
    <div
      key={key}
      className={className}
      style={{ left: lefts[r.left], top: ROW + r.top * ROW, width: (lefts[r.right + 1] ?? lefts[cols]) - lefts[r.left], height: (r.bottom - r.top + 1) * ROW, ...style }}
    >
      {children}
    </div>
  )
  const overlays = (top: boolean) => {
    // With the first row frozen, what starts on it is drawn with it.
    const here = (r: Rect) => (frozen && r.top === 0) === top
    const refs = editing?.text.startsWith('=') ? refsIn(editing.text).filter((x) => (x.sheet ?? sheet.name).toLowerCase() === sheet.name.toLowerCase()) : []
    return (
      <>
        {here(sel) &&
          box(
            sel,
            'sheet__sel',
            'sel',
            undefined,
            editable && !narrow && !editing && <span className="sheet__fill" onMouseDown={startFill} aria-hidden="true" />
          )}
        {filling && here(filling) && box(filling, 'sheet__filling', 'filling')}
        {here(rectOf(active, active)) && box(rectOf(active, active), 'sheet__active', 'active')}
        {refs.map((x, i) => {
          const a = { row: x.a.row ?? 0, col: x.a.col ?? 0 }
          const b = x.b ? { row: x.b.row ?? Math.max(0, size.rows - 1), col: x.b.col ?? Math.max(0, size.cols - 1) } : a
          const r = rectOf(a, b)
          return here(r) && r.right < cols && box(r, `sheet__ref sheet__ref--${(i % 6) + 1}`, `ref${i}`)
        })}
        {areas.map(
          (a) =>
            here(a.rect) &&
            a.rect.right < cols && (
              <div key={a.id}>
                {box(a.rect, 'sheet__change', 'box')}
                <div
                  className={`sheet__change-actions${inside(a.rect, active.row, active.col) || (hover && inside(a.rect, hover.row, hover.col)) ? ' sheet__change-actions--on' : ''}`}
                  role="group" aria-label={t('Changed by Otty')} style={{ left: lefts[a.rect.right + 1] ?? lefts[cols], top: ROW + a.rect.top * ROW }}>
                  <button data-change className="icon-btn icon-btn--sm" title={t('Keep')} aria-label={t('Keep')} onClick={() => onDecide?.([a.id], true)}>
                    <Icon name="check" />
                  </button>
                  <button className="icon-btn icon-btn--sm" title={t('Leave')} aria-label={t('Leave')} onClick={() => onDecide?.([a.id], false)}>
                    <Icon name="cross-small" />
                  </button>
                </div>
              </div>
            )
        )}
        {editable && here(rectOf(active, active)) && (
          <textarea
            ref={input}
            className={`sheet__input${editing && !editing.inBar ? ' sheet__input--on' : ''}`}
            style={{ left: lefts[active.col], top: ROW + active.row * ROW, width: editing ? Math.max(widthOf(active.col), Math.min(360, editing.text.length * 8 + 24)) : widthOf(active.col) }}
            aria-label={t('Cell {ref}', { ref: refName(active.row, active.col) })}
            value={editing && !editing.inBar ? editing.text : ''}
            spellCheck={false}
            rows={1}
            onChange={(e) => (editing && !editing.inBar ? setEditing({ ...editing, text: e.target.value }) : e.target.value && start(e.target.value))}
            onCompositionStart={() => !editing && start('')}
            onKeyDown={onKey}
            onCopy={(e) => toClipboard(e, false)}
            onCut={(e) => toClipboard(e, true)}
            onPaste={paste}
          />
        )}
      </>
    )
  }

  const numbers: number[] = []
  for (let r = sel.top; r <= Math.min(sel.bottom, size.rows - 1); r++)
    for (let c = sel.left; c <= Math.min(sel.right, size.cols - 1); c++) {
      const v = calc.value(tab, r, c)
      if (typeof v === 'number') numbers.push(v)
    }
  const total = numbers.reduce((a, b) => a + b, 0)
  const plain = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 2 })
  const flagged = flaggedCells(shown)

  const jump = (raw: string) => {
    const at = parseRef(raw.trim().toUpperCase())
    setName(null)
    if (!at) return
    go(at)
    input.current?.focus({ preventScroll: true })
  }
  const closeMenu = () => {
    setMenu(null)
    input.current?.focus({ preventScroll: true })
  }
  const span = (axis: 'row' | 'col') => (axis === 'row' ? { at: sel.top, n: sel.bottom - sel.top + 1 } : { at: sel.left, n: sel.right - sel.left + 1 })
  const insert = (axis: 'row' | 'col') => save(restructure(content, own, axis, span(axis).at, span(axis).n))
  const remove = (axis: 'row' | 'col') => save(restructure(content, own, axis, span(axis).at, -span(axis).n))

  return (
    <div className="sheet">
      <div className="sheet__bar">
        <input
          className="sheet__name"
          aria-label={t('Cell name')}
          value={name ?? (sel.top === sel.bottom && sel.left === sel.right ? refName(active.row, active.col) : `${refName(sel.top, sel.left)}:${refName(sel.bottom, sel.right)}`)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setName(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') jump(e.currentTarget.value)
          }}
        />
        <span className="sheet__fx" aria-hidden="true">
          fx
        </span>
        <input
          className="sheet__content"
          aria-label={t('Cell content')}
          readOnly={!editable}
          spellCheck={false}
          value={editing ? editing.text : editText(cellAt(active))}
          onFocus={() => !editing && start(undefined, true)}
          onChange={(e) => setEditing({ text: e.target.value, inBar: true })}
          onBlur={() => editing?.inBar && !pointing.current && commit()}
          onKeyDown={onKey}
        />
      </div>
      <div
        ref={scroller}
        className="sheet__scroll"
        role="grid"
        aria-label={sheet.name}
        aria-rowcount={rows}
        aria-colcount={cols}
        aria-readonly={!editable}
        aria-multiselectable="true"
        tabIndex={editable ? -1 : 0}
        onKeyDown={editable ? undefined : onKey}
        onScroll={(e) => {
          const el = e.currentTarget
          setMenu(null)
          setView((v) => ({ ...v, top: el.scrollTop, left: el.scrollLeft }))
        }}
      >
        <div className="sheet__canvas" style={{ width: lefts[cols], height: ROW + rows * ROW }}>
          <div className="sheet__top" style={{ height: frozen ? ROW * 2 : ROW }}>
            <div className="sheet__corner" />
            {inView.map((c) => (
              <div key={c} role="columnheader" className={`sheet__col${c >= sel.left && c <= sel.right ? ' sheet__col--on' : ''}`} style={{ left: lefts[c], width: widthOf(c) }}>
                {colName(c)}
                {editable && <span className="sheet__grip" onPointerDown={(e) => resize(e, c)} onDoubleClick={() => fit(c)} aria-hidden="true" />}
              </div>
            ))}
            {frozen && (
              <div role="row" aria-rowindex={1} className="sheet__row">
                <div role="rowheader" className={`sheet__num sheet__num--frozen${sel.top === 0 ? ' sheet__num--on' : ''}`} style={{ top: ROW }}>
                  1
                </div>
                {inView.map((c) => cell(0, c))}
              </div>
            )}
            {frozen && overlays(true)}
          </div>
          <div className="sheet__side" style={{ height: rows * ROW - (frozen ? ROW : 0) }}>
            {Array.from({ length: Math.max(0, lastRow - firstRow) }, (_, i) => firstRow + i).map((r) => (
              <div key={r} role="rowheader" className={`sheet__num${r >= sel.top && r <= sel.bottom ? ' sheet__num--on' : ''}`} style={{ top: (r - (frozen ? 1 : 0)) * ROW }}>
                {r + 1}
              </div>
            ))}
          </div>
          {Array.from({ length: Math.max(0, lastRow - firstRow) }, (_, i) => firstRow + i).map((r) => (
            <div key={r} role="row" aria-rowindex={r + 1} className="sheet__row">
              {inView.map((c) => cell(r, c))}
            </div>
          ))}
          {overlays(false)}
        </div>
      </div>
      <div className="sheet__foot">
        <div className="sheet__tabs" role="tablist" aria-label={t('Sheets')}>
          {shown.sheets.map((s, i) =>
            renaming && i === tab ? (
              <input
                key="rename"
                className="sheet__rename"
                aria-label={t('Name')}
                defaultValue={s.name}
                autoFocus
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  setRenaming(false)
                  if (e.target.value.trim() && e.target.value !== s.name) save(renameSheet(content, own, e.target.value))
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'Escape') e.currentTarget.value = s.name
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.stopPropagation()
                    e.currentTarget.blur()
                  }
                }}
              />
            ) : (
              <button
                key={s.name}
                role="tab"
                aria-selected={i === tab}
                className={`sheet__tab${i === tab ? ' sheet__tab--on' : ''}${changes.some((c) => c.id.split('|')[1] === s.name) ? ' sheet__tab--changed' : ''}`}
                onClick={() => {
                  commit()
                  setTab(i)
                  go({ row: 0, col: 0 })
                }}
                onDoubleClick={() => editable && setRenaming(true)}
              >
                {s.name}
              </button>
            )
          )}
          {!readOnly && (
            <>
              <button
                className="icon-btn icon-btn--sm"
                title={t('Add a sheet')}
                aria-label={t('Add a sheet')}
                onClick={() => {
                  const next = addSheet(content)
                  save(next)
                  setTab(next.sheets.length - 1)
                  go({ row: 0, col: 0 })
                }}
              >
                <Icon name="plus-small" />
              </button>
              <MenuButton glyph="menu-dots" label={t('This sheet')} className="sheet__tab-menu">
                {(close) => (
                  <>
                    <button className="menu__item" role="menuitem" onClick={() => (close(), setRenaming(true))}>
                      {t('Rename')}
                    </button>
                    {content.sheets.length > 1 && (
                      <button className="menu__item" role="menuitem" onClick={() => (close(), save(removeSheet(content, own)), setTab(0))}>
                        {t('Delete')}
                      </button>
                    )}
                  </>
                )}
              </MenuButton>
            </>
          )}
        </div>
        {flagged.length > 0 && (
          <span className="sheet__flagged" title={flagged.join(', ')}>
            {flagLine(flagged.length)}
          </span>
        )}
        {numbers.length >= 2 && <span className="sheet__sum">{t('Sum {sum} · Average {average} · Count {count}', { sum: plain(total), average: plain(total / numbers.length), count: numbers.length })}</span>}
      </div>
      <div className="sr-only" aria-live="polite">
        {`${refName(active.row, active.col)} ${shownText(active)}`}
      </div>
      {menu && (
        <>
          <div className="sheet__shade" onMouseDown={closeMenu} onContextMenu={(e) => (e.preventDefault(), closeMenu())} />
          <div
            className="menu sheet__menu"
            role="menu"
            style={{ left: Math.min(menu.x, window.innerWidth - 224), top: Math.min(menu.y, Math.max(8, window.innerHeight - 560)) }}
            onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), closeMenu())}
          >
            <button autoFocus className="menu__item" role="menuitem" onClick={() => (closeMenu(), insert('row'))}>
              {t('Insert a row above')}
            </button>
            <button className="menu__item" role="menuitem" onClick={() => (closeMenu(), remove('row'))}>
              {t('Delete the row')}
            </button>
            <button className="menu__item" role="menuitem" onClick={() => (closeMenu(), insert('col'))}>
              {t('Insert a column to the left')}
            </button>
            <button className="menu__item" role="menuitem" onClick={() => (closeMenu(), remove('col'))}>
              {t('Delete the column')}
            </button>
            <button className="menu__item" role="menuitem" onClick={() => (closeMenu(), save(sortByColumn(content, own, active.row, active.col, 1)))}>
              {t('Sort A to Z')}
            </button>
            <button className="menu__item" role="menuitem" onClick={() => (closeMenu(), save(sortByColumn(content, own, active.row, active.col, -1)))}>
              {t('Sort Z to A')}
            </button>
            <button className="menu__item" role="menuitem" onClick={() => (closeMenu(), save({ sheets: content.sheets.map((s, i) => (i === own ? { ...s, frozen: frozen ? undefined : (1 as const) } : s)) }))}>
              {frozen ? t('Unfreeze the first row') : t('Freeze the first row')}
            </button>
            <div className="sheet__menu-head">{t('Format')}</div>
            {FORMATS.map((f) => (
              <button key={f} className="menu__item" role="menuitemradio" aria-checked={(cellAt(active)?.fmt ?? 'general') === f} onClick={() => (closeMenu(), format(f))}>
                {formatName(f)}
                {(cellAt(active)?.fmt ?? 'general') === f && <Icon name="check" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
