import { useEffect, useState } from 'react'
import type { Json, ListItem, Node } from '../../../shared/features/kit'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'

// Otty's own drawing of a feature's page (D-55). The tree was checked in main; everything here is text in Otty's own
// parts, and the only way back is an event's name and a small value.

export type OnEvent = (event: string, value: Json) => void

export function Kit({ node, onEvent }: { node: Node; onEvent: OnEvent }) {
  const kids = (list: Node[]) => list.map((c, i) => <Kit key={`${c.type}-${i}`} node={c} onEvent={onEvent} />)
  switch (node.type) {
    case 'stack':
      return <div className={`kit-stack kit-stack--${node.gap ?? 'normal'} kit-align--${node.align ?? 'stretch'}`}>{kids(node.children)}</div>
    case 'row':
      return <div className={`kit-row kit-align--${node.align ?? 'start'}`}>{kids(node.children)}</div>
    case 'group':
      return (
        <div className="kit-group" role="group" aria-label={node.label}>
          <div className="kit-group__label">{node.label}</div>
          {kids(node.children)}
        </div>
      )
    case 'card':
      return <div className="kit-card">{kids(node.children)}</div>
    case 'text':
      return <p className={`kit-text kit-text--${node.role}`}>{node.text}</p>
    case 'number':
      return (
        <div className="kit-number">
          <span className="kit-number__value">{node.value}</span>
          <span className="kit-number__label">{node.label}</span>
        </div>
      )
    case 'button':
      return (
        <button type="button" className={`btn btn--${node.tone} kit-button`} onClick={() => onEvent(node.event, node.value ?? null)}>
          {node.label}
        </button>
      )
    case 'icon-button':
      return (
        <button type="button" className="icon-btn icon-btn--sm" title={node.label} aria-label={node.label} onClick={() => onEvent(node.event, node.value ?? null)}>
          <Icon name={node.icon} />
        </button>
      )
    case 'field':
      return <Field node={node} onEvent={onEvent} />
    case 'toggle':
      return (
        <label className="kit-toggle">
          <span>{node.label}</span>
          <input type="checkbox" className="switch" checked={node.value} onChange={(e) => onEvent(node.event, e.target.checked)} />
        </label>
      )
    case 'choice':
      return node.options.length <= 4 ? (
        <div className="kit-choice" role="radiogroup" aria-label={node.label}>
          {node.options.map((o) => (
            <button type="button" key={o.value} role="radio" aria-checked={o.value === node.value} className="kit-choice__option" onClick={() => onEvent(node.event, o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      ) : (
        <span className="popup">
          <select aria-label={node.label} value={node.value} onChange={(e) => onEvent(node.event, e.target.value)}>
            {node.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <Icon name="angle-small-down" />
        </span>
      )
    case 'slider':
      return <Slider node={node} onEvent={onEvent} />
    case 'list':
      return (
        <ul className="kit-list">
          {node.items.map((item, i) => (
            <Item key={`${i}-${item.title}`} item={item} onEvent={onEvent} />
          ))}
        </ul>
      )
    case 'progress':
      return (
        <div className="kit-progress">
          {node.label && <span className="kit-progress__label">{node.label}</span>}
          <progress value={node.value} max={1} aria-label={node.label || t('Progress')} />
        </div>
      )
    case 'ring':
      return <Ring node={node} />
    case 'chart':
      return <Chart node={node} />
    case 'table':
      return (
        <div className="kit-table">
          <table>
            <thead>
              <tr>
                {node.columns.map((c, i) => (
                  <th key={i}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {node.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'countdown':
      return <Countdown node={node} />
    case 'empty':
      return <p className="kit-empty">{node.text}</p>
    case 'divider':
      return <hr className="kit-divider" />
  }
}

type Of<T extends Node['type']> = Extract<Node, { type: T }>

/** Sends its words on Return or on leaving, so typing never runs the feature's code. */
function Field({ node, onEvent }: { node: Of<'field'>; onEvent: OnEvent }) {
  const [draft, setDraft] = useState({ from: node.value, text: node.value })
  if (draft.from !== node.value) setDraft({ from: node.value, text: node.value })
  const send = () => draft.text !== node.value && onEvent(node.event, draft.text)
  return (
    <label className="kit-field">
      <span className="kit-field__label">{node.label}</span>
      <input
        className="field"
        type={node.kind}
        value={draft.text}
        onChange={(e) => setDraft({ from: node.value, text: e.target.value })}
        onBlur={send}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          onEvent(node.event, draft.text)
          setDraft({ from: node.value, text: node.value })
        }}
      />
    </label>
  )
}

function Slider({ node, onEvent }: { node: Of<'slider'>; onEvent: OnEvent }) {
  const [draft, setDraft] = useState({ from: node.value, at: node.value })
  if (draft.from !== node.value) setDraft({ from: node.value, at: node.value })
  const send = () => draft.at !== node.value && onEvent(node.event, draft.at)
  return (
    <label className="kit-field">
      <span className="kit-field__label">
        {node.label} <b>{draft.at}</b>
      </span>
      <input
        type="range"
        min={node.min}
        max={node.max}
        step={node.step}
        value={draft.at}
        onChange={(e) => setDraft({ from: node.value, at: Number(e.target.value) })}
        onPointerUp={send}
        onKeyUp={send}
        onBlur={send}
      />
    </label>
  )
}

function Item({ item, onEvent }: { item: ListItem; onEvent: OnEvent }) {
  const press = () => item.event && onEvent(item.event, item.value ?? null)
  const words = (
    <>
      <span className="kit-list__words">
        <span className="kit-list__title">{item.title}</span>
        {item.sub && <span className="kit-list__sub">{item.sub}</span>}
      </span>
      {item.trailing !== undefined && <span className="kit-list__trailing">{item.trailing}</span>}
    </>
  )
  return (
    <li className={`kit-list__item${item.checked ? ' kit-list__item--done' : ''}`}>
      {item.checked !== undefined && <input type="checkbox" className="check" checked={item.checked} disabled={!item.event} aria-label={item.title} onChange={press} />}
      {item.event && item.checked === undefined ? (
        <button type="button" className="kit-list__row" onClick={press}>
          {words}
        </button>
      ) : (
        <span className="kit-list__row">{words}</span>
      )}
    </li>
  )
}

/** The time, again each second while there's something left to count. */
function useTick(until: number | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until === undefined || until <= Date.now()) return
    const timer = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= until) clearInterval(timer)
    }, 1000)
    // At once too, so a timer just started doesn't count from when the page opened.
    const first = setTimeout(() => setNow(Date.now()))
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [until])
  return now
}

export function clockLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`
}

function Countdown({ node }: { node: Of<'countdown'> }) {
  const now = useTick(node.until)
  return (
    <div className="kit-number">
      <span className="kit-number__value">{clockLeft(node.until - now)}</span>
      <span className="kit-number__label">{node.label}</span>
    </div>
  )
}

const R = 54
const AROUND = 2 * Math.PI * R

function Ring({ node }: { node: Of<'ring'> }) {
  const now = useTick(node.until)
  const left = node.until === undefined ? 0 : Math.max(0, node.until - now)
  const value = node.until === undefined ? node.value : Math.min(1, left / (node.seconds! * 1000))
  const words = node.until === undefined ? node.label : clockLeft(left)
  return (
    <div className="kit-ring" role="img" aria-label={[words, node.until === undefined ? '' : node.label].filter(Boolean).join(' ')}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="kit-ring__track" cx="60" cy="60" r={R} />
        <circle className="kit-ring__fill" cx="60" cy="60" r={R} strokeDasharray={AROUND} strokeDashoffset={AROUND * (1 - value)} />
      </svg>
      <span className="kit-ring__words">
        <span className="kit-ring__value">{words}</span>
        {node.until !== undefined && node.label && <span className="kit-number__label">{node.label}</span>}
      </span>
    </div>
  )
}

const quoted = (s: string) => `"${s.replace(/["\\`#;%{}<>]/g, ' ').trim() || ' '}"`

/** The same drawing a chart in an answer gets, from labels and numbers only. */
export function chartCode(node: Of<'chart'>): string {
  if (node.chart === 'pie') return ['pie showData', `  title ${quoted(node.title)}`, ...node.labels.map((l, i) => `  ${quoted(l)} : ${Math.max(0, node.series[i])}`)].join('\n')
  return ['xychart-beta', `  title ${quoted(node.title)}`, `  x-axis [${node.labels.map(quoted).join(', ')}]`, `  y-axis ${Math.min(0, ...node.series)} --> ${Math.max(1, ...node.series)}`, `  ${node.chart} [${node.series.join(', ')}]`].join('\n')
}

function Chart({ node }: { node: Of<'chart'> }) {
  const code = chartCode(node)
  const [url, setUrl] = useState('')
  useEffect(() => {
    let live = true
    // Loaded when first needed, like every drawing.
    if (node.labels.length) void import('../draw/render').then(({ draw }) => draw('mermaid', code)).then((d) => live && d.kind === 'picture' && setUrl(d.dataUrl), () => {})
    return () => {
      live = false
    }
  }, [code, node.labels.length])
  if (!url) return null
  return <img className="kit-chart" src={url} alt={`${node.title}: ${node.labels.map((l, i) => `${l} ${node.series[i]}`).join(', ')}`} />
}
