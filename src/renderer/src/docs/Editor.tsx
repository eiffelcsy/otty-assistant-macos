import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKey, type MouseEvent as ReactMouse } from 'react'
import type { Change } from '../../../shared/docs/blocks'
import { joinBlocks, splitBlocks } from '../../../shared/docs/blocks'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { DocBlock } from './DocMarkdown'
import { blockType, enter, heading, indent, link, parseTable, toggleCheck, wrap, writeTable, type Edit, type Table } from './edit'

// The block editor (D-118). Each block is drawn as rich text; the one being written in is a text box holding its
// Markdown, set in the same type so nothing moves. Nothing is done with a key while an input method is composing.

const STEPS = 200
/** Typing within this of the last keystroke in a block is one step of Undo. */
const RUN_MS = 500

interface Caret {
  i: number
  from: number
  to: number
  /** Table blocks: the cell. */
  cell?: [number, number]
}

interface Snapshot {
  blocks: string[]
  caret: Caret
}

export const blocksOf = (body: string): string[] => {
  const b = splitBlocks(body)
  return b.length ? b : ['']
}

const composing = (e: ReactKey): boolean => e.nativeEvent.isComposing || e.keyCode === 229

/** What `/` or an empty block can become. */
const kinds = () => [
  { label: t('Heading 1'), start: '# ' },
  { label: t('Heading 2'), start: '## ' },
  { label: t('Heading 3'), start: '### ' },
  { label: t('List'), start: '- ' },
  { label: t('Numbered list'), start: '1. ' },
  { label: t('Checklist'), start: '- [ ] ' },
  { label: t('Quote'), start: '> ' },
  { label: t('Table'), start: '|  |  |\n|---|---|\n|  |  |' },
  { label: t('Divider'), start: '---' }
]

interface Props {
  body: string
  onChange: (body: string) => void
  /** Otty's suggestions, drawn where they are. A changed block waits to be decided before it can be written in. */
  changes?: Change[]
  onDecide?: (ids: string[], keep: boolean) => void
  readOnly?: boolean
  /** The block being written in, for a question about it. */
  onFocusBlock?: (text: string) => void
}

