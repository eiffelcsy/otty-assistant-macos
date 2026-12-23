import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Change } from '../../../../shared/docs/blocks'
import { applyDeck, CAPS, fitOf, LAYOUTS, newId, newSlide, parseDeck, serializeDeck, THEMES, type DeckLayout, type DeckSlide, type DeckTheme, type OttyDeck } from '../../../../shared/docs/deck'
import { t } from '../../../../shared/i18n'
import type { PouchItem } from '../../../../shared/types'
import { Icon } from '../../components/Icon'
import { MenuButton } from '../../components/MenuButton'
import { present, Scaled, usePictures } from './parts'
import { SlideFace, type SlideEdit } from './SlideFace'

// Slides on their document page (D-118b): a strip of thumbnails, the slide on show, its notes, and Otty's changes
// slide by slide.

const STEPS = 200
/** Typing within this of the last keystroke on a slide is one step of Undo, as in a document. */
const RUN_MS = 500

const layoutName = (l: DeckLayout): string =>
  ({ title: t('Title slide'), bullets: t('Bullets'), two: t('Two columns'), picture: t('Picture'), chart: t('Chart'), table: t('Table'), quote: t('Quote'), section: t('Section') })[l]
const themeName = (n: DeckTheme): string => ({ paper: t('Paper'), water: t('Water'), night: t('Night'), plain: t('Plain') })[n]

/** The same words, laid out another way. */
export function relayout(s: DeckSlide, layout: DeckLayout): DeckSlide {
  const { body, left, right, sub, ...rest } = s
  const words = [...(body ?? []), ...(left ?? []), ...(right ?? [])].filter((l) => l.trim())
  const all = words.length ? words : sub?.trim() ? [sub] : ['']
  const out: DeckSlide = { ...rest, layout }
  if (layout === 'title' || layout === 'section') return { ...out, sub: words.join(' ') || (sub ?? '') }
  if (layout === 'two') return { ...out, left: s.layout === 'two' ? left : all.slice(0, CAPS.lines), right: s.layout === 'two' ? right : [''] }
  if (layout === 'quote') return { ...out, body: all.slice(0, CAPS.lines), ...(words.length && sub ? { sub } : {}) }
  if (layout === 'chart') return { ...out, body: all }
  if (layout === 'table') return { ...out, body: all, table: s.table ?? { columns: ['', ''], rows: [['', '']] } }
  return { ...out, body: all.slice(0, CAPS.lines) }
}

/** A drawn sample of each layout, for the menu. */
const sample = (layout: DeckLayout): DeckSlide =>
  relayout({ id: layout, layout: 'bullets', title: t('Title'), sub: t('A line under it'), body: [t('A point'), t('A point')], chart: { type: 'bar', labels: ['A', 'B', 'C'], series: [{ name: '', values: [3, 5, 4] }] } }, layout)

interface Item {
  slide: DeckSlide
  /** Its place in the deck as it is now; -1 for one Otty would add. */
  index: number
  change?: Change
  was?: DeckSlide
}

/** The deck as Otty would have it, with what it would take away still in its place. */
function withChanges(body: string, deck: OttyDeck, changes: Change[]): { theme: DeckTheme; items: Item[] } {
  const next = changes.length ? parseDeck(applyDeck(body, changes, new Set(changes.map((c) => c.id)))) : deck
  const items: Item[] = next.slides.map((slide) => {
    const change = changes.find((c) => c.id !== 'theme' && c.id.slice(1) === slide.id)
    return { slide, index: deck.slides.findIndex((s) => s.id === slide.id), change, was: change?.before ? (JSON.parse(change.before) as DeckSlide) : undefined }
  })
  for (const c of changes.filter((c) => c.kind === 'remove')) items.splice(Math.min(c.at, items.length), 0, { slide: JSON.parse(c.before!) as DeckSlide, index: c.at, change: c })
  return { theme: next.theme, items }
}

const changeName = (c: Change): string => (c.kind === 'add' ? t('Added by Otty') : c.kind === 'remove' ? t('Removed by Otty') : c.kind === 'move' ? t('Moved by Otty') : t('Changed by Otty'))

interface Props {
  body: string
  onChange: (body: string) => void
  changes?: Change[]
  onDecide?: (ids: string[], keep: boolean) => void
  /** The words of the slide in hand, for a long deck. */
  onFocusSlide?: (text: string) => void
  readOnly?: boolean
  /** The window's width: the strip sits beside from 980, and under 640 the slides stack. */
  width: number
}

