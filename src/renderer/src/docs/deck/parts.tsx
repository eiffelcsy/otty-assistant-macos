import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { OttyDeck } from '../../../../shared/docs/deck'
import { drawOne } from '../../pouch/Stone'
import { keptPebble } from '../DocMarkdown'
import { SlideFace } from './SlideFace'
import { SLIDE_CSS } from './slideCss'

// What a deck needs around its slides: scaling one to its box, its pictures, and pages for Present and PDF.

/** A slide drawn at full size and scaled to the width it's given. */
export function Scaled({ children, className = '' }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const outer = box.current
    if (!outer) return
    const fit = () => inner.current && (inner.current.style.transform = `scale(${outer.clientWidth / 1280})`)
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    watch.observe(outer)
    return () => watch.disconnect()
  }, [])
  return (
    <div ref={box} className={`deck-scaled ${className}`}>
      <style href="oslide" precedence="default">
        {SLIDE_CSS}
      </style>
      <div ref={inner} className="deck-scaled__page">
        {children}
      </div>
    </div>
  )
}

export interface Drawing {
  dataUrl: string
  width: number
  height: number
}

/** A kept drawing as a picture, or null when it's gone or can't be drawn. */
export async function drawingOf(pebble: string): Promise<Drawing | null> {
  const [answerId, index] = pebble.split(':')
  const kept = await keptPebble(answerId, Number(index))
  if (!kept) return null
  const d = await drawOne(kept.drawing, kept.code)
  return d.kind === 'picture' ? { dataUrl: d.dataUrl, width: d.width, height: d.height } : null
}

/** Each picture a deck names, as it's drawn. */
export function usePictures(deck: OttyDeck): Record<string, string | null> {
  const wanted = deck.slides.flatMap((s) => s.picture?.pebble ?? []).join(' ')
  const [found, setFound] = useState<Record<string, string | null>>({})
  useEffect(() => {
    let live = true
    for (const p of wanted.split(' ').filter(Boolean))
      void drawingOf(p)
        .catch(() => null)
        .then((d) => live && setFound((f) => ({ ...f, [p]: d?.dataUrl ?? null })))
    return () => {
      live = false
    }
  }, [wanted])
  return found
}

/** Each slide as a page of its own HTML, with nothing to fetch. */
export async function slidePages(deck: OttyDeck): Promise<string[]> {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const pages = []
  for (const s of deck.slides) {
    const picture = s.picture ? ((await drawingOf(s.picture.pebble))?.dataUrl ?? null) : null
    pages.push(renderToStaticMarkup(<SlideFace slide={s} theme={deck.theme} picture={picture} />))
  }
  return pages
}

/** A whole document of them, one a printed page. The policy means it can load nothing but what's inside it. */
export const pageHtml = (slides: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>@page{size:1280px 720px;margin:0}html,body{margin:0;padding:0}.oslide{break-after:page}.oslide:last-child{break-after:auto}${SLIDE_CSS}</style></head><body>${slides}</body></html>`

export async function present(deck: OttyDeck): Promise<void> {
  const pages = await slidePages(deck)
  await window.otty.showDrawing({ kind: 'slides', pages: pages.map(pageHtml), notes: deck.slides.map((s) => (s.notes ? [s.notes] : [])), present: true })
}
