import type { DrawingExport } from '../../../shared/types'
import type { Drawn } from './render'

/** A drawn thing as main takes it: to copy, save or drag out. Null when it didn't draw. */
export async function exportOf(drawn: Drawn, name: string): Promise<DrawingExport | null> {
  if (drawn.kind === 'error') return null
  if (drawn.kind === 'slides') return { kind: 'slides', html: drawn.html, name }
  if (drawn.page) return { kind: 'page', ...drawn.page, name }
  if (drawn.by !== undefined) return { kind: 'image', src: drawn.dataUrl, by: drawn.by, name }
  const background = (await import('./render')).theme().surface
  return { kind: 'picture', svg: drawn.dataUrl, width: drawn.width, height: drawn.height, background, name }
}
