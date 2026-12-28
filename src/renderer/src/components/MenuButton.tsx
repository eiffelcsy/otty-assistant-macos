import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/** A 28 px icon button that opens a small menu over it (D-85); a click away or Esc closes it. */
export function MenuButton({
  glyph,
  label,
  className = '',
  trigger,
  children
}: {
  glyph: string
  label: string
  className?: string
  /** A button that isn't the usual icon one, with its own words. */
  trigger?: { className: string; content: React.ReactNode }
  children: (close: () => void) => React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  // Menus open upwards; one that would be cut off at the top opens below instead. Closing unmounts it, which resets this.
  useLayoutEffect(() => {
    const el = menu.current
    if (!open || !el) return
    let scroller = el.parentElement
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    const edge = scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight }
    // A full-bleed screen's header lies over the top of what scrolls.
    const header = el.closest('.frame__main--full')?.querySelector(':scope > .panel__header')
    if (el.getBoundingClientRect().top >= Math.max(edge.top, header?.getBoundingClientRect().bottom ?? 0)) return
    el.classList.add('menu-btn__menu--down')
    if (el.getBoundingClientRect().bottom > edge.bottom) el.scrollIntoView({ block: 'nearest' })
  }, [open])
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div className={`menu-btn ${className}`} ref={box}>
      <button type="button" className={trigger?.className ?? 'icon-btn icon-btn--sm'} title={label} aria-label={label} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
        {trigger?.content ?? <Icon name={glyph} />}
      </button>
      {open && (
        <div className="menu menu-btn__menu" role="menu" ref={menu}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}