export function DeckEditor({ body, onChange, changes = [], onDecide, onFocusSlide, readOnly, width }: Props) {
  const deck = useMemo(() => parseDeck(body), [body])
  const { theme, items } = useMemo(() => withChanges(body, deck, changes), [body, deck, changes])
  const pictures = usePictures({ theme, slides: items.map((i) => i.slide) })
  const narrow = width < 640
  const [picked, setPicked] = useState('')
  const [opened, setOpened] = useState(false)
  const at = Math.max(0, items.findIndex((i) => i.slide.id === picked))
  const item = items[at] as Item | undefined
  const strip = useRef<HTMLOListElement>(null)
  const dragged = useRef(-1)
  const refocus = useRef<string | null>(null)

  const slideText = item ? [item.slide.title, item.slide.sub, ...(item.slide.body ?? [])].filter(Boolean).join('\n') : ''
  useEffect(() => {
    onFocusSlide?.(slideText)
  }, [slideText, onFocusSlide])
  // A moved thumbnail keeps the keyboard.
  useEffect(() => {
    if (!refocus.current) return
    strip.current?.querySelector<HTMLElement>(`[data-slide="${refocus.current}"]`)?.focus()
    refocus.current = null
  })

  const root = useRef<HTMLDivElement>(null)
  const past = useRef<string[]>([])
  const future = useRef<string[]>([])
  const typed = useRef({ id: '', at: 0 })
  /** `typing` is the slide being typed on: a run of keystrokes there is one step. */
  const save = (next: OttyDeck, typing = '') => {
    // eslint-disable-next-line react/purity -- only ever called from a key or a click
    const now = performance.now()
    const run = typing !== '' && typed.current.id === typing && now - typed.current.at < RUN_MS
    typed.current = { id: typing, at: now }
    if (!run) past.current = [...past.current.slice(1 - STEPS), body]
    future.current = []
    onChange(serializeDeck(next))
  }
  const setSlides = (slides: DeckSlide[]) => save({ ...deck, slides })
  const update = (id: string, fn: (s: DeckSlide) => DeckSlide, typing = '') => save({ ...deck, slides: deck.slides.map((s) => (s.id === id ? fn(s) : s)) }, typing)
  useEffect(() => {
    if (readOnly) return
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.isComposing || e.key.toLowerCase() !== 'z') return
      // Another box's own Undo is left to it.
      if (e.target !== document.body && !root.current?.contains(e.target as Node)) return
      e.preventDefault()
      const step = (e.shiftKey ? future : past).current.pop()
      if (step === undefined) return
      ;(e.shiftKey ? past : future).current.push(body)
      typed.current = { id: '', at: 0 }
      onChange(step)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [body, onChange, readOnly])
  const add = (slide: DeckSlide, after: number) => {
    if (deck.slides.length >= CAPS.slides) return
    setSlides([...deck.slides.slice(0, after + 1), slide, ...deck.slides.slice(after + 1)])
    setPicked(slide.id)
  }
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= deck.slides.length || from === to) return
    const slides = [...deck.slides]
    const [s] = slides.splice(from, 1)
    slides.splice(to, 0, s)
    refocus.current = s.id
    setSlides(slides)
  }

  const editOf = (id: string): SlideEdit => ({
    title: (title) => update(id, (s) => ({ ...s, title }), id),
    sub: (sub) => update(id, (s) => ({ ...s, sub }), id),
    lines: (field, lines) => update(id, (s) => ({ ...s, [field]: lines }), id),
    cell: (row, column, value) =>
      update(id, (s) => {
        const set = (cells: string[]) => cells.map((c, i) => (i === column ? value : c))
        const table = s.table!
        return { ...s, table: row < 0 ? { ...table, columns: set(table.columns) } : { ...table, rows: table.rows.map((r, i) => (i === row ? set(r) : r)) } }
      }, id)
  })
  const face = (i: Item, edit = false) => (
    <SlideFace key={i.slide.id} slide={i.slide} theme={theme} picture={i.slide.picture && pictures[i.slide.picture.pebble]} was={i.change && i.change.kind !== 'add' && i.change.kind !== 'remove' ? i.was : undefined} edit={edit ? editOf(i.slide.id) : undefined} />
  )

  const themeChange = changes.find((c) => c.id === 'theme')
  const decide = (c: Change, words: string) =>
    onDecide && (
      <div className="deck-change" role="group" aria-label={words}>
        <span className="deck-change__words">{words}</span>
        <button className="icon-btn icon-btn--sm" title={t('Keep this change')} aria-label={t('Keep this change')} onClick={() => onDecide([c.id], true)}>
          <Icon name="check" />
        </button>
        <button className="icon-btn icon-btn--sm" title={t('Leave it as it was')} aria-label={t('Leave it as it was')} onClick={() => onDecide([c.id], false)}>
          <Icon name="cross-small" />
        </button>
      </div>
    )

  const newButton = !readOnly && (
    <button className="btn btn--quiet btn--small deck-new" disabled={deck.slides.length >= CAPS.slides} onClick={() => add(newSlide(), deck.slides.length - 1)}>
      <Icon name="plus-small" />
      {t('New slide')}
    </button>
  )

  if (!item)
    return (
      <div className="deck deck--empty" ref={root}>
        <p>{t('No slides yet')}</p>
        {newButton}
      </div>
    )

  const editable = !readOnly && !item.change
  const over = (s: DeckSlide) =>
    fitOf(s).over && (
      <span className="deck-thumb__warn" title={t('Too much on this slide')} role="img" aria-label={t('Too much on this slide')}>
        <Icon name="exclamation" />
      </span>
    )
  const thumb = (i: Item, n: number): ReactNode => (
    <li key={`${i.change?.kind === 'remove' ? 'gone:' : ''}${i.slide.id}`} className={`deck-thumb${n === at ? ' deck-thumb--on' : ''}${i.change ? ` deck-thumb--changed deck-thumb--${i.change.kind}` : ''}`}>
      <button
        data-slide={i.slide.id}
        {...(i.change ? { 'data-change': i.change.id } : {})}
        aria-current={n === at}
        aria-label={[t('Slide {n}', { n: n + 1 }), i.slide.title, i.change && changeName(i.change)].filter(Boolean).join(', ')}
        aria-keyshortcuts={editable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
        draggable={!readOnly && !i.change && !narrow}
        onDragStart={(e) => {
          dragged.current = i.index
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragOver={(e) => dragged.current >= 0 && e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          move(dragged.current, i.index)
          dragged.current = -1
        }}
        onDragEnd={() => (dragged.current = -1)}
        onFocus={() => !narrow && setPicked(i.slide.id)}
        onClick={() => {
          setPicked(i.slide.id)
          setOpened(true)
        }}
        onKeyDown={(e) => {
          const by = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0
          if (!by) return
          e.preventDefault()
          if (e.altKey) {
            if (!readOnly && !i.change) move(i.index, i.index + by)
          } else strip.current?.querySelector<HTMLElement>(`li:nth-child(${n + 1 + by}) button`)?.focus()
        }}
      >
        <Scaled>{face(i)}</Scaled>
      </button>
      <span className="deck-thumb__n" aria-hidden="true">
        {n + 1}
      </span>
      {over(i.slide)}
    </li>
  )

  const thumbs = (
    <ol className="deck-strip" ref={strip} aria-label={t('Slides')}>
      {items.map(thumb)}
      {newButton && <li className="deck-strip__new">{newButton}</li>}
    </ol>
  )

  if (narrow && !opened)
    return (
      <div className="deck deck--stack" ref={root}>
        {themeChange && decide(themeChange, t('Theme: {name}', { name: themeName(theme) }))}
        {thumbs}
      </div>
    )

  return (
    <div ref={root} className={`deck deck--${narrow ? 'narrow' : width < 980 ? 'mid' : 'wide'}`}>
      {!narrow && thumbs}
      <div className="deck-stage">
        <div className="deck-tools" role="toolbar" aria-label={t('Slide')}>
          {narrow && (
            <button className="icon-btn icon-btn--sm" title={t('All slides')} aria-label={t('All slides')} onClick={() => setOpened(false)}>
              <Icon name="angle-small-left" />
            </button>
          )}
          <span className="deck-tools__n">{t('{n} of {total}', { n: at + 1, total: items.length })}</span>
          {!readOnly && (
            <>
              {editable && (
                <>
                  <MenuButton glyph="apps" label={t('Layout')} className="deck-menu">
                    {(close) => (
                      <div className="deck-layouts">
                        {LAYOUTS.filter((l) => l !== 'chart' || item.slide.chart).map((l) => (
                          <button key={l} className={`menu__item deck-layout${item.slide.layout === l ? ' deck-layout--on' : ''}`} role="menuitemradio" aria-checked={item.slide.layout === l} onClick={() => (close(), update(item.slide.id, (s) => relayout(s, l)))}>
                            <Scaled>
                              <SlideFace slide={sample(l)} theme={theme} />
                            </Scaled>
                            <span>{layoutName(l)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </MenuButton>
                </>
              )}
              <MenuButton glyph="palette" label={t('Theme')} className="deck-menu">
                {(close) =>
                  (Object.keys(THEMES) as DeckTheme[]).map((n) => (
                    <button key={n} className="menu__item deck-theme" role="menuitemradio" aria-checked={deck.theme === n} onClick={() => (close(), save({ ...deck, theme: n }))}>
                      <span className="deck-theme__swatch" style={{ background: `linear-gradient(160deg, ${THEMES[n].bg}, ${THEMES[n].bg2})`, color: THEMES[n].accent }} />
                      {themeName(n)}
                      {deck.theme === n && <Icon name="check" />}
                    </button>
                  ))
                }
              </MenuButton>
              {editable && (
                <>
                  <MenuButton glyph="picture" label={t('Add picture')} className="deck-menu">
                    {(close) => <Pictures onPick={(pebble) => (close(), update(item.slide.id, (s) => ({ ...relayout(s, 'picture'), picture: { pebble } })))} />}
                  </MenuButton>
                  <button className="icon-btn icon-btn--sm" title={t('Duplicate')} aria-label={t('Duplicate')} onClick={() => add({ ...item.slide, id: newId() }, item.index)}>
                    <Icon name="duplicate" />
                  </button>
                  <button
                    className="icon-btn icon-btn--sm"
                    title={t('Delete slide')}
                    aria-label={t('Delete slide')}
                    onClick={() => {
                      setPicked((items[at + 1] ?? items[at - 1])?.slide.id ?? '')
                      setSlides(deck.slides.filter((s) => s.id !== item.slide.id))
                    }}
                  >
                    <Icon name="trash" />
                  </button>
                </>
              )}
            </>
          )}
          <button className="icon-btn icon-btn--sm" title={t('Present')} aria-label={t('Present')} onClick={() => void present({ theme, slides: items.filter((i) => i.change?.kind !== 'remove').map((i) => i.slide) })}>
            <Icon name="play" />
          </button>
        </div>
        {themeChange && decide(themeChange, t('Theme: {name}', { name: themeName(theme) }))}
        {item.change && decide(item.change, changeName(item.change))}
        <div className={`deck-slide${item.change?.kind === 'remove' ? ' deck-slide--gone' : ''}`}>
          <Scaled>{face(item, editable)}</Scaled>
        </div>
        {fitOf(item.slide).over && <p className="deck-warn">{t('Too much on this slide')}</p>}
        <textarea
          key={item.slide.id}
          className="field deck-notes"
          aria-label={t('Notes for you')}
          placeholder={t('Notes for you')}
          value={item.slide.notes ?? ''}
          readOnly={!editable}
          maxLength={CAPS.notes}
          onChange={(e) =>
            update(item.slide.id, ({ notes: _old, ...s }) => ({ ...s, ...(e.target.value ? { notes: e.target.value } : {}) }), item.slide.id)
          }
        />
      </div>
    </div>
  )
}

/** The drawings kept in the Pouch, to put on a slide. */
function Pictures({ onPick }: { onPick: (pebble: string) => void }) {
  const [list, setList] = useState<PouchItem[] | null>(null)
  useEffect(() => {
    void window.otty.pouch().then((p) => setList(p.filter((i) => i.drawing === 'mermaid' || i.drawing === 'svg')), () => setList([]))
  }, [])
  return (
    <div className="deck-pictures">
      {list?.map((i) => (
        <button key={`${i.answerId}:${i.index}`} className="menu__item" role="menuitem" onClick={() => onPick(`${i.answerId}:${i.index}`)}>
          {i.title}
        </button>
      ))}
      {list?.length === 0 && <p className="deck-pictures__none">{t('Keep a chart or a diagram in your Pouch first.')}</p>}
    </div>
  )
}
