import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { m, useAnimate, useMotionValue, useReducedMotion, useSpring, type MotionValue } from 'motion/react'
import { createTickleDetector, type OttyMoodSnapshot } from '../../../shared/ottyMood'
import dawnShore from '../assets/cove/cove-dawn-shore.webp'
import dawnWater from '../assets/cove/cove-dawn-water.webp'
import dayShore from '../assets/cove/cove-day-shore.webp'
import dayWater from '../assets/cove/cove-day-water.webp'
import goldenShore from '../assets/cove/cove-golden-shore.webp'
import goldenWater from '../assets/cove/cove-golden-water.webp'
import nightShore from '../assets/cove/cove-night-shore.webp'
import nightWater from '../assets/cove/cove-night-water.webp'
import dawnSky from '../assets/cove/sky-dawn.webp'
import daySky from '../assets/cove/sky-day.webp'
import goldenSky from '../assets/cove/sky-golden.webp'
import nightSky from '../assets/cove/sky-night.webp'
import cloud from '../assets/cove/cloud-wide.webp'
import lilypad from '../assets/cove/lilypad-flower.webp'
import reeds from '../assets/cove/reeds-low.webp'
import birdsArt from '../assets/cove/birds.webp'
import dragonflyArt from '../assets/cove/dragonfly.webp'
import leafArt from '../assets/cove/leaf.webp'
import float from '../assets/otty/float.webp'
import floatPaddle from '../assets/otty/float-paddle.webp'
import floatPaddle2 from '../assets/otty/float-paddle-2.webp'
import { coveGlass, coveTime, untilNextCove, type CoveTime } from '../lib/cove'
import { leafShift, nextVisit, type Visit } from '../lib/visitors'
import { T, glide, swell } from '../lib/motion'
import { ottyMove, type Look } from '../lib/swim'
import type { Place } from '../frame/Frame'
import { InWater, Ripple, RefractFilter } from './InWater'
import { LOOK_AT, RigGroup, RigOtty, type RigEmoteEvent } from './RigOtty'

const PAINTINGS: Record<CoveTime, [shore: string, water: string, sky: string]> = {
  dawn: [dawnShore, dawnWater, dawnSky],
  day: [dayShore, dayWater, daySky],
  golden: [goldenShore, goldenWater, goldenSky],
  night: [nightShore, nightWater, nightSky]
}

const DARK = '(prefers-color-scheme: dark)'
const isDark = () => window.matchMedia?.(DARK).matches ?? false

/** The painting for now, and the one it's fading in over (null once settled). One timer, for the next hour that changes it. */
function useCoveTime(): { time: CoveTime; before: CoveTime | null; settle: () => void } {
  const [scene, setScene] = useState(() => ({ time: coveTime(new Date()), before: null as CoveTime | null }))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      const time = coveTime(new Date())
      setScene((s) => (s.time === time ? s : { time, before: s.time }))
      timer = setTimeout(update, untilNextCove(new Date()))
    }
    update()
    return () => clearTimeout(timer)
  }, [])
  return { ...scene, settle: () => setScene((s) => ({ ...s, before: null })) }
}

/** The water painted now, for another Otty swimming on it (the den). */
export const useCoveWater = (): string => PAINTINGS[useCoveTime().time][1]

/** The Mac's appearance, as it changes. */
function useDark(): boolean {
  const [dark, setDark] = useState(isDark)
  useEffect(() => {
    const query = window.matchMedia?.(DARK)
    const update = () => setDark(isDark())
    query?.addEventListener('change', update)
    return () => query?.removeEventListener('change', update)
  }, [])
  return dark
}

/** The cove settles into place once per window, the first time one is seen: after that, going Home is instant. */
let arrived = false

/** A heavily damped follow, so the layers drift after the pointer like something floating, and never bounce. */
const DRIFT = { stiffness: 60, damping: 22, mass: 1 }

interface Ripple {
  id: number
  x: number
  y: number
}

/**
 * Depth and touch, for a pointer only (nothing runs until it moves). The cove sits behind the screen's scroller, so it
 * listens on its parent (the frame's main column), where every pointer event over the screen arrives: the layers lean
 * away from the pointer by their depth (`--px`, `--py`, from -1 to 1), and a press on open water, or on Otty, spreads
 * two rings. A press on a card, the header or the message box isn't the water.
 */
