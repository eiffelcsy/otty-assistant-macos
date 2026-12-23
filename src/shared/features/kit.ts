// Your features (D-55): what a feature may say about itself, and the only things it can draw. A feature returns a tree
// of these as JSON and Otty draws it: no HTML, CSS or script of a feature ever reaches a window. Everything here is
// checked in code, whatever the feature or the model meant.

export const USES = ['storage', 'timer', 'notify', 'ask', 'calendar', 'home'] as const
export type Use = (typeof USES)[number]

export const FEATURE_ICONS = [
  'apps', 'alarm-clock', 'bell', 'book', 'bookmark', 'brain', 'bulb', 'calendar', 'chart-histogram', 'check', 'checkbox', 'clock', 'coffee', 'dice', 'dumbbell',
  'flame', 'flag', 'gift', 'graduation-cap', 'heart', 'home', 'hourglass-end', 'leaf', 'list', 'moon', 'music', 'palette', 'paw', 'pencil', 'piggy-bank',
  'running', 'shopping-cart', 'star', 'stopwatch', 'sun', 'target', 'trophy', 'utensils', 'water', 'wallet'
] as const

export interface TimerSpec {
  id: string
  /** Every this many minutes. */
  every?: number
  /** Once a day at "HH:MM". */
  at?: string
}

export interface Manifest {
  name: string
  icon: string
  about: string
  uses: Use[]
  timers?: TimerSpec[]
}

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export type Node =
  | { type: 'stack'; gap?: 'small' | 'normal' | 'large'; align?: 'start' | 'center' | 'stretch'; children: Node[] }
  | { type: 'row'; align?: 'start' | 'center' | 'stretch'; children: Node[] }
  | { type: 'group'; label: string; children: Node[] }
  | { type: 'card'; children: Node[] }
  | { type: 'text'; role: 'title' | 'body' | 'small' | 'big'; text: string }
  | { type: 'number'; value: string; label: string }
  | { type: 'button'; label: string; event: string; value?: Json; tone: 'primary' | 'soft' | 'quiet' | 'warn' }
  | { type: 'icon-button'; icon: string; label: string; event: string; value?: Json }
  | { type: 'field'; label: string; value: string; event: string; kind: 'text' | 'number' | 'date' | 'time' }
  | { type: 'toggle'; label: string; value: boolean; event: string }
  | { type: 'choice'; label: string; value: string; event: string; options: { label: string; value: string }[] }
  | { type: 'slider'; label: string; value: number; min: number; max: number; step: number; event: string }
  | { type: 'list'; items: ListItem[] }
  | { type: 'progress'; value: number; label: string }
  | { type: 'ring'; value: number; label: string; until?: number; seconds?: number }
  | { type: 'chart'; chart: 'bar' | 'line' | 'pie'; title: string; labels: string[]; series: number[] }
  | { type: 'table'; columns: string[]; rows: string[][] }
  | { type: 'countdown'; until: number; label: string }
  | { type: 'empty'; text: string }
  | { type: 'divider' }

export interface ListItem {
  title: string
  sub?: string
  trailing?: string
  event?: string
  value?: Json
  checked?: boolean
}

export const MAX_NODES = 500
const MAX_DEPTH = 12

// Controls, and the characters that reorder or hide text: a name can't be made to read as another.
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g
export const plain = (s: string, max: number): string => s.replace(HIDDEN, '').slice(0, max)

const RESERVED = [
  'otty', 'settings', 'home', 'chat', 'chats', 'logbook', 'notebook', 'calendar', 'pouch', 'privacy', 'yourfeatures', 'madeforyou', 'help', 'connections',
  '設定', '首頁', '主頁', '對話', '紀錄', '記錄', '筆記', '日曆', '行事曆', '私隱', '你的功能', '說明'
]

function record(x: unknown, what: string): Record<string, unknown> {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error(`${what} must be an object.`)
  return x as Record<string, unknown>
}