export function Editor({ body, onChange, changes = [], onDecide, readOnly = false, onFocusBlock }: Props) {
  const [blocks, setBlocks] = useState(() => blocksOf(body))
  const [caret, setCaret] = useState<Caret | null>(null)
  /** Bumped when the caret should be put where `caret` says (not on the user's own moves). */
  const [place, setPlace] = useState(0)
  const [all, setAll] = useState(false)
  const [menu, setMenu] = useState<number | null>(null)
  const [sent, setSent] = useState(body)
  const root = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const past = useRef<Snapshot[]>([])
  const future = useRef<Snapshot[]>([])
  const typed = useRef({ i: -1, at: 0 })

  // The text changed somewhere else (Otty's change taken, an earlier version brought back).
  if (body !== sent) {
    setSent(body)
    const next = blocksOf(body)
    setBlocks(next)
    if (caret && (caret.i >= next.length || next[caret.i] !== blocks[caret.i])) setCaret(null)
  }

  const emit = (next: string[]) => {
    const text = joinBlocks(next)
    setBlocks(next)
    setSent(text)
    if (text !== sent) onChange(text)
  }

  const remember = (typing = false) => {
    const i = caret?.i ?? 0
    const now = Date.now()
    const run = typing && typed.current.i === i && now - typed.current.at < RUN_MS
    typed.current = { i: typing ? i : -1, at: now }
    if (run) return
    past.current = [...past.current.slice(1 - STEPS), { blocks, caret: caret ?? { i: 0, from: 0, to: 0 } }]
    future.current = []
  }

  const go = (next: Caret | null) => {
    setCaret(next)
    setMenu(null)
    setPlace((n) => n + 1)
  }

  /** Leaving a block: what was typed into it may be several blocks now, or none. */
  const settle = (list: string[], i: number): string[] => {
    const parts = splitBlocks(list[i] ?? '')
    if (parts.length === 1 && parts[0] === list[i]) return list
    const next = [...list.slice(0, i), ...parts, ...list.slice(i + 1)]
    return next.length ? next : ['']
  }

  /** Moves the caret to block `to`, at `where` within it (negative counts from the end). */
  const move = (list: string[], to: number, where: number | 'end' | { column: number; from: 'top' | 'bottom' }) => {
    let next = list
    let target = to
    if (caret && caret.i !== to && caret.i < list.length) {
      next = settle(list, caret.i)
      if (to > caret.i) target = to + next.length - list.length
    }
    target = Math.max(0, Math.min(target, next.length - 1))
    const text = next[target]
    let from: number
    if (where === 'end') from = text.length
    else if (typeof where === 'number') from = Math.min(where, text.length)
    else {
      const start = where.from === 'top' ? 0 : text.lastIndexOf('\n') + 1
      const end = text.indexOf('\n', start)
      from = Math.min(start + where.column, end < 0 ? text.length : end)
    }
    emit(next)
    const rows = blockType(text) === 'table' ? parseTable(text).rows.length : 0
    const up = typeof where === 'object' && where.from === 'bottom'
    go({ i: target, from, to: from, ...(rows ? { cell: [up || where === 'end' ? rows - 1 : 0, 0] as [number, number] } : {}) })
  }

  const leave = () => {
    if (!caret) return
    const next = settle(blocks, caret.i)
    emit(next.length > 1 ? next.filter((b) => b.trim()) : next)
    go(null)
  }

  const undo = (redo: boolean) => {
    const from = redo ? future : past
    const to = redo ? past : future
    const step = from.current.pop()
    if (!step) return
    to.current.push({ blocks, caret: caret ?? step.caret })
    typed.current = { i: -1, at: 0 }
    setAll(false)
    emit(step.blocks)
    go(step.caret)
  }

  useLayoutEffect(() => {
    if (!caret) return
    const el = caret.cell ? root.current?.querySelector<HTMLInputElement>(`[data-cell="${caret.cell[0]}:${caret.cell[1]}"]`) : area.current
    if (!el) return
    el.focus({ preventScroll: true })
    if (!caret.cell) el.setSelectionRange(caret.from, caret.to)
    el.scrollIntoView?.({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when asked to, never as the user types
  }, [place])

  // The box is as tall as its words.
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = '0'
    el.style.height = `${el.scrollHeight}px`
  })

  const focused = caret ? blocks[caret.i] : undefined
  useEffect(() => {
    if (focused !== undefined) onFocusBlock?.(focused)
  }, [focused, onFocusBlock])

  const change = (i: number, value: string, typing = true) => {
    remember(typing)
    emit(blocks.map((b, k) => (k === i ? value : b)))
  }

  const put = (i: number, edit: Edit) => {
    change(i, edit.text, false)
    go({ i, from: edit.from, to: edit.to })
  }

  const become = (i: number, start: string) => {
    change(i, start, false)
    const table = blockType(start) === 'table'
    go({ i, from: start.length, to: start.length, ...(table ? { cell: [0, 0] as [number, number] } : {}) })
  }

  const onKey = (e: ReactKey<HTMLTextAreaElement>, i: number) => {
    if (composing(e)) return
    const el = e.currentTarget
    const { selectionStart: from, selectionEnd: to, value } = el
    const cmd = e.metaKey || e.ctrlKey
    const stop = () => {
      e.preventDefault()
      e.stopPropagation()
    }
    if (menu !== null) {
      const list = kinds()
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        stop()
        return setMenu((menu + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length)
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        stop()
        return become(i, list[menu].start)
      }
      setMenu(null)
      if (e.key === 'Escape') return stop()
    }
    if (e.key === 'Escape') {
      stop()
      leave()
      // The drawn block takes the focus, so the arrows carry on from here.
      requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-block="${i}"]`)?.focus())
      return
    }
    if (e.key === '/' && !value && !cmd) {
      stop()
      return setMenu(0)
    }
    if (cmd && e.altKey && /^Digit[0-3]$/.test(e.code)) {
      stop()
      const text = heading(value, Number(e.code.slice(5)))
      return put(i, { text, from: text.length, to: text.length })
    }
    if (cmd && !e.altKey) {
      const key = e.key.toLowerCase()
      const mark = key === 'b' && !e.shiftKey ? '**' : key === 'i' && !e.shiftKey ? '*' : key === 'x' && e.shiftKey ? '~~' : null
      if (mark) {
        stop()
        return put(i, wrap(value, from, to, mark))
      }
      if (key === 'k') {
        stop()
        return put(i, link(value, from, to))
      }
      // ⌘A with the block already all selected takes the whole document.
      if (key === 'a' && from === 0 && to === value.length) {
        stop()
        leave()
        setAll(true)
        requestAnimationFrame(() => root.current?.focus())
        return
      }
      return
    }
    if (e.key === 'Tab') {
      const edit = indent(value, from, to, e.shiftKey)
      if (!edit) return
      stop()
      return put(i, edit)
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      stop()
      const made = enter(value, from, to)
      if ('edit' in made) return put(i, made.edit)
      remember()
      const [a, b] = made.split
      // Splitting at the very start leaves an empty block above, ready to write in.
      const next = [...blocks.slice(0, i), a, b, ...blocks.slice(i + 1)]
      if (!a && blockType(value) !== 'p') next.splice(i, 1)
      emit(next)
      return go({ i: next.length > blocks.length ? i + 1 : i, from: 0, to: 0 })
    }
    if (e.key === 'Backspace' && from === 0 && to === 0 && i > 0) {
      stop()
      remember()
      const prev = blocks[i - 1]
      const kind = blockType(prev)
      // A table, a drawing or code isn't run into: an empty block goes, otherwise the caret just moves up.
      if (kind === 'table' || kind === 'code' || kind === 'rule' || prev.startsWith('![')) {
        if (value) return move(blocks, i - 1, 'end')
        const next = blocks.filter((_, k) => k !== i)
        emit(next)
        return go({ i: i - 1, from: prev.length, to: prev.length })
      }
      const next = [...blocks.slice(0, i - 1), prev + value, ...blocks.slice(i + 1)]
      emit(next)
      return go({ i: i - 1, from: prev.length, to: prev.length })
    }
    if (e.key === 'Backspace' && !value && i === 0 && blocks.length > 1) {
      stop()
      remember()
      emit(blocks.slice(1))
      return go({ i: 0, from: 0, to: 0 })
    }
    if (e.shiftKey || from !== to) return
    if (e.key === 'ArrowLeft' && from === 0 && i > 0) {
      stop()
      return move(blocks, i - 1, 'end')
    }
    if (e.key === 'ArrowRight' && from === value.length && i < blocks.length - 1) {
      stop()
      return move(blocks, i + 1, 0)
    }
    const up = e.key === 'ArrowUp'
    if (!up && e.key !== 'ArrowDown') return
    if (up ? i === 0 || value.lastIndexOf('\n', from - 1) >= 0 : i === blocks.length - 1 || value.indexOf('\n', from) >= 0) return
    const column = from - (value.lastIndexOf('\n', from - 1) + 1)
    const cross = () => move(blocks, up ? i - 1 : i + 1, { column, from: up ? 'bottom' : 'top' })
    // A wrapped paragraph has lines of its own: let the key move first, and cross over only from the edge one.
    requestAnimationFrame(() => {
      const now = area.current?.selectionStart
      if (now === from || now === (up ? 0 : value.length)) cross()
    })
  }

  const onDrawnKey = (e: ReactKey<HTMLDivElement>, i: number) => {
    if (e.target !== e.currentTarget || e.metaKey) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      root.current?.querySelector<HTMLElement>(`[data-block="${i + (e.key === 'ArrowDown' ? 1 : -1)}"]`)?.focus()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      move(blocks, i, 'end')
    }
  }

  const open = (e: ReactMouse<HTMLDivElement>, i: number) => {
    const target = e.target as HTMLElement
    const box = target.closest('input.doc-check')
    if (box) {
      e.preventDefault()
      if (readOnly) return
      return change(i, toggleCheck(blocks[i], [...e.currentTarget.querySelectorAll('input.doc-check')].indexOf(box)), false)
    }
    const anchor = target.closest('a')
    if (anchor && (e.metaKey || readOnly)) return void window.otty.openExternal(anchor.href)
    // Buttons inside (a drawing's) do their own thing, and a drag over the words is for copying them.
    if (readOnly || target.closest('button') || window.getSelection()?.toString()) return
    setAll(false)
    const td = target.closest('td, th')
    if (blockType(blocks[i]) === 'table') {
      const row = td?.parentElement as HTMLTableRowElement | null
      const cell: [number, number] = td && row ? [row.rowIndex, (td as HTMLTableCellElement).cellIndex] : [0, 0]
      move(blocks, i, 0)
      return setCaret((c) => c && { ...c, cell })
    }
    move(blocks, i, 'end')
  }

  const onRootKey = (e: ReactKey) => {
    if (composing(e)) return
    const cmd = e.metaKey || e.ctrlKey
    if (cmd && e.key.toLowerCase() === 'z' && !readOnly) {
      e.preventDefault()
      return undo(e.shiftKey)
    }
    if (cmd && e.key.toLowerCase() === 'a' && !caret) {
      e.preventDefault()
      return setAll(true)
    }
    if (!all) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setAll(false)
    } else if ((e.key === 'Backspace' || e.key === 'Delete') && !readOnly) {
      e.preventDefault()
      remember()
      setAll(false)
      emit([''])
      go({ i: 0, from: 0, to: 0 })
    }
  }

  const changeFor = (i: number) => changes.find((c) => c.kind !== 'add' && c.before === blocks[i] && c.at === i) ?? changes.find((c) => c.kind !== 'add' && c.before === blocks[i])
  const addsAt = (i: number) => changes.filter((c) => c.kind === 'add' && (i === blocks.length ? c.at >= i : c.at === i))
  const added = (i: number) => addsAt(i).map((c) => <Suggestion key={c.id} change={c} onDecide={onDecide} />)
  const empty = blocks.length === 1 && !blocks[0]

  return (
    <div
      ref={root}
      className={`doc-editor${all ? ' doc-editor--all' : ''}`}
      tabIndex={-1}
      onKeyDown={onRootKey}
      onCopy={(e) => {
        if (!all) return
        e.preventDefault()
        e.clipboardData.setData('text/plain', joinBlocks(blocks))
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setAll(false)
      }}
    >
      {blocks.map((text, i) => {
        const suggestion = changeFor(i)
        const type = blockType(text)
        return (
          <div key={i} className="doc-slot">
            {added(i)}
            {suggestion ? (
              <Suggestion change={suggestion} onDecide={onDecide} />
            ) : caret?.i === i && !readOnly ? (
              <div className={`doc-block doc-block--edit doc-block--${type}`}>
                {caret.cell && type === 'table' ? (
                  <TableEditor
                    table={parseTable(text)}
                    cell={caret.cell}
                    onCell={(cell) => setCaret({ ...caret, cell })}
                    onWrite={(table, cell, typing) => {
                      change(i, writeTable(table), typing)
                      if (cell) go({ ...caret, cell })
                    }}
                    onLeave={(by) => {
                      if (by === 0) {
                        leave()
                        return void requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-block="${i}"]`)?.focus())
                      }
                      if (by > 0 && i === blocks.length - 1) {
                        emit([...blocks, ''])
                        return go({ i: i + 1, from: 0, to: 0 })
                      }
                      if (i + by >= 0) move(blocks, i + by, { column: 0, from: by < 0 ? 'bottom' : 'top' })
                    }}
                    onBlur={leave}
                  />
                ) : (
                  <textarea
                    ref={area}
                    rows={1}
                    className="doc-input"
                    value={text}
                    spellCheck
                    aria-label={t('Block {n} of {total}', { n: i + 1, total: blocks.length })}
                    placeholder={empty ? t('Write, or ask Otty to start it') : ''}
                    onChange={(e) => change(i, e.target.value)}
                    onSelect={(e) => {
                      const { selectionStart, selectionEnd } = e.currentTarget
                      setCaret((c) => (c && c.i === i ? { ...c, from: selectionStart, to: selectionEnd } : c))
                    }}
                    onKeyDown={(e) => onKey(e, i)}
                    onBlur={(e) => {
                      if (!root.current?.contains(e.relatedTarget)) leave()
                    }}
                  />
                )}
                {menu !== null && (
                  <div className="menu doc-menu" role="listbox" aria-label={t('Turn this into')}>
                    {kinds().map((k, n) => (
                      <button key={k.label} className="menu__item" role="option" aria-selected={n === menu} onMouseDown={(e) => e.preventDefault()} onClick={() => become(i, k.start)}>
                        {k.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`doc-block doc-block--${type}`}
                data-block={i}
                tabIndex={readOnly ? undefined : i === 0 ? 0 : -1}
                onClick={(e) => open(e, i)}
                onKeyDown={(e) => !readOnly && onDrawnKey(e, i)}
              >
                {text ? <DocBlock text={text} /> : <p className="doc-placeholder">{empty && !readOnly ? t('Write, or ask Otty to start it') : ''}</p>}
              </div>
            )}
          </div>
        )
      })}
      {added(blocks.length)}
    </div>
  )
}

