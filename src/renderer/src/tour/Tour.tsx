import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKey } from 'react'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { Otter } from '../components/Otter'
import { PawMarks, pawMoment, touch, type Box, type Spot } from '../components/PawAt'
import type { Place } from '../frame/Frame'
import type { SectionId } from '../panel/settings/Settings'
import { boxAt, firstVisible, type Placed } from './place'
import { showed } from './progress'
import { endStop, type Part, type Stop } from './steps'

// Show me around (D-129, Spec 15, Part 4): a layer over the panel that lets every press through. Show me's paw rings
// the real control and a speech box says what it is. Nothing is watched by a timer: after it settles, resizes, scrolls
// and changes in the page look again.

/** Frames a control must hold still, and the longest it's waited for. */
const STILL = 6
const LONGEST = 1200

interface Spotted {
  el: HTMLElement | null
  rect: Box | null
  layer: { width: number; height: number }
  /** Counts the swims, so a different control replays one. */
  n: number
  from: Spot | null
  /** The stop it was found for. */
  stop: string
}

/** Still gliding (a screen's arrival waits before it moves, so its box holds still while it does). The cove's
    scroll-driven animations have a clock of their own and never end, so they don't count. */
const moving = (el: HTMLElement): boolean =>
  document.getAnimations?.().some((a) => a.playState === 'running' && a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity && (a.effect as KeyframeEffect).target?.contains(el)) ?? false

/** The control's box in the layer's coordinates, cut to the layer. */
function within(el: HTMLElement, layer: DOMRect): Box | null {
  const r = el.getBoundingClientRect()
  const x = Math.max(0, r.left - layer.left)
  const y = Math.max(0, r.top - layer.top)
  const width = Math.min(layer.width, r.right - layer.left) - x
  const height = Math.min(layer.height, r.bottom - layer.top) - y
  return width > 0 && height > 0 ? { x, y, width, height } : null
}

const sameBox = (a: Box | null, b: Box | null) => a === b || Boolean(a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)

