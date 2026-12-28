import { PAW, touch, type Box } from '../components/PawAt'

// Where a stop's box goes (Spec 15, Part 4), in the tour layer's own coordinates.

const EDGE = 8
/** Show me's numbers: the box starts this far left of the paw's tip, and the tail is 12 wide, 8 tall. */
const LEFT_OF_TIP = 16
const TAIL = 12

export interface Placed {
  left: number
  top: number
  /** The tail's left edge inside the box (`--tail-x`), or none when docked. */
  tail: number | null
  side: 'below' | 'above' | 'dock'
}

type Size = { width: number; height: number }

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

export function boxAt(target: Box | null, layer: Size, box: Size): Placed {
  const dock: Placed = { left: Math.max(EDGE, (layer.width - box.width) / 2), top: Math.max(EDGE, layer.height - EDGE - box.height), tail: null, side: 'dock' }
  if (!target) return dock
  const tip = touch(target, layer.height)
  const left = clamp(tip.x - LEFT_OF_TIP, EDGE, layer.width - EDGE - box.width)
  const tail = clamp(tip.x + PAW.w * 0.3 - left, TAIL, box.width - 18) - TAIL / 2
  // Under the paw, with room for the tail; else above the control; else (as tall as the window) at the bottom.
  const under = tip.y + PAW.h * 0.85 + 8
  if (under + box.height <= layer.height - EDGE) return { left, top: under, tail, side: 'below' }
  const over = target.y - 4 - 8 - box.height
  if (over >= EDGE) return { left, top: over, tail, side: 'above' }
  return dock
}

/** A control that's really on screen: it has a size and nothing hides it. */
function visible(el: Element): boolean {
  if (el.closest('[hidden], [inert]')) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}

export function firstVisible(selectors: string[], root: ParentNode): HTMLElement | null {
  for (const s of selectors) for (const el of root.querySelectorAll<HTMLElement>(s)) if (visible(el)) return el
  return null
}
