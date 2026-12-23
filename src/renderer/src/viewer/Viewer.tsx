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
            <section className="viewer__sources" aria-label="Sources">
              <h2>Sources</h2>
              <ol>
                {sources.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </section>
          )}
        </article>
        <button className="viewer__close" title="Close (Esc)" onClick={() => void window.otty.closeViewer()}>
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
          <img src={view.dataUrl} alt={view.screenshot ? 'Your screenshot' : 'Drawing by Otty'} />
        )}
        <button className="viewer__close" title="Close (Esc)" onClick={() => void window.otty.closeViewer()}>
          <Icon name="cross-small" />
        </button>
      </div>
    )
  }

  const note = view.notes[at] ?? []
  return (
    <div className={`viewer viewer--slides${notes ? ' viewer--notes' : ''}`}>
      <SlideView page={view.pages[at]} className="viewer__slide" />
      {notes && (
        <div className="viewer__notes">{note.length ? note.map((n, i) => <p key={i}>{n}</p>) : <p className="viewer__muted">No notes for this slide.</p>}</div>
      )}
      <div className="viewer__bar">
        <button title="Previous (←)" disabled={at === 0} onClick={() => setAt((i) => Math.max(0, i - 1))}>
          <Icon name="arrow-left" />
        </button>
        <span>
          {at + 1} / {count}
        </span>
        <button title="Next (→)" disabled={at === count - 1} onClick={() => setAt((i) => Math.min(count - 1, i + 1))}>
          <Icon name="arrow-right" />
        </button>
        <button title="Speaker notes (N)" aria-pressed={notes} onClick={() => setNotes((v) => !v)}>
          Notes
        </button>
        <button title="Close (Esc)" onClick={() => void window.otty.closeViewer()}>
          <Icon name="cross-small" />
        </button>
      </div>
    </div>
  )
}