/** A change of Otty's where it would be: words struck or added, with Keep and Leave on hover and focus. */
function Suggestion({ change, onDecide }: { change: Change; onDecide?: (ids: string[], keep: boolean) => void }) {
  const text = change.after ?? change.before ?? ''
  const marks = change.kind === 'edit' ? change.words : null
  return (
    <div className={`doc-change doc-change--${change.kind} doc-block--${blockType(text)}`} data-change={change.id} tabIndex={0} role="group" aria-label={change.kind === 'add' ? t('Added by Otty') : change.kind === 'remove' ? t('Removed by Otty') : t('Changed by Otty')}>
      {marks ? (
        <p className="doc-change__words">
          {marks.map((p, i) => {
            // The marks of bold, struck and headings aren't words to read.
            const words = p.text.replace(/\*\*|~~|^#{1,6} /g, '')
            return p.kind === 'same' ? words : p.kind === 'added' ? <ins key={i}>{words}</ins> : <del key={i}>{words}</del>
          })}
        </p>
      ) : (
        <>
          {change.before !== undefined && (
            <del className="doc-change__block">
              <DocBlock text={change.before} />
            </del>
          )}
          {change.after !== undefined && (
            <ins className="doc-change__block">
              <DocBlock text={change.after} />
            </ins>
          )}
        </>
      )}
      {onDecide && (
        <span className="doc-change__actions">
          <button className="icon-btn icon-btn--sm" title={t('Keep this change')} aria-label={t('Keep this change')} onClick={() => onDecide([change.id], true)}>
            <Icon name="check" />
          </button>
          <button className="icon-btn icon-btn--sm" title={t('Leave it as it was')} aria-label={t('Leave it as it was')} onClick={() => onDecide([change.id], false)}>
            <Icon name="cross-small" />
          </button>
        </span>
      )}
    </div>
  )
}

interface TableProps {
  table: Table
  cell: [number, number]
  onCell: (cell: [number, number]) => void
  onWrite: (table: Table, cell: [number, number] | null, typing: boolean) => void
  /** -1 up and out, 1 down and out, 0 done. */
  onLeave: (by: -1 | 0 | 1) => void
  onBlur: () => void
}

/** A table's cells, written in place. Tab moves along; the bar above adds and removes rows and columns. */
function TableEditor({ table, cell, onCell, onWrite, onLeave, onBlur }: TableProps) {
  const [row, col] = cell
  const width = table.rows[0].length
  const set = (r: number, c: number, value: string) => onWrite({ ...table, rows: table.rows.map((line, y) => (y === r ? line.map((v, x) => (x === c ? value : v)) : line)) }, null, true)
  const addRow = () => onWrite({ ...table, rows: [...table.rows.slice(0, row + 1), Array<string>(width).fill(''), ...table.rows.slice(row + 1)] }, [row + 1, col], false)
  const dropRow = () => onWrite({ ...table, rows: table.rows.filter((_, y) => y !== row) }, [Math.max(0, row - 1), col], false)
  const addColumn = () => onWrite({ rows: table.rows.map((l) => [...l.slice(0, col + 1), '', ...l.slice(col + 1)]), align: [...table.align.slice(0, col + 1), '---', ...table.align.slice(col + 1)] }, [row, col + 1], false)
  const dropColumn = () => onWrite({ rows: table.rows.map((l) => l.filter((_, x) => x !== col)), align: table.align.filter((_, x) => x !== col) }, [row, Math.max(0, col - 1)], false)
  const key = (e: ReactKey<HTMLInputElement>, r: number, c: number) => {
    if (composing(e)) return
    const to = (y: number, x: number) => {
      onCell([y, x])
      e.currentTarget.closest('table')?.querySelector<HTMLInputElement>(`[data-cell="${y}:${x}"]`)?.focus()
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onLeave(0)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const n = r * width + c + (e.shiftKey ? -1 : 1)
      if (n < 0) onLeave(-1)
      else if (n >= width * table.rows.length) onLeave(1)
      else to(Math.floor(n / width), n % width)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault()
      const y = r + (e.key === 'ArrowUp' ? -1 : 1)
      if (y < 0 || y >= table.rows.length) onLeave(y < 0 ? -1 : 1)
      else to(y, c)
    }
  }
  const tool = (label: string, icon: string, run: () => void, off = false) => (
    <button className="icon-btn icon-btn--sm" title={label} aria-label={label} disabled={off} onClick={run}>
      <Icon name={icon} />
    </button>
  )
  return (
    <div
      className="doc-table"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onBlur()
      }}
    >
      <div className="doc-table__bar" role="toolbar" aria-label={t('Rows and columns')}>
        {tool(t('Add a row'), 'table-rows', addRow)}
        {tool(t('Remove this row'), 'minus-small', dropRow, row === 0)}
        {tool(t('Add a column'), 'table-columns', addColumn)}
        {tool(t('Remove this column'), 'cross-small', dropColumn, width === 1)}
      </div>
      <div className="md">
        <div className="md-table">
          <table>
            <tbody>
              {table.rows.map((line, r) => (
                <tr key={r}>
                  {line.map((value, c) => {
                    const Cell = r === 0 ? 'th' : 'td'
                    return (
                      <Cell key={c}>
                        <input
                          data-cell={`${r}:${c}`}
                          value={value}
                          size={1}
                          aria-label={t('Row {row}, column {column}', { row: r + 1, column: c + 1 })}
                          onFocus={() => onCell([r, c])}
                          onChange={(e) => set(r, c, e.target.value)}
                          onKeyDown={(e) => key(e, r, c)}
                        />
                      </Cell>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
