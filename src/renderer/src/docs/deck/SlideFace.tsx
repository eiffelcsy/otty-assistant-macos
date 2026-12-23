import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { boxesOf, CAPS, fitOf, SERIES_COLOURS, SIZES, THEMES, type ChartData, type DeckSlide, type DeckTheme, type Field } from '../../../../shared/docs/deck'
import { wordDiff } from '../../../../shared/diff'
import { t } from '../../../../shared/i18n'
import { inline } from '../../../../shared/slides'

// One slide at its own size, 1280×720 (D-118b). The same component draws the editor, the thumbnails, Present and
// the PDF, so they can't differ. Its CSS is `slideCss.ts`; every word is escaped before it becomes HTML.

export type LineField = 'body' | 'left' | 'right'

export interface SlideEdit {
  title: (value: string) => void
  sub: (value: string) => void
  lines: (field: LineField, lines: string[]) => void
  cell: (row: number, column: number, value: string) => void
}

/** The line to put the caret in once it's drawn, as `body:2`. */
export type Caret = RefObject<string | null>

const esc = (s: string): string => inline(s).replace(/<\/?(strong|em|code)>/g, '')

/** What Otty would change in a line, old words struck. */
const bare = (s: string): string => s.replace(/\*\*|`|\*(?=\S)|(?<=\S)\*/g, '')
const marked = (was: string, now: string): string =>
  (wordDiff((was = bare(was)), (now = bare(now))) ?? [{ kind: 'removed' as const, text: was }, { kind: 'added' as const, text: now }])
    .map((p) => (p.kind === 'same' ? esc(p.text) : p.kind === 'added' ? `<ins>${esc(p.text)}</ins>` : `<del>${esc(p.text)}</del>`))
    .join('')

interface WordsProps {
  value: string
  was?: string
  label?: string
  prompt?: string
  className?: string
  onChange?: (value: string) => void
  onKey?: (e: KeyboardEvent<HTMLElement>) => void
  caretRef?: Caret
  at?: string
}

/** A piece of text, edited where it is. The element is left alone while it's being typed in, so the caret never jumps. */
function Words({ value, was, label, prompt, className = '', onChange, onKey, caretRef, at }: WordsProps) {
  const ref = useRef<HTMLDivElement>(null)
  const html = was !== undefined && was !== value ? marked(was, value) : inline(value)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (document.activeElement !== el) el.innerHTML = html
    else if (el.textContent !== value) el.textContent = value
  }, [html, value])
  useEffect(() => {
    if (!caretRef || caretRef.current !== at || !ref.current) return
    caretRef.current = null
    ref.current.focus()
  })
  if (!onChange) return <div className={`oslide__words ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
  const end = (el: HTMLElement) => {
    window.getSelection()?.selectAllChildren(el)
    window.getSelection()?.collapseToEnd()
  }
  return (
    <div
      ref={ref}
      className={`oslide__words oslide__words--edit ${className}`}
      role="textbox"
      aria-label={label}
      tabIndex={0}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck
      data-prompt={prompt}
      onFocus={(e) => {
        const el = e.currentTarget
        // Marks like ** show only while the words are being changed.
        if (el.textContent !== value) {
          el.textContent = value
          end(el)
        } else
          requestAnimationFrame(() => {
            // Focus from a script brings no caret. Only while still here: selecting would pull focus back.
            if (document.activeElement === el && !el.contains(window.getSelection()?.anchorNode ?? null)) end(el)
          })
      }}
      onBlur={(e) => (e.currentTarget.innerHTML = inline(e.currentTarget.textContent ?? ''))}
      onInput={(e) => {
        const el = e.currentTarget
        const text = (el.textContent ?? '').replace(/\n/g, ' ')
        if (text.length > CAPS.chars) {
          el.textContent = text.slice(0, CAPS.chars)
          end(el)
        }
        onChange(text.slice(0, CAPS.chars))
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          e.stopPropagation()
          return e.currentTarget.blur()
        }
        if (e.metaKey) return
        e.stopPropagation()
        onKey?.(e)
        if (e.key === 'Enter') e.preventDefault()
      }}
    />
  )
}

