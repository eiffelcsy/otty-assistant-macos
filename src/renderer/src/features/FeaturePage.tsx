import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { Otter } from '../components/Otter'
import { HoldButton } from '../panel/settings/rows'
import { Kit } from './Kit'
import { useFeatures, usePage } from './useFeatures'

// A feature's own screen (D-55): its tree in one reading column, or what to do when it stopped working.

export function FeaturePage({ id, onAsk }: { id: string; onAsk: (words: string) => void }) {
  const [list, setList] = useFeatures()
  const made = list?.find((f) => f.id === id)
  const { view, press } = usePage(id, null)
  const earlier = made?.versions.filter((v) => v.n < made.version).at(-1)
  const change = (action: 'add' | 'on' | 'remove', version = made?.version ?? 1) =>
    void window.otty.changeFeature(id, action, version).then((l) => l && setList(l), () => {})

  if (made?.state === 'broken')
    return (
      <div className="feature-page">
        <div className="feature-page__column feature-page__column--broken">
          <Otter state="oops" size={72} />
          <p role="alert">{t('“{name}” stopped working, so Otty turned it off.', { name: made.name })}</p>
          <div className="feature-page__fix">
            {earlier && (
              <button
                className="btn btn--primary btn--small"
                onClick={() => void window.otty.changeFeature(id, 'add', earlier.n).then(() => change('on', earlier.n))}
              >
                {t('Go back a version')}
              </button>
            )}
            <button className="btn btn--soft btn--small" onClick={() => onAsk(t('Fix “{name}”, it stopped working.', { name: made.name }))}>
              {t('Ask Otty to fix it')}
            </button>
            <HoldButton label={t('Hold to remove')} what={made.name} onDone={() => change('remove')} />
          </div>
        </div>
      </div>
    )
  if (made?.state === 'off')
    return (
      <div className="feature-page">
        <div className="feature-page__column feature-page__column--broken">
          <Icon name={made.icon} />
          <p>{t('“{name}” is turned off.', { name: made.name })}</p>
          <button className="btn btn--primary btn--small" onClick={() => change('on')}>
            {t('Turn it on')}
          </button>
        </div>
      </div>
    )
  return (
    <div className="feature-page">
      <div className="feature-page__column">{view && 'tree' in view && <Kit node={view.tree} onEvent={press} />}</div>
    </div>
  )
}
