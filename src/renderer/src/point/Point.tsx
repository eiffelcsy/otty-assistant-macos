import { t } from '../../../shared/i18n'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { PointPage } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { AnimatePresence, m } from 'motion/react'
import { T } from '../lib/motion'
import pawArt from '../assets/otty/paw.webp'
import rippleArt from '../assets/cove/ripple-round.webp'

// Show me (D-94): Otty's painted paw points at the control to press next, over the real app. The window clicks
// through and never takes the focus (main), so the user presses the real control. The paw dives from the pool and
// swims an arc to the control, taps it, water rings spread round it, and Otty says the step beside it. A menu path
// hops the paw on from where it was. When it lets go (Esc, a while, or Stop) it ebbs away. Every moment runs once,
// in CSS on the water tokens; nothing loops (NFR-3), and the window sleeps once main hides it.

/** The painted paw's box (`paw.webp` is 209 × 256), and where its fingertips touch, as a share of that box. */
const PAW = { w: 28, h: 34 }
const TIP = { x: 0.26, y: 0.06 }
/** The painted ripple's inner ring, as a share of its width (`ripple-round.webp`: rings at about 0.17, 0.27, 0.35). */
const RING_IN = 0.17
/** The speech box's widest (`.point__say`), its gap from the screen's edge, and its tail's half width (`.say__box::after`). */
const SAY_MAX = 320
const EDGE = 8
const TAIL_HALF = 6
/** Past this, the trip from the pool is long enough to take the camera's time rather than the travel's. */
const FAR = 600

type Spot = { x: number; y: number }

/** Where the fingertips rest: the control's lower right corner, just inside, so its words stay clear of the paw. */
const touch = (p: PointPage): Spot => ({ x: p.x + p.width - Math.min(10, p.width * 0.2), y: p.y + p.height - Math.min(6, p.height * 0.25) })

/** A gentle arc from a to b that bows upwards, like a leap through water, never a straight slide. */
function arc(a: Spot, b: Spot): string {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d = Math.hypot(dx, dy)
  if (d < 1) return `path('M ${b.x} ${b.y}')`
  let n = { x: -dy / d, y: dx / d }
  if (n.y > 0) n = { x: -n.x, y: -n.y }
  const bow = Math.min(d * 0.22, 160)
  const c = { x: (a.x + b.x) / 2 + n.x * bow, y: (a.y + b.y) / 2 + n.y * bow }
  return `path('M ${a.x} ${a.y} Q ${c.x} ${c.y} ${b.x} ${b.y}')`
}

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

interface Shown {
  page: PointPage
  /** Where the paw starts: the pool, the last spot (a hop), or nowhere (it surfaces in place). */
  start: Spot | null
  /** From the pool: a small splash there as the paw dives in. */
  pool: boolean
  n: number
}

