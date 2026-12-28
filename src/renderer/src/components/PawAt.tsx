import type { CSSProperties } from 'react'
import { T } from '../lib/motion'
import pawArt from '../assets/otty/paw.webp'
import rippleArt from '../assets/cove/ripple-round.webp'

// Otty's painted paw over a control (D-94, D-129): the splash, the ring, the water rings and the swimming paw, shared
// by Show me (the point window) and Show me around (the panel). Styled by the `.point` rules in styles.css, so both
// wear them inside a `.point` element that carries `pawMoment`'s variables. Coordinates are that element's own.

/** The painted paw's box (`paw.webp` is 209 × 256), and where its fingertips touch, as a share of that box. */
export const PAW = { w: 28, h: 34 }
const TIP = { x: 0.26, y: 0.06 }
/** The drop the fingertips make: one size, whatever they touch. The ring says which control it is. */
const DROP = 80
/** Past this, the trip is long enough to take the camera's time rather than the travel's. */
const FAR = 600

export type Spot = { x: number; y: number }
export type Box = Spot & { width: number; height: number }

/** Where the fingertips rest: the control's lower right corner, just inside, so its words stay clear of the paw. Higher
    when the paw would be cut off at `floor`, the bottom of the window it's drawn in. */
export const touch = (p: Box, floor = Infinity): Spot => ({ x: p.x + p.width - Math.min(10, p.width * 0.2), y: Math.min(p.y + p.height - Math.min(6, p.height * 0.25), floor - PAW.h) })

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

export const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The variables one trip from `start` (null: it surfaces in place) to the control runs on. */
export function pawMoment(target: Box, start: Spot | null, floor?: number): { vars: CSSProperties } {
  const tip = touch(target, floor)
  const calm = still()
  const far = start ? Math.hypot(tip.x - start.x, tip.y - start.y) > FAR : false
  const travel = calm || !start ? T.settle : far ? T.camera : T.travel
  // The tap lands as the swim settles: --swell's soft landing is still moving the last pixel or two.
  const arrive = calm ? 0 : travel * 0.82
  return {
    vars: {
      '--travel': `${travel * 1000}ms`,
      '--arrive': `${arrive * 1000}ms`,
      '--ripple': `url(${rippleArt})`,
      '--tip': `${TIP.x * 100}% ${TIP.y * 100}%`
    } as CSSProperties
  }
}

export function PawMarks({ target, start, pool, floor }: { target: Box; start: Spot | null; pool?: boolean; floor?: number }) {
  const tip = touch(target, floor)
  // Sized to the control, the rings were scrawled over the words of anything wide.
  const rings = { left: tip.x - DROP / 2, top: tip.y - DROP / 2, width: DROP, height: DROP }
  return (
    <>
      {pool && start && !still() && <span className="point__splash" aria-hidden="true" style={{ left: start.x - 36, top: start.y - 36 }} />}
      <div className="point__ring" aria-hidden="true" style={{ left: target.x, top: target.y, width: target.width, height: target.height }} />
      <span className="point__ripple" aria-hidden="true" style={rings} />
      <span className="point__ripple point__ripple--late" aria-hidden="true" style={rings} />
      <div className="point__swim" aria-hidden="true" style={{ width: PAW.w, height: PAW.h, offsetPath: arc(start ?? tip, tip) }}>
        <img className="point__paw" src={pawArt} alt="" draggable={false} />
      </div>
    </>
  )
}
