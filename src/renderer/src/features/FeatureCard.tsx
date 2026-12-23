import { useState } from 'react'
import type { FeatureCard as Card } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { Kit } from './Kit'
import { canWords, useFeatures, usePage } from './useFeatures'

// The card under an answer that built a feature (D-55): a live preview, what it can do, and the user's say.

export function FeatureCard({ card, onChangeIt }: { card: Card; onChangeIt?: (name: string) => void }) {
  const [list, setList] = useFeatures(card.version)
  const made = list?.find((f) => f.id === card.id)
  const added = made && made.state !== 'draft'
  const done = added && made.version === card.version
  const offered = card.state === 'ready' && made?.versions.some((v) => v.n === card.version) && !done
  // A version set aside, or a newer one now running, leaves only a line.
  const stale = card.state === 'ready' && list !== null && !offered && !done
  const { view, press } = usePage(card.id, card.version, card.state === 'ready' && !stale && list !== null)
  // By version, so a newer one is offered again.
  const [skippedAt, setSkipped] = useState<number | null>(null)
  const skipped = skippedAt === card.version
  const change = (action: 'add' | 'dismiss') => void window.otty.changeFeature(card.id, action, card.version).then((l) => l && setList(l), () => {})

  if (card.state === 'building')
    return (
      <div className="feature-card feature-card--quiet" role="status">
        <Icon name="apps" />
        <span>{card.name ? t('Changing “{name}”…', { name: card.name }) : t('Building it. This takes a minute or two.')}</span>
      </div>
    )
  if (card.state === 'failed')
    return (
      <div className="feature-card feature-card--quiet">
        <Icon name="info" />
        <span>{t('Otty couldn’t get it to work. Try asking for something simpler.')}</span>
      </div>
    )
  if (skipped || stale)
    return (
      <div className="feature-card feature-card--quiet">
        <Icon name={card.icon} />
        <span>{skipped || !made ? t('“{name}” wasn’t added.', { name: card.name }) : t('An older version of “{name}”.', { name: card.name })}</span>
      </div>
    )
  return (
    <section className="feature-card" aria-label={card.name}>
      <header className="feature-card__head">
        <Icon name={card.icon} />
        <span className="feature-card__name">{card.name}</span>
        <span className="feature-card__tag">{done ? (card.version > 1 ? t('Updated') : t('Added')) : t('Preview')}</span>
      </header>
      {card.about && <p className="feature-card__about">{card.about}</p>}
      <div className="feature-card__preview">{view && ('tree' in view ? <Kit node={view.tree} onEvent={press} /> : <p className="kit-empty">{t('The preview stopped. Ask Otty to change it.')}</p>)}</div>
      <div className="feature-card__can">
        {card.uses.length > 0 && <p>{t('It can: {list}', { list: canWords(card.uses) })}</p>}
        <p>{t('It can’t see your chats, files or the web.')}</p>
        {card.outside && <p>{t('This chat holds text from elsewhere, so only your own words went into building it.')}</p>}
      </div>
      {offered && (
        <div className="feature-card__actions">
          <button className="btn btn--primary btn--small" onClick={() => change('add')}>
            {added ? t('Update') : t('Add it')}
          </button>
          {onChangeIt && (
            <button className="btn btn--soft btn--small" onClick={() => onChangeIt(card.name)}>
              {t('Change something…')}
            </button>
          )}
          <button
            className="btn btn--quiet btn--small"
            onClick={() => {
              setSkipped(card.version)
              change('dismiss')
            }}
          >
            {t('Not now')}
          </button>
        </div>
      )}
    </section>
  )
}
