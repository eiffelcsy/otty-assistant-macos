import { t } from '../../../shared/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CalendarItem, CalendarRange, EventFields } from '../../../shared/types'
import type { Band } from '../frame/bands'
import { Icon } from '../components/Icon'
import { m } from 'motion/react'
import { glide, T } from '../lib/motion'
import { Days } from './Days'
import { EventCard, type Draft } from './EventCard'
import { Month } from './Month'
import { Week } from './Week'
import { addDays, dayStart, mondayOf, monthOf, monthTitle, rangeTitle } from './time'

// The Calendar screen (D-73, Spec 11): Otty's own week with the connected calendars beside it. The band comes from the
// frame; a compact band shows the list, anything wider the week, and either can switch to the month. Every save and
// removal goes through main.

const OK_MS = 6000
/** D-89: a read slower than this shows the skeleton; a cached or local one never flickers. */
const WAIT_MS = 250
const HOUR_MS = 3_600_000

type Editing = { kind: 'new'; draft: Draft } | { kind: 'item'; item: CalendarItem }
type Pending = { id: string; start: number; end: number }
type Mode = 'week' | 'month'

/** The first day for a band: today on the list, this week's Monday on the grid. */
const anchor = (compact: boolean): number => (compact ? dayStart(Date.now()) : mondayOf(Date.now()))

