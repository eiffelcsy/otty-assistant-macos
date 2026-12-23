import { useState } from 'react'
import type { FeatureSummary } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { MenuButton } from '../components/MenuButton'
import { HoldButton } from '../panel/settings/rows'
import { canWords, useFeatures } from './useFeatures'

// Settings › Your features (D-55): each one with its switch, and a menu for the rest.

export interface FeatureLinks {
  open(id: string): void
  /** Puts words in the message box of a chat, for the user to finish and send. */
  ask(words: string): void
}

export function FeaturesSettings({ links }: { links: FeatureLinks }) {
  const [list, setList] = useFeatures()
  const mine = list?.filter((f) => f.state !== 'draft') ?? []
  if (!list) return null
  if (!mine.length)
    return (
      <div className="features-empty">
        <Icon name="apps" />
        <p>{t('Nothing here yet. Ask Otty for a small tool, and it’s built for you.')}</p>
        <button className="btn btn--soft btn--small" onClick={() => links.ask(t('Make me a pomodoro timer'))}>
          {t('Try a pomodoro timer')}
        </button>
      </div>
    )
  return (
    <ul className="set-group__box features">
      {mine.map((f) => (
        <Row key={f.id} f={f} links={links} onList={setList} />
      ))}
    </ul>
  )
}

function Row({ f, links, onList }: { f: FeatureSummary; links: FeatureLinks; onList: (l: FeatureSummary[]) => void }) {
  const [open, setOpen] = useState<'versions' | 'did' | 'remove' | null>(null)
  const change = (action: 'add' | 'on' | 'off' | 'remove', version = f.version) => void window.otty.changeFeature(f.id, action, version).then((l) => l && onList(l), () => {})
  const line = [t('Version {n}', { n: f.version }), f.state === 'broken' ? t('stopped working') : canWords(f.uses)].filter(Boolean).join(' · ')
  const item = (icon: string, label: string, run: () => void, close: () => void) => (
    <button
      role="menuitem"
      className="menu__item"
      onClick={() => {
        close()
        run()
      }}
    >
      <Icon name={icon} />
      {label}
    </button>
  )
  return (
    <li className="features__row">
      <div className="features__line">
        <Icon name={f.icon} className="set-row__glyph" />
        <span className="set-row__text">
          <span className="set-row__title">{f.name}</span>
          <span className={`set-row__sum${f.state === 'broken' ? ' set-row__sum--warn' : ''}`}>{line}</span>
        </span>
        <MenuButton glyph="menu-dots" label={t('More for {name}', { name: f.name })}>
          {(close) => (
            <>
              {item('arrow-small-right', t('Open'), () => links.open(f.id), close)}
              {item('edit', t('Change it'), () => links.ask(t('Change “{name}”: ', { name: f.name })), close)}
              {item('time-past', t('Earlier versions'), () => setOpen('versions'), close)}
              {item('info', t('What it did'), () => setOpen('did'), close)}
              {item('trash', t('Remove'), () => setOpen('remove'), close)}
            </>
          )}
        </MenuButton>
        <input type="checkbox" className="switch" aria-label={t('{name} is on', { name: f.name })} checked={f.state === 'on'} onChange={(e) => change(e.target.checked ? 'on' : 'off')} />
      </div>
      {open && (
        <div className="features__more">
          {open === 'did' && <p>{t('Reminded you {n} times · asked Otty {m} times', { n: f.notified, m: f.asked })}</p>}
          {open === 'versions' && (
            <ul>
              {[...f.versions].reverse().map((v) => (
                <li key={v.n}>
                  <span className="features__version">
                    {t('Version {n}', { n: v.n })}
                    {v.asked && ` · ${v.asked}`}
                  </span>
                  {v.n === f.version ? (
                    <span>{t('In use')}</span>
                  ) : (
                    <button className="btn btn--soft btn--small" onClick={() => change('add', v.n)}>
                      {v.n < f.version ? t('Go back') : t('Update')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {open === 'remove' && (
            <div className="features__remove">
              <p>{t('Removes it and everything it kept. This can’t be undone.')}</p>
              <HoldButton label={t('Hold to remove')} what={f.name} onDone={() => change('remove')} />
            </div>
          )}
          <button className="icon-btn icon-btn--sm features__close" title={t('Close')} aria-label={t('Close')} onClick={() => setOpen(null)}>
            <Icon name="cross-small" />
          </button>
        </div>
      )}
    </li>
  )
}