function useTouch(cove: React.RefObject<HTMLDivElement | null>, on: boolean) {
  const reduced = useReducedMotion()
  const px = useSpring(useMotionValue(0), DRIFT)
  const py = useSpring(useMotionValue(0), DRIFT)
  const [ripples, setRipples] = useState<Ripple[]>([])
  const next = useRef(0)
  const live = on && !reduced
  useEffect(() => {
    const el = cove.current
    const area = el?.parentElement
    if (!live || !el || !area) return
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      px.set(((e.clientX - r.left) / r.width) * 2 - 1)
      py.set(((e.clientY - r.top) / r.height) * 2 - 1)
    }
    const leave = () => (px.set(0), py.set(0))
    const down = (e: PointerEvent) => {
      const target = e.target as Element
      // Otty's own press is his painted ripple at his waterline (CoveOtty), so the water here skips him.
      if (target.closest('.cove-otty')) return
      if (!target.closest('.cove-hero') && !target.classList.contains('cove-scroll')) return
      const r = el.getBoundingClientRect()
      // Wherever the water was touched; the sky doesn't ripple.
      const at = { x: e.clientX, y: e.clientY }
      if (at.y - r.top < parseFloat(getComputedStyle(el).getPropertyValue('--horizon'))) return
      const id = next.current++
      setRipples((rs) => [...rs.slice(-3), { id, x: at.x - r.left, y: at.y - r.top }])
    }
    area.addEventListener('pointermove', move)
    area.addEventListener('pointerleave', leave)
    area.addEventListener('pointerdown', down)
    return () => {
      area.removeEventListener('pointermove', move)
      area.removeEventListener('pointerleave', leave)
      area.removeEventListener('pointerdown', down)
    }
  }, [cove, live, px, py])
  return {
    style: (live ? { '--px': px, '--py': py } : {}) as Record<string, MotionValue<number>>,
    ripples,
    done: (id: number) => setRipples((rs) => rs.filter((r) => r.id !== id))
  }
}

