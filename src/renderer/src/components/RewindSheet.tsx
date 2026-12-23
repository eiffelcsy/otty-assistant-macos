import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../../shared/i18n'
import type { RewindDone, RewindItem, RewindKind, RewindSheetPlan } from '../../../shared/types'
import { HoldButton } from '../panel/settings/rows'
import { Icon } from './Icon'

// Rewind (D-116): what can't be undone comes first, then what will be, then what Otty learned from it, each with a
// tick. Held, not pressed. Main works the plan out again when a tick changes and before it runs.

function List({ heading, items, danger = false }: { heading: string; items: RewindItem[]; danger?: boolean }) {
  if (!items.length) return null
  return (
    <section className={`rewind-sheet__group${danger ? ' rewind-sheet__group--cannot' : ''}`} aria-label={heading}>
      <h4 className="rewind-sheet__heading">{heading}</h4>
      <ul className="rewind-sheet__list">
        {items.map((i) => (
          <li key={i.key}>
            {danger && <Icon name="triangle-warning" />}
            <span>{i.label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function RewindSheet({ kind, id, onClose }: { kind: RewindKind; id: string; onClose: (changed: boolean) => void }) {
  const [plan, setPlan] = useState<RewindSheetPlan | null | undefined>(undefined)
  const [keep, setKeep] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState<RewindDone | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const close = () => onClose(Boolean(done))

  useEffect(() => {
    let on = true
    void window.otty.planUndo(kind, id, keep).then(
      (p) => on && setPlan(p),
      () => on && setPlan(null)
    )
    return () => {
      on = false
    }
  }, [kind, id, keep])
  useEffect(() => card.current?.focus(), [])

  const will = plan ? [...plan.undo, ...plan.built].sort((a, b) => b.at - a.at) : []
  const count = will.length + (plan?.learned.filter((l) => !keep.includes(l.key)).length ?? 0)
  const run = async () => {
    setRunning(true)
    const result = await window.otty.runUndo(kind, id, keep).catch(() => null)
    setDone(result ?? { line: t('That didn’t work.'), failed: '' })
  }

  return createPortal(
    <div
      className="rewind-sheet"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        close()
      }}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div ref={card} className="rewind-sheet__card" role="dialog" aria-modal="true" aria-label={plan?.title ?? t('Rewind')} tabIndex={-1}>
        <header className="rewind-sheet__head">
          <h3 className="rewind-sheet__title">{plan?.title ?? t('Rewind')}</h3>
          <button type="button" className="icon-btn icon-btn--sm" title={t('Close')} aria-label={t('Close')} onClick={close}>
            <Icon name="cross-small" />
          </button>
        </header>
        {done ? (
          <div className="rewind-sheet__body" role="status">
            <p className="rewind-sheet__done">{done.line}</p>
            {done.failed && <p className="rewind-sheet__failed">{done.failed}</p>}
          </div>
        ) : plan === null || (plan && !count && !plan.cannot.length && !plan.changed.length && !plan.learned.length) ? (
          <p className="rewind-sheet__done">{t('There’s nothing here to undo.')}</p>
        ) : (
          plan && (
            <div className="rewind-sheet__body">
              <List heading={t('Can’t be undone')} items={plan.cannot} danger />
              <List heading={t('Will be undone ({n})', { n: will.length })} items={will} />
              {plan.learned.length > 0 && (
                <section className="rewind-sheet__group" aria-label={t('What Otty learned from it')}>
                  <h4 className="rewind-sheet__heading">{t('What Otty learned from it ({n})', { n: plan.learned.length })}</h4>
                  <ul className="rewind-sheet__list">
                    {plan.learned.map((l) => (
                      <li key={l.key}>
                        <label className="rewind-sheet__tick">
                          <input type="checkbox" className="check" checked={!keep.includes(l.key)} onChange={(e) => setKeep(e.target.checked ? keep.filter((k) => k !== l.key) : [...keep, l.key])} />
                          <span>{l.label}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <List heading={t('Left as it is, because it’s changed since')} items={plan.changed} />
            </div>
          )
        )}
        <footer className="rewind-sheet__foot">
          {done || !count ? (
            <button type="button" className="btn btn--soft btn--small" onClick={close}>
              {t('Done')}
            </button>
          ) : (
            <>
              <span className="rewind-sheet__hint">{t('Hold to rewind')}</span>
              <HoldButton label={t('Rewind')} disabled={running} onDone={() => void run()} />
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body
  )
}
