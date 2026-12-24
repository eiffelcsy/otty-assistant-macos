import { useEffect, useState } from 'react'
import type { DrawingView } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { SlideView } from '../draw/SlideView'
import { Markdown } from '../panel/Markdown'
import { docFacts } from '../../../shared/doc'
import { t } from '../../../shared/i18n'

/**
 * The bigger view for a drawing (D-30): a picture filling the window, or slides one at a time. Present opens it
 * full screen. ← → (and Space, Page Up / Down) move between slides, N shows the speaker notes, and Esc closes it.
 */
export function Viewer() {
  const [view, setView] = useState<DrawingView | null>(null)
  const [at, setAt] = useState(0)
  const [notes, setNotes] = useState(false)
  /** A made picture or a page: a click shows it at its full size, to scroll over (D-120). */
  const [zoomed, setZoomed] = useState(false)

  useEffect(() => {
    void window.otty.viewerContent().then(setView)
  }, [])

  const count = view?.kind === 'slides' ? view.pages.length : 0
  // Presenting: the counter goes once the pointer and the slides have been still a moment.
  const [still, setStill] = useState(false)
  const [moved, setMoved] = useState(0)
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- shown again for the move that just happened
    setStill(false)
    const gone = setTimeout(() => setStill(true), 2500)
    return () => clearTimeout(gone)
  }, [at, moved])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return void window.otty.closeViewer()
      if (!count) return
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) setAt((i) => Math.min(count - 1, i + 1))
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) setAt((i) => Math.max(0, i - 1))
      else if (e.key === 'Home') setAt(0)
      else if (e.key === 'End') setAt(count - 1)
      else if (e.key.toLowerCase() === 'n') setNotes((v) => !v)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [count])

  if (!view) return <div className="viewer" />

  if (view.kind === 'doc') {
    // D-87: a report in a reading column. Its sources are names, never links: the viewer opens nothing.
    const { sources } = docFacts(view.text)
    return (
      <div className="viewer viewer--doc">
        <article className="viewer__doc">
          <Markdown text={view.text} />
          {sources.length > 0 && (
            <section className="viewer__sources" aria-label={t('Sources')}>
              <h2>{t('Sources')}</h2>
              <ol>
                {sources.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </section>
          )}
        </article>
        <button className="viewer__close" title={t('Close (Esc)')} onClick={() => void window.otty.closeViewer()}>
          <Icon name="cross-small" />
        </button>
      </div>
    )
  }

  if (view.kind === 'picture') {
    return (
      <div className={`viewer viewer--picture${zoomed ? ' viewer--zoomed' : ''}`}>
        {view.made ? (
          <button className="viewer__zoom" title={zoomed ? t('Fit the window') : t('Zoom in')} aria-pressed={zoomed} onClick={() => setZoomed((z) => !z)}>
            <img src={view.dataUrl} alt={t('A picture Otty made')} />
          </button>
        ) : (
          <img src={view.dataUrl} alt={view.screenshot ? t('Your snip') : t('Drawing by Otty')} />
        )}
        <button className="viewer__close" title={t('Close (Esc)')} onClick={() => void window.otty.closeViewer()}>
          <Icon name="cross-small" />
        </button>
      </div>
    )
  }

  const note = view.notes[at] ?? []
  return (
    <div className={`viewer viewer--slides${notes ? ' viewer--notes' : ''}${view.present ? ' viewer--present' : ''}${still ? ' viewer--still' : ''}`} onMouseMove={() => setMoved((n) => n + 1)}>
      {/* A click moves on, as in any slide show; the keys and the arrows below do the same. */}
      <div className="viewer__stage" onClick={() => view.present && setAt((i) => Math.min(count - 1, i + 1))}>
        <SlideView page={view.pages[at]} className="viewer__slide" />
      </div>
      {notes && (
        <div className="viewer__notes">{note.length ? note.map((n, i) => <p key={i}>{n}</p>) : <p className="viewer__muted">{t('No notes for this slide.')}</p>}</div>
      )}
      <div className="viewer__bar">
        <button title={t('Previous (←)')} disabled={at === 0} onClick={() => setAt((i) => Math.max(0, i - 1))}>
          <Icon name="arrow-left" />
        </button>
        <span>
          {at + 1} / {count}
        </span>
        <button title={t('Next (→)')} disabled={at === count - 1} onClick={() => setAt((i) => Math.min(count - 1, i + 1))}>
          <Icon name="arrow-right" />
        </button>
        <button title={t('Speaker notes (N)')} aria-pressed={notes} onClick={() => setNotes((v) => !v)}>
          {t('Notes')}
        </button>
        <button title={t('Close (Esc)')} onClick={() => void window.otty.closeViewer()}>
          <Icon name="cross-small" />
        </button>
      </div>
    </div>
  )
}