/** Two rings, the second a beat behind and smaller, spreading flat across the water. */
function Rings({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  return (
    <span className="cove__ripple" style={{ left: x, top: y }}>
      {[0, 1].map((i) => (
        <m.span
          key={i}
          className="cove__ring"
          initial={{ scale: 0.2, opacity: 0.9 }}
          animate={{ scale: i ? 1.1 : 1.6, opacity: 0 }}
          transition={{ duration: T.drift, ease: glide, delay: i * 0.18 }}
          onAnimationComplete={i ? onDone : undefined}
        />
      ))}
    </span>
  )
}

const REDUCED = '(prefers-reduced-motion: reduce)'
const KICK: [string, string][] = [
  [float, 'rest'],
  [floatPaddle, 'kick'],
  [floatPaddle2, 'kick-back']
]
/** The fish ring's spots: open water, away from Otty's centre and the lily pad (D-84). */
const FISH: [left: string, top: string][] = [
  ['14%', 'calc(var(--horizon) + 96px)'],
  ['34%', 'calc(var(--horizon) + 132px)'],
  ['72%', 'calc(var(--horizon) + 112px)'],
  ['88%', 'calc(var(--horizon) + 150px)']
]
const FIREFLIES = [0, 1, 2, 3, 4]

interface Live {
  kind: Visit
  id: number
}

/**
 * The visits (D-84, decision 1): one timer, a chain of `setTimeout`s, on while the cove is on show. A visit is skipped,
 * not queued, when the window sleeps, the page is hidden, or reduced motion is on. `gusts` counts the wind visits so far.
 */
function useVisits(on: boolean, time: CoveTime) {
  const [live, setLive] = useState<Live | null>(null)
  const [gusts, setGusts] = useState(0)
  const now = useRef(time)
  useEffect(() => {
    now.current = time
  }, [time])
  useEffect(() => {
    if (!on) return
    let timer: ReturnType<typeof setTimeout>
    let last: Visit | null = null
    let id = 0
    let turn = 0
    let pick = nextVisit(now.current, null, false, Math.random)
    const fire = () => {
      const still = document.documentElement.dataset.asleep !== undefined || document.hidden || !!window.matchMedia?.(REDUCED)?.matches
      if (!still) {
        setLive({ kind: pick.visit, id: ++id })
        if (pick.visit === 'wind') setGusts((n) => n + 1)
        if (pick.visit !== 'light') last = pick.visit
      }
      pick = nextVisit(now.current, last, ++turn % 2 === 1, Math.random)
      timer = setTimeout(fire, pick.delay)
    }
    timer = setTimeout(fire, pick.delay)
    return () => clearTimeout(timer)
  }, [on])
  return { live, gusts, done: () => setLive(null) }
}

/** One visit's element. Its own life (`cove-visit-life`, the length of its animation) ends it; children's animations don't. */
function VisitView({ live, onDone }: { live: Live; onDone: () => void }) {
  const { kind, id } = live
  const ltr = id % 2 === 1
  const [left, top] = FISH[id % FISH.length]
  return (
    <span className={`cove__visit cove__visit--${kind}`} onAnimationEnd={(e) => {
        if (e.animationName === 'cove-visit-life') onDone()
      }}>
      {kind === 'dragonfly' && <img className={`cove__dragonfly cove__dragonfly--${ltr ? 'ltr' : 'rtl'}`} src={dragonflyArt} alt="" draggable={false} />}
      {kind === 'birds' && <img className={`cove__birds cove__birds--${ltr ? 'ltr' : 'rtl'}`} src={birdsArt} alt="" draggable={false} />}
      {kind === 'fireflies' &&
        FIREFLIES.map((i) => (
          <span key={i} className="cove__firefly" style={{ left: `calc(4% + ${i * 10}px)`, top: `calc(var(--horizon) + ${40 + i * 9}px)`, animationDelay: `${i * 300}ms` }} />
        ))}
      {kind === 'leaf' && <img className={`cove__falling cove__falling--${ltr ? 'ltr' : 'rtl'}`} src={leafArt} alt="" draggable={false} />}
      {kind === 'light' && <span className="cove__light" />}
      {kind === 'fish' && (
        <span className="cove__fish" style={{ left, top }}>
          <Ripple trigger={id} />
        </span>
      )}
    </span>
  )
}

/**
 * Otty swimming between screens (D-103): out of frame the way the camera travels, and back in to exactly his place, on
 * the camera's curve. A new move takes over from where he is. With Reduce Motion he stays, and rides the tilt.
 */
function useSwim(full: boolean, place: Place) {
  const reduced = useReducedMotion()
  const [scope, animate] = useAnimate<HTMLSpanElement>()
  const [trip, setTrip] = useState<{ kind: 'out' | 'in' | 'dip' | 'gone' | 'here'; side: 1 | -1 }>({ kind: 'here', side: 1 })
  const was = useRef<Look>({ full, place })
  const away = useRef<1 | -1 | 0>(0)
  /** The move under way, if any: a new one takes over from where it got to. */
  const running = useRef<{ stop: () => void } | null>(null)
  useLayoutEffect(() => {
    const before = was.current
    was.current = { full, place }
    const move = reduced ? null : ottyMove(before, { full, place }, away.current)
    const el = scope.current
    if (!move || !el) {
      if (before.full !== full && full) setTrip((t) => ({ kind: 'here', side: t.side }))
      return
    }
    if (move.kind === 'dip') return setTrip({ kind: 'dip', side: 1 })
    const mid = running.current !== null
    running.current?.stop()
    // Past the column's edge, whichever side.
    const far = (el.offsetParent?.clientWidth ?? 600) / 2 + el.offsetWidth
    const out = move.kind === 'out'
    away.current = out ? move.side : 0
    // He faces where he's going: onward leaving, back the way he went returning.
    setTrip({ kind: move.kind, side: out ? move.side : move.side === 1 ? -1 : 1 })
    const x = out ? move.side * far : 0
    const y = out ? 120 : 0
    const run = animate(el, mid ? { x, y } : { x: [out ? 0 : move.side * far, x], y: [0, y] }, { duration: T.camera, ease: swell })
    running.current = run
    void run.then(() => {
      if (running.current !== run) return
      running.current = null
      setTrip((t) => ({ kind: out ? 'gone' : 'here', side: t.side }))
    })
  }, [full, place, reduced, animate, scope])
  return { scope, trip, swims: !reduced }
}

/**
 * The living cove (D-72), full bleed (D-74, Spec 07): the painted sky and shore, the water, a few foreground pieces,
 * and the water's own colour under them, from assets/cove (made by tools/otty-art/prepare.py). It's the backdrop of the
 * frame's main column, placed by `--horizon` (one value per band); the screen's own scroller, header and message box sit
 * over it on glass, and Otty floats in the screen's hero (`CoveOtty`). `wash` keeps only the band behind the header, for
 * a chat with content. Nothing moves on its own: the first cove settles in once, then only a scroll or the pointer.
 */
export function Cove({ mode, place = 'home' }: { mode: 'full' | 'wash'; place?: Place }) {
  const { time, before, settle } = useCoveTime()
  const glass = coveGlass(time, useDark())
  const ref = useRef<HTMLDivElement>(null)
  const touch = useTouch(ref, mode === 'full')
  const visits = useVisits(mode === 'full', time)
  const swim = useSwim(mode === 'full', place)
  const swimming = swim.trip.kind === 'out' || swim.trip.kind === 'in'
  // Until one has settled in where it was seen, every cove arrives; a hidden one waits, since CSS doesn't run there.
  const [arriving, setArriving] = useState(() => !arrived)
  return (
    <m.div
      ref={ref}
      className={`cove cove--${mode}`}
      data-time={time}
      data-glass={glass}
      data-arriving={arriving || undefined}
      data-otty={swim.swims ? swim.trip.kind : undefined}
      style={touch.style}
      aria-hidden="true"
      onAnimationEnd={(e) => e.animationName === 'cove-arrive-front' && ((arrived = true), setArriving(false))}
    >
      {/* The world the camera tilts across (Spec 08, Part 9): the sky above, the cove at the horizon. `wash` looks up. */}
      <RefractFilter />
      <div className="cove__world">
      {[before, time].map(
        (t) =>
          t && (
            <div key={t} className={`cove__scene${t === time && before ? ' cove__scene--in' : ''}`} onAnimationEnd={settle}>
              <div className="cove__far">
                <img className="cove__shore" src={PAINTINGS[t][0]} alt="" draggable={false} />
                <img className="cove__sky" src={PAINTINGS[t][2]} alt="" draggable={false} />
                <img className="cove__cloud" src={cloud} alt="" draggable={false} />
              </div>
              <div className="cove__near">
                <img className="cove__water" src={PAINTINGS[t][1]} alt="" draggable={false} />
              </div>
            </div>
          )
      )}
      <div className="cove__ripples">
        {touch.ripples.map((r) => (
          <Rings key={r.id} x={r.x} y={r.y} onDone={() => touch.done(r.id)} />
        ))}
      </div>
      {visits.live && <VisitView key={visits.live.id} live={visits.live} onDone={visits.done} />}
      <div className="cove__front">
        <img className={`cove__reeds${visits.live?.kind === 'wind' ? ' cove__reeds--lean' : ''}`} src={reeds} alt="" draggable={false} />
        <img className="cove__lilypad" src={lilypad} alt="" draggable={false} />
        <img className="cove__leaf" src={leafArt} alt="" draggable={false} style={{ translate: `${leafShift(visits.gusts)}px 0` }} />
      </div>
      {/* Otty, still, where the hero's Otty floats: it rides the water out of view as the camera looks up, and back. */}
      <span className="cove__ghost">
        <img className="cove-otty__refl" src={float} alt="" draggable={false} />
        <InWater water={PAINTINGS[time][1]} maskSrc={float} frames={<img className="cove-otty__img" src={float} alt="" draggable={false} />} />
      </span>
      {/* The Otty who swims between screens: the pool's painted kick, mounted only on the way.
          shortcut: not the rig's Swim artboard, because a new rig draws otty.riv's splash (a black box) for its first
          2.35 s; use RigOtty artboard="Swim" once the file is published without it. */}
      <span className="cove__swimmer" ref={swim.scope}>
        {swimming && (
          // His head is on the left of the painting, so he turns to lead with it.
          <span className={`cove__facing${swim.trip.side > 0 ? ' cove__facing--right' : ''}`}>
            {KICK.map(([src, beat]) => (
              <span key={beat} className={`pool__swap pool__swap--${beat}`}>
                <InWater water={PAINTINGS[time][1]} maskSrc={src} frames={<img className="cove-otty__img" src={src} alt="" draggable={false} />} />
              </span>
            ))}
          </span>
        )}
      </span>
      </div>
      <div className="cove__scrim" />
    </m.div>
  )
}

/**
 * Presence before words (D-103): a hello the first time Otty is seen (the arbiter keeps it to once a day), and a tilt of
 * the head toward the message box as typing starts.
 */
function usePresence(self: React.RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    const seen = () => !!self.current?.getClientRects().length
    const greet = () => seen() && window.otty?.petInteract?.('greet')
    greet()
    const off = window.otty?.onWindowVisible?.((visible) => visible && greet())
    let empty = true
    const typed = (e: Event) => {
      const box = e.target
      if (!(box instanceof HTMLTextAreaElement)) return
      const starting = empty && box.value !== ''
      empty = box.value === ''
      if (!starting || !seen()) return
      window.otty?.petInteract?.('listen')
      const at = box.getBoundingClientRect()
      window.dispatchEvent(new CustomEvent(LOOK_AT, { detail: { x: at.left + 24, y: at.top } }))
    }
    document.addEventListener('input', typed)
    return () => {
      off?.()
      document.removeEventListener('input', typed)
    }
  }, [self])
}