export function Tour({
  stopId,
  parts,
  place,
  section,
  chatsBeside,
  onStop,
  onGo
}: {
  stopId: string
  parts: Part[]
  place: Place
  section: SectionId | null
  /** The chat list is a column beside the chat, so Chat and Chats are one place. */
  chatsBeside: boolean
  onStop: (id: string | null) => void
  onGo: (at: Stop['at']) => void
}) {
  const stops = [...parts.flatMap((p) => p.stops), endStop()]
  const i = stops.findIndex((s) => s.id === stopId)
  const stop = stops[i] as Stop | undefined
  const part = parts.find((p) => p.stops.some((s) => s.id === stopId))
  const at = (p: Place) => (chatsBeside && p === 'chats' ? 'chat' : p)
  const there = Boolean(stop) && at(place) === at(stop!.at.place) && (!stop!.at.section || section === stop!.at.section)

  // Only a stop that has been on its screen can be wandered off from: entering one, the screen is still on its way.
  const [arrived, setArrived] = useState('')
  if (there && arrived !== stopId) setArrived(stopId)
  const away = Boolean(stop) && !stop!.press && !there && arrived === stopId
  const ready = Boolean(stop) && !away && (there || Boolean(stop!.press))

  const layer = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const [spot, setSpot] = useState<Spotted | null>(null)
  const [placed, setPlaced] = useState<Placed | null>(null)

  const next = () => onStop(stops[i + 1]?.id ?? null)

  useEffect(() => {
    if (!stop) return onStop(null)
    showed(parts, stop.id)
    if (!stop.press && !there) onGo(stop.at)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on entering a stop only: wandering off later is allowed
  }, [stopId])

  // Going on by itself: only a change of place to the one a press stop waits for.
  const was = useRef(place)
  useEffect(() => {
    const before = was.current
    was.current = place
    if (stop?.press && at(before) !== at(stop.at.place) && at(place) === at(stop.at.place)) next()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the place alone says it was opened
  }, [place])

  // Find the control, wait for it to hold still, then follow it.
  useEffect(() => {
    const own = layer.current
    const root = own?.parentElement
    if (!ready || !own || !root) return
    const find = () => firstVisible(stop!.find, root)
    let frame = 0
    let current: HTMLElement | null = null
    let watching: (() => void) | null = null

    const land = (el: HTMLElement | null) => {
      const l = own.getBoundingClientRect()
      const rect = el && within(el, l)
      current = el
      setSpot((s) => {
        const size = { width: l.width, height: l.height }
        if (s && s.stop === stopId && s.el === el && sameBox(s.rect, rect) && s.layer.width === size.width && s.layer.height === size.height) return s
        const swim = !s || s.stop !== stopId || s.el !== el
        return { el, rect, layer: size, stop: stopId, n: swim ? (s?.n ?? 0) + 1 : s.n, from: swim ? (s?.rect ? touch(s.rect, s.layer.height) : null) : s.from }
      })
      watch(el)
    }

    const settle = () => {
      watching?.()
      watching = null
      cancelAnimationFrame(frame)
      let last = ''
      let held = 0
      let scrolled: HTMLElement | null = null
      const start = performance.now()
      const tick = () => {
        const el = find()
        const l = own.getBoundingClientRect()
        const r = el?.getBoundingClientRect()
        if (el && r && el !== scrolled && !moving(el) && (r.top < l.top || r.bottom > l.bottom || r.left < l.left || r.right > l.right)) {
          scrolled = el
          el.scrollIntoView?.({ block: 'center', inline: 'nearest' })
        }
        const key = r ? [r.x, r.y, r.width, r.height].join() : 'none'
        held = key === last && !(el && moving(el)) ? held + 1 : 0
        last = key
        if (held >= STILL || performance.now() - start > LONGEST) land(el)
        else frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    }

    const watch = (el: HTMLElement | null) => {
      watching?.()
      let queued = 0
      const look = () => {
        if (queued) return
        queued = requestAnimationFrame(() => {
          queued = 0
          const found = find()
          if (found !== current) settle()
          else land(found)
        })
      }
      const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look)
      sized?.observe(own)
      if (el) sized?.observe(el)
      const changed = new MutationObserver(look)
      changed.observe(root.querySelector('.frame') ?? root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-expanded'] })
      window.addEventListener('scroll', look, true)
      watching = () => {
        cancelAnimationFrame(queued)
        sized?.disconnect()
        changed.disconnect()
        window.removeEventListener('scroll', look, true)
      }
    }

    settle()
    return () => {
      cancelAnimationFrame(frame)
      watching?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a stop's selectors don't change while it's on show
  }, [ready, stopId])

  const found = ready && spot?.stop === stopId ? spot : null

  // The box measures itself before it's placed. A box already placed for this stop only moves.
  useLayoutEffect(() => {
    const own = layer.current
    const el = box.current
    if (!own || !el || (!found && !away)) return setPlaced(null)
    const l = found?.layer ?? own.getBoundingClientRect()
    const next = boxAt(found?.rect ?? null, l, { width: el.offsetWidth, height: el.offsetHeight })
    setPlaced((p) => (p && p.left === next.left && p.top === next.top && p.tail === next.tail && p.side === next.side ? p : next))
  }, [found, away])

  const shown = Boolean(placed)
  useEffect(() => {
    const typing = document.activeElement
    if (!shown || (typing?.matches('input, textarea, select') && !box.current?.contains(typing))) return
    primary.current?.focus({ preventScroll: true })
  }, [shown, stopId, away])

  // Esc ends the tour and nothing else: the panel's own Esc would close the window.
  const end = useRef(onStop)
  useEffect(() => {
    end.current = onStop
  })
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      end.current(null)
    }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [])

  if (!stop) return null
  const back = stops[i - 1]
  const forward = () => (stop.press && !there ? onGo(stop.at) : next())
  const arrows = (e: ReactKey) => {
    if (e.key === 'ArrowLeft' && back) onStop(back.id)
    else if (e.key === 'ArrowRight' && !away) forward()
  }
  const rect = found?.rect ?? null
  const moment = rect ? pawMoment(rect, found!.from, found!.layer.height) : null

  return (
    <div className="tour" ref={layer}>
      {rect && moment && (
        <div key={found!.n} className={`point tour__paw${found!.from ? '' : ' point--surface'}`} style={moment.vars}>
          <PawMarks target={rect} start={found!.from} floor={found!.layer.height} />
        </div>
      )}
      <div
        ref={box}
        className={`tour__box say__box${placed ? ` tour__box--${placed.side}` : ' tour__box--unplaced'}`}
        role="dialog"
        aria-label={t('Show me around')}
        style={placed ? { left: placed.left, top: placed.top, ...(placed.tail === null ? {} : { ['--tail-x' as string]: `${placed.tail}px` }) } : undefined}
        onKeyDown={arrows}
      >
        <div className="tour__top">
          {part && !away && (
            <span className="tour__meta">
              <b>{part.title}</b> {t('{n} of {total}', { n: part.stops.indexOf(stop) + 1, total: part.stops.length })}
            </span>
          )}
          <button className="icon-btn icon-btn--sm tour__close" title={t('Stop the tour')} aria-label={t('Stop the tour')} onClick={() => onStop(null)}>
            <Icon name="cross-small" />
          </button>
        </div>
        {stop.id === 'end' && !away && <Otter state="happy" size={40} />}
        <div aria-live="polite">
          {away ? (
            <p className="tour__words">{t('We were looking at {part}.', { part: part?.title ?? t('Show me around') })}</p>
          ) : (
            <>
              <h2 className="tour__title">{stop.title}</h2>
              <p className="tour__words">{stop.words}</p>
            </>
          )}
        </div>
        <div className="tour__buttons">
          {away ? (
            <button className="btn btn--quiet btn--small" onClick={() => onStop(null)}>
              {t('Stop here')}
            </button>
          ) : (
            back && (
              <button className="btn btn--quiet btn--small" onClick={() => onStop(back.id)}>
                {t('Back')}
              </button>
            )
          )}
          {away ? (
            <button ref={primary} className="btn btn--primary btn--small tour__primary" onClick={() => onGo(stop.at)}>
              {t('Take me back')}
            </button>
          ) : (
            <button ref={primary} className="btn btn--primary btn--small tour__primary" onClick={forward}>
              {stop.id === 'end' ? t('Done') : stop.press && !there ? t('Open it') : t('Next')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
