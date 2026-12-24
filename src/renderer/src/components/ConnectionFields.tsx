import { t } from '../../../shared/i18n'
import { useState } from 'react'
import type { ApiFormat, PublicSettings } from '../../../shared/types'
import { serviceAt, serviceById, SERVICES, type ServiceId } from '../../../shared/services'
import { Icon } from './Icon'

export type Connection = Pick<PublicSettings, 'baseUrl' | 'model' | 'apiFormat'>

/** True when the user has filled in enough to try it. */
export function connectionReady(c: Connection): boolean {
  return Boolean(c.model.trim() && c.baseUrl.trim())
}

/** Choosing a service, its key and its details. Used in Settings and on the welcome page. */
export function ConnectionFields({
  value,
  onChange,
  apiKey,
  onKey,
  savedKeys,
  keychain = true,
  autoFocus,
  group = 'service'
}: {
  value: Connection
  onChange: (c: Connection) => void
  apiKey: string
  onKey: (key: string) => void
  savedKeys: ServiceId[]
  /** False when the Keychain can't be reached, so a pasted key wouldn't be saved (D-51). */
  keychain?: boolean
  autoFocus?: boolean
  /** Names the radios, so two pickers on one screen don't act as one. */
  group?: string
}) {
  const [advanced, setAdvanced] = useState(false)
  const picked = serviceAt(value.baseUrl)
  const service = serviceById(picked)
  const showAddress = advanced || picked === 'custom'

  const pick = (id: ServiceId) => {
    const s = serviceById(id)
    onKey('')
    onChange({ baseUrl: s.baseUrl, model: s.model, apiFormat: 'auto' })
  }

  return (
    <div className="connection">
      <div className="choices" role="radiogroup" aria-label={t('Service')}>
        {SERVICES.map((s) => (
          <label key={s.id} className={`choice${picked === s.id ? ' choice--on' : ''}`}>
            <input type="radio" name={group} checked={picked === s.id} onChange={() => pick(s.id)} />
            <span className="choice__text">
              <b>{t(s.label)}</b>
              <span>{t(s.blurb)}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="hint">{t(service.privacy)}</p>

      {picked !== 'local' && (
        <label className="label">
          {t('Key')}
          <input
            className="field"
            type="password"
            placeholder={savedKeys.includes(picked) ? t('Saved (paste to replace)') : t(service.keyHint)}
            value={apiKey}
            onChange={(e) => onKey(e.target.value)}
            autoFocus={autoFocus}
          />
        </label>
      )}
      {picked !== 'local' && !keychain && (
        <p className="hint hint--warn">{t('Otty can’t reach your Mac’s Keychain right now, so it can’t keep a key safely and won’t save it. Restart your Mac, then paste the key again.')}</p>
      )}
      {service.keyUrl && (
        <button type="button" className="link-btn" onClick={() => window.otty.openExternal(service.keyUrl!)}>
          {t('Don’t have a key? Get one here')} <Icon name="arrow-up-right-from-square" />
        </button>
      )}
      {picked === 'local' && <p className="hint">{t('Start Ollama or LM Studio first, then enter the name of a model you’ve downloaded.')}</p>}

      <label className="label">
        {t('Model')}
        <input
          className="field"
          value={value.model}
          placeholder={t('The model’s name')}
          onChange={(e) => onChange({ ...value, model: e.target.value })}
        />
      </label>

      {showAddress && (
        <>
          <label className="label">
            {t('Server address')}
            <input
              className="field"
              value={value.baseUrl}
              placeholder="https://…"
              onChange={(e) => onChange({ ...value, baseUrl: e.target.value })}
            />
          </label>
          <label className="label">
            {t('API format')}
            <select className="field" value={value.apiFormat} onChange={(e) => onChange({ ...value, apiFormat: e.target.value as ApiFormat })}>
              <option value="auto">{t('Automatic')}</option>
              <option value="openai">{t('OpenAI-style')}</option>
              <option value="anthropic">{t('Anthropic-style')}</option>
            </select>
          </label>
        </>
      )}
      {picked !== 'custom' && !advanced && (
        <button type="button" className="link-btn" onClick={() => setAdvanced(true)}>
          {t('Advanced')}
        </button>
      )}
    </div>
  )
}