/**
 * Otty on its back in the water, in a screen's hero over the cove: placed by its waterline, faded below it, with its
 * reflection, bobbing in steps. A button named Otty; a press squishes it (and the cove ripples from its waterline).
 */
/** `emote`: a gesture the screen asks for, once each time it changes (onboarding's wave and cheer). */
export function CoveOtty({ emote: asked }: { emote?: RigEmoteEvent['name'] } = {}) {
  const [squish, setSquish] = useState(0)
  const [arriving] = useState(() => !arrived)
  const { time } = useCoveTime()
  const [snapshot, setSnapshot] = useState<OttyMoodSnapshot | null>(null)
  const [localEmote, setLocalEmote] = useState<RigEmoteEvent | null>(null)
  const tickle = useMemo(() => createTickleDetector(), [])

  useEffect(() => window.otty?.onOttyMood?.(setSnapshot), [])
  const self = useRef<HTMLButtonElement>(null)
  usePresence(self)

  const mood = snapshot?.mood ?? 'idle'
  const active = !(snapshot?.paused ?? false)
  // The screen's own gesture plays when it changes: the rig goes by the id, so each name has one.
  const askedEmote = useMemo(() => (asked ? { id: asked === 'heart' ? 1001 : 1002, name: asked } : null), [asked])
  const emote = snapshot?.emote ?? localEmote ?? askedEmote
  const triggerLocal = (name: RigEmoteEvent['name']) => setLocalEmote((prev) => ({ id: (prev?.id ?? 0) + 1, name }))

  return (
    <button
      ref={self}
      className="cove-otty"
      aria-label="Otty"
      data-arriving={arriving || undefined}
      onClick={() => {
        setSquish((n) => n + 1)
        if (window.otty?.petInteract) window.otty.petInteract('pat')
        else triggerLocal('heart')
      }}
      onPointerMove={(e) => {
        if (!tickle.move(e.clientX)) return
        if (window.otty?.petInteract) window.otty.petInteract('tickle')
        else triggerLocal('tickle')
      }}
      onPointerLeave={() => tickle.reset()}
    >
      <span key={squish} className={`cove-otty__squish${squish ? ' cove-otty__squish--on' : ''}`}>
        <RigGroup>
          <span className="cove-otty__body">
            <img className="cove-otty__refl" src={float} alt="" draggable={false} />
            {/* The ripple goes over the submerged part and under the part above the water, as in the pool (D-83). */}
            <InWater
              part="under"
              water={PAINTINGS[time][1]}
              maskSrc={float}
              frames={<RigOtty part="under" src={float} frameClassName="cove-otty__img" mood={mood} emote={emote} active={active} lookMode="window" />}
            />
            <Ripple trigger={squish} className="cove-otty__ripple" />
            <InWater
              part="above"
              className="cove-otty__above"
              water={PAINTINGS[time][1]}
              maskSrc={float}
              frames={<RigOtty part="above" src={float} frameClassName="cove-otty__img" mood={mood} emote={emote} active={active} lookMode="window" />}
            />
          </span>
        </RigGroup>
      </span>
    </button>
  )
}