export function Calendar({ band }: { band: Band }) {
  const compact = band === 'compact'
  const [start, setStart] = useState(() => anchor(compact))
  const [shape, setShape] = useState(compact)
  // A band change moves between the list and the week, which start on different days: go back to the band's own first day.
  if (shape !== compact) {
    setShape(compact)
    setStart(anchor(compact))
  }
  const [mode, setMode] = useState<Mode>('week')
  const [month, setMonth] = useState(() => monthOf(Date.now()))
  const monthly = mode === 'month'
  // oxlint-disable-next-line react/purity -- read on every render on purpose, so today moves on past midnight
  const today = dayStart(Date.now())
  // The month shows six weeks from the Monday on or before its 1st; "today in view" means in the month itself.
  const from = monthly ? mondayOf(month) : start
  const end = addDays(from, monthly ? 42 : 7)
  const todayInView = monthly ? monthOf(today) === month : today >= start && today < end

  const [range, setRange] = useState<CalendarRange | null>(null)
  // D-89: which range `range` holds. When it isn't the one on screen, that one is still being read.
  const [held, setHeld] = useState<string | null>(null)
  const want = `${from}:${end}`
  const [editing, setEditing] = useState<Editing | null>(null)
  const [ok, setOk] = useState<CalendarItem | null>(null)
  const [moveNote, setMoveNote] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const seq = useRef(0)

  const load = useCallback(() => {
    const mine = ++seq.current
    window.otty.calendarRange(from, end).then(
      (r) => {
        if (mine !== seq.current) return
        setRange(r)
        setHeld(`${from}:${end}`)
        setPending(null)
      },
      () => {
        if (mine !== seq.current) return
        setRange({ items: [], note: t('Couldn’t read your calendar. Try again.') })
        setHeld(`${from}:${end}`)
        setPending(null)
      }
    )
  }, [from, end])

  // Behind: what's held is another range (or nothing yet). A reload of the same range (after a save) keeps its events.
  const behind = held !== want
  // The range that has been slow for WAIT_MS; it shows its skeleton only while it's still the one being read.
  const [slow, setSlow] = useState<string | null>(null)
  useEffect(() => {
    if (!behind) return
    const t = setTimeout(() => setSlow(want), WAIT_MS)
    return () => clearTimeout(t)
  }, [behind, want])
  const waiting = behind && slow === want

  useEffect(() => {
    load()
  }, [load])

  // The Deleted line fades away after OK_MS.
  useEffect(() => {
    if (!ok) return
    const t = setTimeout(() => setOk(null), OK_MS)
    return () => clearTimeout(t)
  }, [ok])

  const shift = (dir: 1 | -1) => (monthly ? setMonth((x) => monthOf(x, dir)) : setStart((s) => addDays(s, dir * 7)))
  const goToday = () => (monthly ? setMonth(monthOf(Date.now())) : setStart(anchor(compact)))
  // A day in the month opens its week (or the list from that day on a compact band).
  const openDay = (day: number) => {
    setMode('week')
    setStart(compact ? day : mondayOf(day))
  }
  const addDefault = (): Draft => {
    if (todayInView) {
      const now = new Date()
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1).getTime()
      return { start: s, end: s + HOUR_MS, allDay: false }
    }
    const d = new Date(monthly ? month : start)
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9).getTime()
    return { start: s, end: s + HOUR_MS, allDay: false }
  }
  const add = () => setEditing({ kind: 'new', draft: addDefault() })

  // ⌘← and ⌘→ move a week (or a month), ⌘N adds; typing keeps its own arrows. ⌘N is taken here, before the panel's new chat.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (e.key === 'n') {
        e.preventDefault()
        e.stopPropagation()
        if (!editing) setEditing({ kind: 'new', draft: addDefault() })
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !isTyping(e.target)) {
        e.preventDefault()
        shift(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- addDefault reads only the range and the clock
  }, [editing, todayInView, start, month, monthly])

  const save = async (fields: EventFields): Promise<boolean> => {
    const saved = await window.otty.saveEvent(fields).catch(() => null)
    if (!saved) return false
    setEditing(null)
    load()
    return true
  }

  const remove = async (item: CalendarItem): Promise<boolean> => {
    const gone = await window.otty.removeEvent(item.id).catch(() => false)
    if (!gone) return false
    setEditing(null)
    setOk(item)
    load()
    return true
  }

  const undo = async () => {
    const item = ok
    if (!item) return
    setOk(null)
    const back = await window.otty.saveEvent({ title: item.title, start: item.start, end: item.end, allDay: item.allDay, notes: item.notes }).catch(() => null)
    if (back) load()
    else setMoveNote(t('That didn’t save. Try again.'))
  }

  const move = async (item: CalendarItem, s: number, e: number) => {
    setMoveNote(null)
    setPending({ id: item.id, start: s, end: e })
    const saved = await window.otty.saveEvent({ id: item.id, title: item.title, start: s, end: e, allDay: false, notes: item.notes }).catch(() => null)
    if (saved) load()
    else {
      setPending(null)
      setMoveNote(t('Couldn’t move that. Try again.'))
    }
  }

  // Another range's events and notes never show over this one. `waiting` stays apart from `items`, so a two-stage read
  // (Otty's own events first, the connected ones after) can pass what it has and keep the skeleton for the rest.
  const items = behind ? [] : range?.items ?? []
  const note = moveNote ?? (behind ? undefined : range?.note)
  const title = monthly ? monthTitle(month) : compact && start === today ? t('Next 7 days') : rangeTitle(start)
  const openItem = (item: CalendarItem) => setEditing({ kind: 'item', item })

  return (
    <div className={`frame__screen cal${compact ? ' cal--list' : ''}`}>
      <div className="cal-bar">
        <h2 className="cal-bar__title">{title}</h2>
        <div className="lang-pill cal-mode" data-tour="cal-view" role="group" aria-label={t('Show')}>
          {(['week', 'month'] as const).map((x) => (
            <button key={x} type="button" className="lang-pill__opt" aria-pressed={mode === x} onClick={() => setMode(x)}>
              {mode === x && <m.span layoutId="cal-mode" className="lang-pill__mark" transition={{ duration: T.quick, ease: glide }} />}
              {x === 'week' ? (compact ? t('List') : t('Week')) : t('Month')}
            </button>
          ))}
        </div>
        <button className="icon-btn" aria-label={t('Earlier')} title={monthly ? t('Previous month ⌘←') : t('Previous week ⌘←')} onClick={() => shift(-1)}>
          <Icon name="angle-small-left" />
        </button>
        <button className="btn btn--soft btn--small" disabled={todayInView} aria-label={t('Today')} onClick={goToday}>
          {t('Today')}
        </button>
        <button className="icon-btn" aria-label={t('Later')} title={monthly ? t('Next month ⌘→') : t('Next week ⌘→')} onClick={() => shift(1)}>
          <Icon name="angle-small-right" />
        </button>
        <button className="btn btn--primary btn--small" data-tour="cal-add" aria-label={t('Add an event')} title={t('Add an event ⌘N')} onClick={add}>
          <Icon name="plus" />
          {t('Add')}
        </button>
      </div>
      {ok && (
        <div className="ok-card cal-ok">
          <span className="cal-ok__text">{t('Deleted “{title}”', { title: ok.title })}</span>
          <button className="btn btn--quiet btn--small" aria-label={t('Undo')} onClick={() => void undo()}>
            {t('Undo')}
          </button>
        </div>
      )}
      {note && <div className="cal-note">{note}</div>}
      {waiting && (
        <div className="cal-note cal-note--quiet" role="status">
          {t('Reading your calendars…')}
        </div>
      )}
      {!behind && !note && items.length === 0 && <div className="cal-note cal-note--quiet">{monthly ? t('Nothing this month. Add something, or ask Otty to plan it.') : t('Nothing this week. Add something, or ask Otty to plan it.')}</div>}
      <div className="cal-body" aria-busy={waiting}>
        {monthly ? (
          <Month start={from} month={month} items={items} today={today} compact={compact} waiting={waiting} onOpen={openItem} onDay={openDay} />
        ) : compact ? (
          <Days start={start} items={items} today={today} waiting={waiting} onOpen={openItem} />
        ) : (
          <Week
            start={start}
            items={items}
            waiting={waiting}
            pending={pending}
            today={today}
            loaded={!behind}
            onOpen={openItem}
            onNew={(draft) => setEditing({ kind: 'new', draft: { ...draft, allDay: false } })}
            onMove={(item, s, e) => void move(item, s, e)}
          />
        )}
        {editing?.kind === 'new' && <EventCard draft={editing.draft} onSave={save} onDelete={remove} onClose={() => setEditing(null)} />}
        {editing?.kind === 'item' && (
          <EventCard
            key={editing.item.id}
            item={editing.item}
            onSave={save}
            onDelete={remove}
            onClose={() => setEditing(null)}
          />
        )}
      </div>
    </div>
  )
}

const isTyping = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)