function Lines({ field, lines, was, edit, caretRef, bullets }: { field: LineField; lines: string[]; was?: string[]; edit?: SlideEdit; caretRef: Caret; bullets: boolean }) {
  const shown = edit ? (lines.length ? lines : ['']) : lines
  const put = (next: string[], at?: number) => {
    if (at !== undefined) caretRef.current = `${field}:${at}`
    edit!.lines(field, next)
  }
  return (
    <div className={bullets ? 'oslide__list' : undefined}>
      {shown.map((line, i) => {
        const indent = line.startsWith('  ') ? '  ' : ''
        const words = line.slice(indent.length)
        const set = (value: string) => shown.map((l, k) => (k === i ? value : l))
        const key = (e: KeyboardEvent<HTMLElement>) => {
          if (e.key === 'Enter') {
            if (shown.length < CAPS.lines) put([...shown.slice(0, i + 1), indent, ...shown.slice(i + 1)], i + 1)
          } else if (e.key === 'Backspace' && !words && shown.length > 1) {
            e.preventDefault()
            put(shown.filter((_, k) => k !== i), Math.max(0, i - 1))
          } else if (bullets && e.key === 'Tab' && !e.shiftKey && !indent) {
            e.preventDefault()
            put(set(`  ${words}`))
          } else if (bullets && e.key === 'Tab' && e.shiftKey && indent) {
            e.preventDefault()
            put(set(words))
          }
        }
        const old = was?.[i]?.replace(/^ {2}/, '')
        return (
          <div key={i} className={`oslide__line${indent ? ' oslide__line--in' : ''}`}>
            <Words value={words} was={was ? (old ?? '') : undefined} label={t('Line {n}', { n: i + 1 })} prompt={t('A point')} onChange={edit && ((v) => put(set(indent + v)))} onKey={key} caretRef={caretRef} at={`${field}:${i}`} />
          </div>
        )
      })}
      {was?.slice(shown.length).map((gone, i) => (
        <div key={`gone${i}`} className="oslide__line">
          <div className="oslide__words">
            <del>{gone.trim()}</del>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Bars, lines or a pie from the numbers, in plain SVG. */
function Chart({ chart, w, h }: { chart: ChartData; w: number; h: number }) {
  const { labels, series, type } = chart
  const colour = (i: number) => SERIES_COLOURS[i % SERIES_COLOURS.length]
  const num = (v: number) => v.toLocaleString('en')
  if (type === 'pie') {
    const values = series[0].values.map((v) => Math.max(0, v))
    const total = values.reduce((a, b) => a + b, 0) || 1
    const r = h / 2 - 8
    const before = values.map((_, i) => values.slice(0, i).reduce((a, b) => a + b, 0))
    const point = (share: number) => `${h / 2 + r * Math.sin(share * 2 * Math.PI)},${h / 2 - r * Math.cos(share * 2 * Math.PI)}`
    return (
      <svg width={w} height={h} className="oslide__chart" role="img" aria-label={labels.map((l, i) => `${l} ${num(values[i])}`).join(', ')}>
        {values.map((v, i) => {
          const from = before[i] / total
          const to = (before[i] + v) / total
          if (v === total) return <circle key={i} cx={h / 2} cy={h / 2} r={r} fill={colour(i)} />
          return <path key={i} d={`M${h / 2},${h / 2} L${point(from)} A${r},${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${point(to)} Z`} fill={colour(i)} />
        })}
        {labels.slice(0, 12).map((l, i) => (
          <g key={i} transform={`translate(${h + 48},${24 + i * 36})`}>
            <rect width="18" height="18" y="-15" rx="4" fill={colour(i)} />
            <text x="30">{`${l} · ${num(values[i])}`}</text>
          </g>
        ))}
      </svg>
    )
  }
  const all = series.flatMap((s) => s.values)
  const lo = Math.min(0, ...all)
  const hi = Math.max(0, ...all) || 1
  const legend = series.length > 1 ? 40 : 0
  const top = 28
  const base = h - 36 - legend
  const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - top)
  const slot = w / labels.length
  const bar = Math.min(96, (slot * 0.7) / series.length)
  return (
    <svg width={w} height={h} className="oslide__chart" role="img" aria-label={labels.map((l, i) => `${l} ${series.map((s) => num(s.values[i])).join(' ')}`).join(', ')}>
      <line x1="0" x2={w} y1={y(0)} y2={y(0)} className="oslide__axis" />
      {series.map((s, k) =>
        type === 'line' ? (
          <polyline key={k} fill="none" stroke={colour(k)} strokeWidth="5" strokeLinejoin="round" points={s.values.map((v, i) => `${slot * (i + 0.5)},${y(v)}`).join(' ')} />
        ) : (
          s.values.map((v, i) => <rect key={`${k}:${i}`} x={slot * (i + 0.5) - (bar * series.length) / 2 + bar * k} y={Math.min(y(v), y(0))} width={bar - 4} height={Math.abs(y(v) - y(0))} rx="4" fill={colour(k)} />)
        )
      )}
      {labels.map((l, i) => (
        <g key={i} textAnchor="middle">
          <text x={slot * (i + 0.5)} y={base + 28}>
            {l.length > slot / 10 ? `${l.slice(0, Math.max(1, Math.floor(slot / 10) - 1))}…` : l}
          </text>
          {series.length === 1 && labels.length <= 12 && (
            <text x={slot * (i + 0.5)} y={Math.min(y(series[0].values[i]), y(0)) - 8}>
              {num(series[0].values[i])}
            </text>
          )}
        </g>
      ))}
      {legend > 0 &&
        series.map((s, i) => (
          <g key={i} transform={`translate(${i * 200},${h - 8})`}>
            <rect width="18" height="18" y="-15" rx="4" fill={colour(i)} />
            <text x="28">{s.name}</text>
          </g>
        ))}
    </svg>
  )
}

interface Props {
  slide: DeckSlide
  theme: DeckTheme
  /** The slide's drawing as a `data:` picture; null when it's gone from the Pouch, absent while it's drawn. */
  picture?: string | null
  edit?: SlideEdit
  /** The slide as it was, when Otty suggests changing it. */
  was?: DeckSlide
}

export function SlideFace({ slide, theme, picture, edit, was }: Props) {
  const caretRef = useRef<string | null>(null)
  const boxes = boxesOf(slide.layout)
  const size = SIZES[fitOf(slide).step]
  const c = THEMES[theme]
  const big = slide.layout === 'title' || slide.layout === 'section'
  const quote = slide.layout === 'quote'
  const place = (field: Field, style: CSSProperties, children: ReactNode) => {
    const b = boxes[field]
    return (
      b && (
        <div key={field} className={`oslide__box oslide__${field}`} style={{ left: b.x, top: b.y, width: b.w, height: b.h, ...style }}>
          {children}
        </div>
      )
    )
  }
  const colours = { '--os-bg': c.bg, '--os-bg2': c.bg2, '--os-text': c.text, '--os-heading': c.heading, '--os-muted': c.muted, '--os-accent': c.accent, '--os-line': c.line } as CSSProperties
  const lines = (field: LineField) => (
    <Lines field={field} lines={slide[field] ?? []} was={was && (was[field] ?? [])} edit={edit} caretRef={caretRef} bullets={!quote} />
  )
  return (
    <div className={`oslide oslide--${slide.layout}`} style={colours}>
      {place(
        'title',
        { fontSize: big ? size.big : size.title, lineHeight: `${big ? size.bigLine : size.titleLine}px` },
        <Words value={slide.title} was={was?.title} label={t('Title')} prompt={t('Title')} onChange={edit?.title} />
      )}
      {place(
        'sub',
        { fontSize: size.body, lineHeight: `${size.bodyLine}px` },
        <Words value={slide.sub ?? ''} was={was && (was.sub ?? '')} label={t('Subtitle')} prompt={quote ? t('Who said it') : t('A line under it')} onChange={edit?.sub} />
      )}
      {(['body', 'left', 'right'] as const).map((f) => place(f, { fontSize: quote ? size.quote : size.body, lineHeight: `${quote ? size.quoteLine : size.bodyLine}px` }, lines(f)))}
      {place(
        'main',
        { fontSize: Math.min(size.body, 22) },
        slide.layout === 'chart' ? (
          slide.chart ? <Chart chart={slide.chart} w={boxes.main!.w} h={boxes.main!.h} /> : <div className="oslide__empty">{t('Ask Otty to chart a table')}</div>
        ) : slide.layout === 'table' && slide.table ? (
          <table className="oslide__table">
            <thead>
              <tr>
                {slide.table.columns.map((col, i) => (
                  <th key={i}>
                    <Words value={col} was={was?.table && (was.table.columns[i] ?? '')} label={t('Row {row}, column {column}', { row: 1, column: i + 1 })} onChange={edit && ((v) => edit.cell(-1, i, v))} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slide.table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i}>
                      <Words value={cell} was={was?.table && (was.table.rows[r]?.[i] ?? '')} label={t('Row {row}, column {column}', { row: r + 2, column: i + 1 })} onChange={edit && ((v) => edit.cell(r, i, v))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : slide.layout === 'picture' ? (
          picture ? <img className="oslide__picture" src={picture} alt="" draggable={false} /> : <div className="oslide__empty">{picture === null ? t('This picture isn’t in your Pouch any more') : slide.picture ? '' : t('Add a picture from your Pouch')}</div>
        ) : null
      )}
    </div>
  )
}
