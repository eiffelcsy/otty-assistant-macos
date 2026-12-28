import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { Otter } from '../components/Otter'
import { readProgress } from './progress'
import type { Part } from './steps'

/** Settings › Show me around (Spec 15, Part 3): start or carry on, or pick a part. */
export function TourPage({ parts, onTour }: { parts: Part[]; onTour: (stopId?: string) => void }) {
  const { seen, at } = readProgress(parts)
  const left = at ? parts.find((p) => p.stops.some((s) => s.id === at)) : undefined
  const all = seen.length === parts.length
  return (
    <>
      <div className="set-group__box tour-page__start">
        <Otter size={64} />
        <div className="tour-page__words">
          <p>{t('Otty points at one thing at a time, right here in this window. Press what it points at, or press Next.')}</p>
          <div className="tour-page__buttons">
            <button className="btn btn--primary btn--small" onClick={() => onTour(at)}>
              {left ? t('Carry on from {part}', { part: left.title }) : all ? t('Start again') : t('Start the tour')}
            </button>
            {left && (
              <button className="btn btn--quiet btn--small" onClick={() => onTour()}>
                {t('Start again')}
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="set-group" role="group" aria-label={t('Or pick a part')}>
        <div className="set-group__label">{t('Or pick a part')}</div>
        <div className="set-group__box">
          {parts.map((p) => (
            <button key={p.id} className="set-row set-row--tap" onClick={() => onTour(p.stops[0].id)}>
              <Icon name={p.icon} className="set-row__glyph" />
              <span className="set-row__text">
                <span className="set-row__title">{p.title}</span>
                <span className="set-row__desc">{p.line}</span>
              </span>
              {seen.includes(p.id) ? (
                <span className="tour-page__seen" role="img" aria-label={t('Seen')} title={t('Seen')}>
                  <Icon name="check" />
                </span>
              ) : (
                <Icon name="angle-small-right" className="set-row__chevron" />
              )}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
