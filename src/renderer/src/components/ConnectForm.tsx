import { useRef, useState } from 'react'
import type { ConnectionDraft, ConnectionKind, ConnectionView, ConnectRequest, ConnectResult, McpAuth } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { Icon } from './Icon'

// The form that connects one service (D-54, docs/design/specs/10-connections.md, Part 3). Shared by Settings and the
// chat's connection card. Main checks everything; this only asks for it, and keeps what was typed after a failure
// except the token, which is cleared after every try.

const authChoices = (): { value: McpAuth; label: string }[] => [
  { value: 'none', label: t('No sign-in') },
  { value: 'token', label: t('A key') },
  { value: 'oauth', label: t('Sign in in the browser') }
]

/** The address with https:// added when it has no scheme. */
const withScheme = (url: string) => (/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`)

export function ConnectForm({ kind, draft, onDone }: { kind: ConnectionKind; draft?: ConnectionDraft; onDone: (view: ConnectionView, message: string) => void }) {
  const mcp = draft?.kind === 'mcp' ? draft : undefined
  const [address, setAddress] = useState('')
  const [token, setToken] = useState('')
  const [name, setName] = useState(mcp?.name ?? '')
  const [url, setUrl] = useState(mcp?.url ?? '')
  const [auth, setAuth] = useState<McpAuth>(mcp?.auth ?? 'oauth')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)
  /** Cancel was pressed while the browser sign-in was waiting: its late answer is ignored. */
  const cancelled = useRef(false)

  /** Signs in in the browser, with nothing to type. */
  const signsIn = kind === 'google' || kind === 'gmail' || kind === 'microsoft' || kind === 'slack'
  const browser = busy && (signsIn || (kind === 'mcp' && auth === 'oauth'))
  const needsToken = auth === 'token'

  const ready =
    kind === 'canvas' ? Boolean(address.trim() && token.trim()) : kind === 'notion' ? Boolean(token.trim()) : kind === 'mcp' ? Boolean(name.trim() && url.trim() && (!needsToken || token.trim())) : true

  const connect = async (req: ConnectRequest) => {
    cancelled.current = false
    setBusy(true)
    setError(null)
    setRefused(false)
    const r = await window.otty.connect(req).catch((): ConnectResult => ({ ok: false, message: t('Couldn’t connect. Try again.') }))
    setBusy(false)
    setToken('')
    if (cancelled.current) return
    if (r.ok && r.view) return onDone(r.view, r.message)
    if (kind === 'apple' || kind === 'applemail') setRefused(true)
    setError(kind === 'apple' && !r.ok ? t('Otty isn’t allowed to read your calendars. Turn it on in System Settings › Privacy & Security › Calendars.') : r.message)
  }

  const submit = () => {
    if (kind === 'apple' || kind === 'applemail' || signsIn) return void connect({ kind })
    if (kind === 'canvas') return void connect({ kind: 'canvas', url: withScheme(address), token: token.trim() })
    if (kind === 'notion') return void connect({ kind: 'notion', token: token.trim() })
    void connect({ kind: 'mcp', name: name.trim(), url: url.trim(), auth, ...(needsToken ? { token: token.trim() } : {}) })
  }

  const cancel = () => {
    cancelled.current = true
    setBusy(false)
    void window.otty.cancelConnect()
  }

  const label =
    kind === 'apple' || kind === 'applemail' ? t('Allow access') : kind === 'google' || kind === 'gmail' ? t('Sign in with Google') : kind === 'microsoft' ? t('Sign in with Microsoft') : kind === 'slack' ? t('Sign in with Slack') : kind === 'mcp' ? t('Check and add') : t('Check and connect')

  return (
    <div className="connection connect-form">
      {kind === 'apple' && <p className="hint">{t('macOS will ask you to allow Otty.')}</p>}

      {kind === 'applemail' && <p className="hint">{t('macOS will ask whether Otty may control Mail. Otty can only write drafts. It never sends.')}</p>}
      {kind === 'gmail' && <p className="hint">{t('Otty can only write drafts. It never sends.')}</p>}

      {kind === 'canvas' && (
        <>
          <label className="label">
            {t('Your school’s Canvas address')}
            <input className="field" value={address} placeholder="canvas.nus.edu.sg" onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label className="label">
            {t('Token')}
            <input className="field" type="password" value={token} placeholder={t('Paste it here')} onChange={(e) => setToken(e.target.value)} />
          </label>
          <p className="hint">{t('In Canvas: Account › Settings › New access token.')}</p>
        </>
      )}

      {kind === 'notion' && (
        <>
          <label className="label">
            {t('Token')}
            <input className="field" type="password" value={token} placeholder="ntn_…" onChange={(e) => setToken(e.target.value)} />
          </label>
          <p className="hint">{t('At notion.so/my-integrations, make a connection, copy its secret, then share pages with it.')}</p>
        </>
      )}

      {kind === 'mcp' && (
        <>
          <label className="label">
            {t('Name')}
            <input className="field" value={name} maxLength={40} placeholder="Linear" onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="label">
            {t('Address')}
            <input className="field" value={url} placeholder="https://mcp.example.com/mcp" onChange={(e) => setUrl(e.target.value)} />
          </label>
          <label className="label">
            {t('How it signs in')}
            <span className="popup">
              <select aria-label={t('How it signs in')} value={auth} onChange={(e) => setAuth(e.target.value as McpAuth)}>
                {authChoices().map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
              <Icon name="angle-small-down" />
            </span>
          </label>
          {needsToken && (
            <label className="label">
              {t('Key')}
              <input className="field" type="password" value={token} onChange={(e) => setToken(e.target.value)} />
            </label>
          )}
        </>
      )}

      {browser ? (
        <div className="connect-form__waiting">
          <span className="connect-form__status">
            <Icon name="spinner" /> {t('Finish signing in in your browser…')}
          </span>
          <button className="btn btn--soft btn--small" onClick={cancel}>
            {t('Cancel')}
          </button>
        </div>
      ) : (
        <button className="btn btn--primary" disabled={busy || !ready} onClick={submit}>
          {busy ? t('Checking…') : label}
        </button>
      )}

      {error && <div className="error-card">{error}</div>}
      {refused && (
        <button className="link-btn" onClick={() => void window.otty.openPermissionSettings(kind === 'applemail' ? 'automation' : 'calendars')}>
          {t('Open System Settings')} <Icon name="arrow-up-right-from-square" />
        </button>
      )}
    </div>
  )
}