export function Point() {
  const [shown, setShown] = useState<Shown | null>(null)
  const [leaving, setLeaving] = useState(false)
  // Read inside the event, so a page that comes while the last paw ebbs away starts fresh instead of hopping.
  const gone = useRef(true)

  useEffect(
    () =>
      window.otty.onPoint((page) => {
        if (!page) {
          gone.current = true
          return setLeaving(true)
        }
        if (page.hint) {
          gone.current = true
          setLeaving(false)
          return setShown({ page, start: null, pool: false, n: 0 })
        }
        const fresh = gone.current
        gone.current = false
        setLeaving(false)
        setShown((last) => {
          // The same target again (a repeat, or a held page delivered twice) keeps the paw where it is.
          // Only its numbers may have changed, and they come without replaying the swim.
          if (last && !fresh && ['x', 'y', 'width', 'height', 'words'].every((k) => last.page[k as keyof PointPage] === page[k as keyof PointPage])) return { ...last, page }
          const hop = !page.from && last && !fresh ? touch(last.page) : null
          return { page, start: page.from ?? hop, pool: !!page.from, n: (last?.n ?? 0) + 1 }
        })
      }),
    []
  )

  if (!shown) return null
  const { page, start, pool, n } = shown
  if (page.hint) {
    return (
      <div className="point__hint" role="status">
        {page.hint}
      </div>
    )
  }
  const tip = touch(page)
  const calm = still()
  const far = start ? Math.hypot(tip.x - start.x, tip.y - start.y) > FAR : false
  const travel = calm || !start ? T.settle : far ? T.camera : T.travel
  // The tap lands as the swim settles: --swell's soft landing is still moving the last pixel or two.
  const arrive = calm ? 0 : travel * 0.82

  // Water rings round the control, never over its words: the painting's inner ring is RING_IN of its width, so the box
  // is sized for that ring to start at the control's edge and spread out. Never a huge ring round a whole pane.
  const rw = Math.min(Math.max(page.width / (2 * RING_IN), 96), page.width + 200, 640)
  const rh = Math.min(Math.max(page.height / (2 * RING_IN), rw * 0.3, 80), 360)
  const rings = { left: page.x + page.width / 2 - rw / 2, top: page.y + page.height / 2 - rh / 2, width: rw, height: rh }

  // Otty speaks under the paw; near the screen's foot, over the control instead.
  const below = tip.y + PAW.h + 96 < window.innerHeight
  // It starts just left of the paw, with the tail under the paw. Where it would run off the right edge it's held by
  // its own right edge instead, the tail measured from there, so the tail always stays on the box.
  const aim = tip.x + PAW.w * 0.3
  const fitsRight = tip.x - 16 + SAY_MAX + EDGE <= window.innerWidth
  const left = Math.max(EDGE, tip.x - 16)
  const right = Math.min(window.innerWidth - EDGE, aim + 16)
  const across: CSSProperties = fitsRight
    ? { left, ['--tail-x' as string]: `${Math.max(12, aim - left) - TAIL_HALF}px` }
    : { right: window.innerWidth - right, ['--tail-x' as string]: `calc(100% - ${Math.max(18, right - aim) + TAIL_HALF}px)` }
  const sayAt: CSSProperties = below ? { ...across, top: tip.y + PAW.h * 0.85 } : { ...across, top: page.y - 4, transform: 'translateY(-100%)' }

  const vars = {
    '--travel': `${travel * 1000}ms`,
    '--arrive': `${arrive * 1000}ms`,
    '--ripple': `url(${rippleArt})`,
    '--tip': `${TIP.x * 100}% ${TIP.y * 100}%`
  } as CSSProperties

  return (
    <>
      {/* D-113: the numbers of this step and the next ones. Outside the keyed moment, so they fade rather than replay. */}
      <AnimatePresence>
        {!leaving &&
          page.marks?.map((mark) => (
            <m.span key={mark.n} className="point__mark" aria-hidden="true" style={{ left: mark.x, top: mark.y }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: T.quick }}>
              {mark.n}
            </m.span>
          ))}
      </AnimatePresence>
    {/* A fresh key per target replays the whole moment: swim, tap, rings, words. */}
    <div key={n} className={`point${page.risky ? ' point--risky' : ''}${leaving ? ' point--leaving' : ''}${start ? '' : ' point--surface'}`} style={vars}>
      {pool && start && !calm && <span className="point__splash" aria-hidden="true" style={{ left: start.x - 36, top: start.y - 36 }} />}
      <div className="point__ring" aria-hidden="true" style={{ left: page.x, top: page.y, width: page.width, height: page.height }} />
      <span className="point__ripple" aria-hidden="true" style={rings} />
      <span className="point__ripple point__ripple--late" aria-hidden="true" style={rings} />
      <div className="point__swim" aria-hidden="true" style={{ width: PAW.w, height: PAW.h, offsetPath: arc(start ?? tip, tip) }}>
        <img className="point__paw" src={pawArt} alt="" draggable={false} />
      </div>
      <div className={`say point__say${below ? ' say--below' : ''}`} style={sayAt}>
        <div className="say__box point__line" role="status">
          {page.risky && <Icon name="triangle-warning" />}
          <span>{page.risky ? t('Careful: {words}', { words: page.words }) : page.words}</span>
          {page.shortcut && <kbd className="point__keys">{page.shortcut}</kbd>}
        </div>
      </div>
    </div>
    </>
  )
}
