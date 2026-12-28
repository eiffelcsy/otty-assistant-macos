import { useEffect, useState } from 'react'
import type { PublicSettings, SettableKey } from '../../../../shared/types'
import { LOOK_AFTER_OFF, careOn, type Lately, type LookAfterMe } from '../../../../shared/care'
import { serviceAt, serviceById } from '../../../../shared/services'
import { t } from '../../../../shared/i18n'
import { Icon } from '../../components/Icon'
import { ChoiceRow, CustomRow, Group, SwitchRow, ValueRow } from './rows'

// D-105b: Look after me. Three switches, how often, what Otty looks at and where it stays, and what it said lately.

export function Care({ shown, save }: { shown: PublicSettings; save: <K extends SettableKey>(key: K, value: PublicSettings[K]) => Promise<void> }) {
  const x = shown.lookAfterMe ?? LOOK_AFTER_OFF
  const set = (change: Partial<LookAfterMe>) => void save('lookAfterMe', { ...x, ...change })
  const [lately, setLately] = useState<Lately[]>([])
  const [why, setWhy] = useState<number | null>(null)
  useEffect(() => void window.otty.careLately().then(setLately, () => {}), [shown.quieted])
  const service = serviceById(serviceAt(shown.baseUrl)).label
  return (
    <>
      <Group label={t('What to look out for')} mark="care">
        <SwitchRow title={t('My day')} description={t('Clashes, deadlines and things that are slipping')} on={x.day} onChange={(day) => set({ day })} />
        <SwitchRow title={t('Me')} description={t('A break, getting to bed. Never more than once a day')} on={x.wellbeing} onChange={(wellbeing) => set({ wellbeing })} />
        <SwitchRow title={t('Honest nudges')} description={t('When something you said mattered keeps slipping')} on={x.pushback} onChange={(pushback) => set({ pushback })} />
        {careOn(x) && (
          <ChoiceRow
            title={t('How often')}
            value={x.often}
            options={[
              { value: 'day', label: t('Once a day at most') },
              { value: 'week', label: t('A few times a week') }
            ]}
            onChange={(often) => set({ often })}
          />
        )}
        {Object.keys(shown.quieted).length > 0 && (
          <CustomRow title={t('You asked for less of these')}>
            <button className="btn btn--quiet btn--small" onClick={() => void save('quieted', {})}>
              {t('Reset')}
            </button>
          </CustomRow>
        )}
      </Group>
      <Group label={t('What Otty looks at')}>
        <ValueRow title={t('Your calendar')} description={t('Stays on your Mac')} />
        <ValueRow title={t('Your goals and deadlines')} description={t('Stays on your Mac')} />
        <ValueRow title={t('Whether you’re at your Mac')} description={t('Only how long since a key or the pointer. Stays on your Mac')} />
        <ValueRow title={t('Choosing the words for your day')} description={t('The titles go to {service} to choose the words', { service })} />
      </Group>
      {lately.length > 0 && (
        <Group label={t('Lately')}>
          {lately.map((l) => (
            <div key={l.id} className="care-lately">
              <div className="set-row">
                <span className="set-row__text">
                  <span className="set-row__title">{l.title}</span>
                  <span className="set-row__desc">{l.answer}</span>
                </span>
                <button className="icon-btn icon-btn--sm" title={t('Why this?')} aria-label={t('Why this?')} aria-expanded={why === l.id} onClick={() => setWhy(why === l.id ? null : l.id)}>
                  <Icon name="interrogation" />
                </button>
                <button className="icon-btn icon-btn--sm" title={t('Less of this')} aria-label={t('Less of this')} onClick={() => void window.otty.careLess(l.id).then(setLately)}>
                  <Icon name="minus-circle" />
                </button>
              </div>
              {why === l.id && (
                <ul className="care-lately__why">
                  {l.because.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </Group>
      )}
    </>
  )
}
