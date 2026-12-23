import { useEffect, useRef, useState } from 'react'
import type { DocSummary, PouchItem } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { KIND_LABELS, type PebbleKind } from '../../../shared/pebbles'
import { parseChecklist } from '../../../shared/checklist'
import { parseDeck } from '../../../shared/docs/deck'
import { Scaled, usePictures } from '../docs/deck/parts'
import { SlideFace } from '../docs/deck/SlideFace'
import { Icon } from '../components/Icon'
import type { Drawn } from '../draw/render'
import { SlideView } from '../draw/SlideView'

// One kept Pebble on the wall (D-77, Spec 12 Part 3). It's drawn when it scrolls into view, and one drawing runs at a
// time, so a long Pouch never draws everything at once.

export const GLYPH: Record<PebbleKind, string> = { chart: 'chart-histogram', diagram: 'diagram-project', deck: 'presentation', picture: 'picture', doc: 'doc', checklist: 'list-check', page: 'document' }

/** Every drawing waits its turn: one at a time, like Mermaid itself (draw/render.ts). */
let queue: Promise<unknown> = Promise.resolve()
export function drawOne(drawing: PouchItem['drawing'], code: string): Promise<Drawn> {
  // A doc is words, not a drawing (D-87): its stone shows its first lines instead.
  if (drawing === 'doc' || drawing === 'checklist') return Promise.resolve({ kind: 'error', error: drawing })
  const next = queue.then(() => import('../draw/render').then((r) => r.draw(drawing, code)))
  queue = next.catch(() => undefined)
  return next
}

/** A doc's opening words, without its Markdown marks, for its stone. */
export const docLines = (code: string): string =>
  code
    .replace(/^#.*$/m, '')
    .replace(/[#*_`>|[\]]|\(https?:[^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)

/** A kept checklist's first steps, for its stone and card. */
export const listLines = (code: string): string =>
  (parseChecklist(code)?.steps ?? [])
    .slice(0, 6)
    .map((s) => `• ${s.text}`)
    .join('\n')

/** The chat's name, or what the stone says once its chat is gone. */
export const fromWords = (item: PouchItem): string => (item.chatId ? `From “${item.chatTitle}”` : 'From a deleted chat')
const DATE = (ms: number): string => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
export const fromLine = (item: PouchItem): string => `${fromWords(item)} · ${DATE(item.chatAt)}`

export function Stone({ item, onOpen }: { item: PouchItem; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [drawn, setDrawn] = useState<Drawn | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let live = true
    const start = () => {
      void drawOne(item.drawing, item.code)
        .then((d) => live && setDrawn(d))
        .catch(() => live && setDrawn({ kind: 'error', error: 'draw failed' }))
    }
    // jsdom has no IntersectionObserver: draw at once there.
    if (typeof IntersectionObserver === 'undefined') {
      start()
      return () => {
        live = false
      }
    }
    let started = false
    const watch = new IntersectionObserver((entries) => {
      if (started || !entries.some((e) => e.isIntersecting)) return
      started = true
      watch.disconnect()
      start()
    })
    watch.observe(el)
    return () => {
      live = false
      watch.disconnect()
    }
  }, [item.drawing, item.code])

  const kind = KIND_LABELS[item.kind]
  const from = item.chatId ? `from ${item.chatTitle}` : 'from a deleted chat'
  return (
    <button ref={ref} className="stone" aria-label={`${item.title}, ${kind}, ${from}`} title={item.title} onClick={onOpen}>
      <span className="stone__pic">
        {item.drawing === 'doc' ? (
          <span className="stone__doc">{docLines(item.code)}</span>
        ) : item.drawing === 'checklist' ? (
          <span className="stone__doc stone__list">{listLines(item.code)}</span>
        ) : drawn?.kind === 'picture' ? (
          <img src={drawn.dataUrl} alt="" draggable={false} />
        ) : drawn?.kind === 'slides' ? (
          <SlideView page={drawn.pages[0]} className="stone__slide" />
        ) : drawn?.kind === 'error' ? (
          <Icon name={GLYPH[item.kind]} className="stone__glyph" />
        ) : null}
      </span>
      <span className="stone__kind">
        <Icon name={GLYPH[item.kind]} />
        {kind}
      </span>
      <span className="stone__title">{item.title}</span>
      <span className="stone__from">{fromLine(item)}</span>
    </button>
  )
}

function DeckStone({ face }: { face: string }) {
  const deck = parseDeck(face)
  const pictures = usePictures(deck)
  const [first] = deck.slides
  return first ? (
    <Scaled>
      <SlideFace slide={first} theme={deck.theme} picture={first.picture && pictures[first.picture.pebble]} />
    </Scaled>
  ) : null
}

/** A document (D-118): a tiny page of its first words. */
export function DocStone({ doc, onOpen }: { doc: DocSummary; onOpen: () => void }) {
  const kind = doc.kind === 'slides' ? t('Slides') : doc.kind === 'sheet' ? t('Sheet') : t('Doc')
  const glyph = doc.kind === 'slides' ? 'presentation' : doc.kind === 'sheet' ? 'table' : 'document'
  const title = doc.title || t('Untitled')
  return (
    <button className="stone" aria-label={`${title}, ${kind}`} title={title} onClick={onOpen}>
      <span className="stone__pic">
        {doc.face ? <DeckStone face={doc.face} /> : <span className={`stone__doc${doc.kind === 'sheet' ? ' stone__doc--sheet' : ''}`}>{doc.preview}</span>}
      </span>
      <span className="stone__kind">
        <Icon name={glyph} />
        {kind}
      </span>
      <span className="stone__title">{title}</span>
      <span className="stone__from">{DATE(doc.updatedAt)}</span>
    </button>
  )
}
