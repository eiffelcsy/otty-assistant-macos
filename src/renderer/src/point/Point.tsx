import { useEffect, useState } from 'react'
import type { PointPage } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { m } from 'motion/react'
import { glide, T } from '../lib/motion'

// Show me (D-94): Otty's paw points at the control to press next, over the real app. The window clicks through and
// never takes the focus (main), so the user presses the real control. A ripple rings it twice, the words say what
// it is, and the whole thing fades by itself (`.point`'s fade, main's `POINT_MS`). Nothing loops.

/** The paw's size, and how far it sits from the target's corner so it never covers the words. */
const PAW = 40
const SPACE = 6

export function Point() {
  const [page, setPage] = useState<PointPage | null>(null)
  useEffect(() => window.otty.onPoint(setPage), [])
  if (!page) return null
  const paw = { x: page.x + page.width - SPACE, y: page.y + page.height - SPACE }
  // Words go below the target, or above it near the screen's bottom edge.
  const below = page.y + page.height + PAW + 60 < window.innerHeight
  const box = { left: page.x, top: page.y, width: page.width, height: page.height }
  return (
    // A fresh key per target restarts the ripple and the fade.
    <div key={`${page.x},${page.y},${page.words}`} className={`point${page.risky ? ' point--risky' : ''}`}>
      <div className="point__ring" style={box} aria-hidden="true" />
      <div className="point__ripple" style={box} aria-hidden="true" />
      <m.div
        className="point__paw"
        style={{ left: paw.x, top: paw.y, width: PAW, height: PAW }}
        initial={page.from ? { x: page.from.x - paw.x, y: page.from.y - paw.y, opacity: 0 } : { opacity: 0, scale: 0.6 }}
        animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
        // Otty swims there from the pool: the long glide, the same curve as everything else in the water.
        transition={{ duration: page.from ? T.travel : T.settle, ease: glide }}
      >
        <Icon name="paw" solid />
      </m.div>
      <div className="point__words" role="status" style={below ? { left: page.x, top: page.y + page.height + PAW / 2 + SPACE } : { left: page.x, top: page.y - SPACE, transform: 'translateY(-100%)' }}>
        {page.risky && <Icon name="triangle-warning" />}
        <span>{page.risky ? `Careful: ${page.words}` : page.words}</span>
        {page.shortcut && <kbd className="point__keys">{page.shortcut}</kbd>}
      </div>
    </div>
  )
}