export function cleanManifest(x: unknown): Manifest {
  const m = record(x, 'The manifest')
  const name = typeof m.name === 'string' ? plain(m.name, 100).replace(/\s+/g, ' ').trim() : ''
  if (!name || name.length > 24) throw new Error('name must be 1 to 24 characters.')
  const folded = name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  if (!folded || RESERVED.includes(folded)) throw new Error(`“${name}” is one of Otty’s own names. Pick another.`)
  if (/\p{Script=Latin}/u.test(name) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(name)) throw new Error('name mixes alphabets.')
  const icon = String(m.icon)
  if (!(FEATURE_ICONS as readonly string[]).includes(icon)) throw new Error(`icon must be one of: ${FEATURE_ICONS.join(', ')}.`)
  const about = typeof m.about === 'string' ? plain(m.about, 120).trim() : ''
  const uses = Array.isArray(m.uses) ? m.uses : []
  if (!uses.every((u) => (USES as readonly unknown[]).includes(u))) throw new Error(`uses may only hold: ${USES.join(', ')}.`)
  const used = USES.filter((u) => uses.includes(u))
  // Rule of two: what reads the user's own calendar gets no way to send words out.
  if (used.includes('calendar') && used.includes('ask')) throw new Error('A feature can’t use both calendar and ask.')
  const given = m.timers === undefined ? [] : m.timers
  if (!Array.isArray(given) || given.length > 5) throw new Error('timers must be a list of at most 5.')
  const timers = given.map((raw): TimerSpec => {
    const t = record(raw, 'A timer')
    const id = typeof t.id === 'string' && /^[\w-]{1,40}$/.test(t.id) ? t.id : ''
    if (!id) throw new Error('Each timer needs an id of letters, numbers, - or _.')
    if (typeof t.every === 'number' && Number.isFinite(t.every) && t.every >= 1) return { id, every: Math.round(t.every) }
    if (typeof t.at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.at)) return { id, at: t.at }
    throw new Error('Each timer needs every (minutes, 1 or more) or at ("HH:MM").')
  })
  if (timers.length && !used.includes('timer')) throw new Error('timers need "timer" in uses.')
  return { name, icon, about, uses: used, ...(timers.length ? { timers } : {}) }
}

