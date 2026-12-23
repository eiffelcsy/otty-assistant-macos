import { useRef, type DragEvent, type MouseEvent } from 'react'
import { exportOf } from '../draw/exportOf'
import type { Drawn } from '../draw/render'

/** How long main's file is trusted before it's made again. Main drops it after ten minutes. */
const FRESH_MS = 5 * 60_000
const INTENT_MS = 150

/**
 * Drag a kept thing out as a real file (D-121). The file is made on a resting pointer or a press, so the drag can
 * start at once. The press's own movement threshold is the system's.
 */
export function useDragOut(id: string, index: number, title: string, version: string, drawn: Drawn | null) {
  const made = useRef<{ key: string; at: number }>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const prepare = async (el: Element) => {
    const key = `${version}:${drawn?.kind ?? ''}`
    if (made.current?.key === key && Date.now() - made.current.at < FRESH_MS) return
    made.current = { key, at: Date.now() }
    const { x, y, width, height } = el.getBoundingClientRect()
    const drawing = drawn ? await exportOf(drawn, title) : null
    const ok = await window.otty.prepareKept(id, index, { rect: { x, y, width, height }, ...(drawing ? { drawing } : {}) }).catch(() => false)
    if (!ok) made.current = null
  }
  const picture = (el: Element) => el.querySelector('[data-ghost]') ?? el

  return {
    draggable: true,
    onPointerEnter: (e: MouseEvent<Element>) => {
      const el = picture(e.currentTarget)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void prepare(el), INTENT_MS)
    },
    onPointerLeave: () => clearTimeout(timer.current),
    onPointerDown: (e: MouseEvent<Element>) => void prepare(picture(e.currentTarget)),
    onDragStart: (e: DragEvent) => {
      e.preventDefault()
      window.otty.dragKept(id, index)
    }
  }
}