/** The tree as Otty will draw it, with only the fields it knows. Throws with a reason the builder can act on. */
export function cleanNode(x: unknown): Node {
  let nodes = 0
  const str = (v: unknown, max: number, what: string): string => {
    if (typeof v !== 'string' && typeof v !== 'number') throw new Error(`${what} must be text.`)
    return plain(String(v), max)
  }
  const num = (v: unknown, what: string): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${what} must be a number.`)
    return v
  }
  const one = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => ((options as readonly unknown[]).includes(v) ? (v as T) : fallback)
  const list = (v: unknown, max: number, what: string): unknown[] => {
    if (!Array.isArray(v) || v.length > max) throw new Error(`${what} must be a list of at most ${max}.`)
    return v
  }
  const event = (v: unknown): string => {
    if (typeof v !== 'string' || !/^[\w.:-]{1,40}$/.test(v)) throw new Error('event must be a name of at most 40 letters, numbers, . : - or _.')
    return v
  }
  const value = (v: unknown): { value?: Json } => {
    if (v === undefined) return {}
    const json = JSON.stringify(v)
    if (!json || json.length > 2_000) throw new Error('value must be small JSON.')
    return { value: JSON.parse(json) as Json }
  }
  const walk = (raw: unknown, depth: number): Node => {
    if (++nodes > MAX_NODES) throw new Error(`The view has more than ${MAX_NODES} parts.`)
    if (depth > MAX_DEPTH) throw new Error(`The view is nested more than ${MAX_DEPTH} deep.`)
    const n = record(raw, 'Each part of the view')
    const children = () => list(n.children, MAX_NODES, 'children').filter((c) => c !== null && c !== false).map((c) => walk(c, depth + 1))
    switch (n.type) {
      case 'stack':
        return { type: 'stack', gap: one(n.gap, ['small', 'normal', 'large'], 'normal'), align: one(n.align, ['start', 'center', 'stretch'], 'stretch'), children: children() }
      case 'row':
        return { type: 'row', align: one(n.align, ['start', 'center', 'stretch'], 'start'), children: children() }
      case 'group':
        return { type: 'group', label: str(n.label, 60, 'label'), children: children() }
      case 'card':
        return { type: 'card', children: children() }
      case 'text':
        return { type: 'text', role: one(n.role, ['title', 'body', 'small', 'big'], 'body'), text: str(n.text, 2_000, 'text') }
      case 'number':
        return { type: 'number', value: str(n.value, 20, 'value'), label: str(n.label ?? '', 60, 'label') }
      case 'button':
        return { type: 'button', label: str(n.label, 40, 'label'), event: event(n.event), tone: one(n.tone, ['primary', 'soft', 'quiet', 'warn'], 'soft'), ...value(n.value) }
      case 'icon-button':
        return { type: 'icon-button', icon: one(n.icon, ICON_BUTTONS, 'plus'), label: str(n.label, 40, 'label'), event: event(n.event), ...value(n.value) }
      case 'field':
        return { type: 'field', label: str(n.label, 60, 'label'), value: str(n.value ?? '', 500, 'value'), event: event(n.event), kind: one(n.kind, ['text', 'number', 'date', 'time'], 'text') }
      case 'toggle':
        return { type: 'toggle', label: str(n.label, 80, 'label'), value: n.value === true, event: event(n.event) }
      case 'choice':
        return {
          type: 'choice',
          label: str(n.label, 60, 'label'),
          value: str(n.value ?? '', 40, 'value'),
          event: event(n.event),
          options: list(n.options, 12, 'options').map((o) => {
            const r = record(o, 'An option')
            return { label: str(r.label, 40, 'label'), value: str(r.value, 40, 'value') }
          })
        }
      case 'slider': {
        const min = num(n.min ?? 0, 'min')
        const max = num(n.max ?? 100, 'max')
        return { type: 'slider', label: str(n.label, 60, 'label'), value: num(n.value, 'value'), min, max, step: Math.abs(num(n.step ?? 1, 'step')) || 1, event: event(n.event) }
      }
      case 'list':
        return {
          type: 'list',
          items: list(n.items, 100, 'items').map((i): ListItem => {
            if (++nodes > MAX_NODES) throw new Error(`The view has more than ${MAX_NODES} parts.`)
            const r = record(i, 'A list item')
            return {
              title: str(r.title, 200, 'title'),
              ...(r.sub ? { sub: str(r.sub, 200, 'sub') } : {}),
              ...(r.trailing !== undefined && r.trailing !== null ? { trailing: str(r.trailing, 40, 'trailing') } : {}),
              ...(r.event ? { event: event(r.event) } : {}),
              ...(typeof r.checked === 'boolean' ? { checked: r.checked } : {}),
              ...value(r.value)
            }
          })
        }
      case 'progress':
        return { type: 'progress', value: Math.min(1, Math.max(0, num(n.value, 'value'))), label: str(n.label ?? '', 60, 'label') }
      case 'ring':
        return {
          type: 'ring',
          value: Math.min(1, Math.max(0, num(n.value, 'value'))),
          label: str(n.label ?? '', 40, 'label'),
          ...(typeof n.until === 'number' && Number.isFinite(n.until) ? { until: n.until, seconds: Math.max(1, num(n.seconds, 'seconds')) } : {})
        }
      case 'chart': {
        const labels = list(n.labels, 40, 'labels').map((l) => str(l, 40, 'labels'))
        const series = list(n.series, 40, 'series').map((v) => num(v, 'series'))
        if (labels.length !== series.length) throw new Error('A chart needs one number in series for each label.')
        return { type: 'chart', chart: one(n.chart, ['bar', 'line', 'pie'], 'bar'), title: str(n.title ?? '', 60, 'title'), labels, series }
      }
      case 'table':
        return {
          type: 'table',
          columns: list(n.columns, 6, 'columns').map((c) => str(c, 60, 'columns')),
          rows: list(n.rows, 100, 'rows').map((r) => list(r, 6, 'A row').map((c) => str(c, 200, 'cell')))
        }
      case 'countdown':
        return { type: 'countdown', until: num(n.until, 'until'), label: str(n.label ?? '', 60, 'label') }
      case 'empty':
        return { type: 'empty', text: str(n.text, 200, 'text') }
      case 'divider':
        return { type: 'divider' }
      default:
        throw new Error(`There is no part called “${plain(String(n.type), 30)}”.`)
    }
  }
  return walk(x, 1)
}

export const ICON_BUTTONS = ['plus', 'minus', 'trash', 'edit', 'check', 'cross-small', 'refresh', 'angle-small-left', 'angle-small-right', 'play', 'pause', 'star'] as const

/** Every part of a tree, itself first. */
export function walkNodes(n: Node): Node[] {
  return [n, ...('children' in n ? n.children.flatMap(walkNodes) : [])]
}

/** What the tree can send back: each event with a value like the one a window would send. */
export function eventsIn(tree: Node): { event: string; value: Json }[] {
  return walkNodes(tree).flatMap((n): { event: string; value: Json }[] => {
    switch (n.type) {
      case 'button':
      case 'icon-button':
        return [{ event: n.event, value: n.value ?? null }]
      case 'field':
        return [{ event: n.event, value: n.kind === 'number' ? '3' : n.kind === 'date' ? '2026-01-02' : n.kind === 'time' ? '09:30' : 'Hello' }]
      case 'toggle':
        return [{ event: n.event, value: !n.value }]
      case 'choice':
        return n.options.map((o) => ({ event: n.event, value: o.value }))
      case 'slider':
        return [{ event: n.event, value: n.max }]
      case 'list':
        return n.items.flatMap((i) => (i.event ? [{ event: i.event, value: i.value ?? null }] : []))
      default:
        return []
    }
  })
}

/** The tree in words, for the builder to read what its code draws. */
export function outline(n: Node, depth = 0): string {
  const { type, ...rest } = n as Node & { children?: Node[] }
  const { children, ...own } = rest as { children?: Node[] }
  const line = `${'  '.repeat(depth)}${type} ${Object.keys(own).length ? JSON.stringify(own) : ''}`.trimEnd()
  return [line, ...(children ?? []).map((c) => outline(c, depth + 1))].join('\n')
}
