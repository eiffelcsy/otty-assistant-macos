import { useState, type ReactNode } from 'react'
import type { DataSaved, PublicSettings, RestoreLook } from '../../../../shared/types'
import { t, uiLocale } from '../../../../shared/i18n'
import { Icon } from '../../components/Icon'
import { Group, HoldButton, ValueRow } from './rows'

// D-101: Settings › Privacy › Your data. Back up, restore and export, each opening its card under its own row.

const MIN = 8

type Card = 'backup' | 'restore' | 'export'
type Row = (id: string) => { found: boolean; failed: boolean }

function Passphrase({ label, value, onChange, onEnter, autoFocus }: { label: string; value: string; onChange: (v: string) => void; onEnter: () => void; autoFocus?: boolean }) {
  return (
    <input
      className="field data-card__field"
      type="password"
      autoFocus={autoFocus}
      aria-label={label}
      placeholder={label}
      maxLength={1000}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && onEnter()}
    />
  )
}

const Problem = ({ text }: { text: string }) => (
  <p className="data-card__problem" role="alert">
    {text}
  </p>
)

function Done({ saved }: { saved: { id: string; folder: string } }) {
  return (
    <div className="ok-card data-card__ok" role="status">
      <Icon name="check" />
      <span>{t('Saved to {folder}', { folder: saved.folder })}</span>
      <button className="btn btn--quiet btn--small" onClick={() => void window.otty.revealData(saved.id)}>
        {t('Show in Finder')}
      </button>
    </div>
  )
}

function Backup() {
  const [first, setFirst] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<DataSaved>(null)
  const ready = first.length >= MIN && first === again
  const go = async () => {
    if (!ready || busy) return
    setBusy(true)
    setResult(null)
    const done = await window.otty.backUpData(first).catch(() => ({ error: t('Otty couldn’t save the backup. Check there’s room, then try again.') }))
    setBusy(false)
    setResult(done)
    if (done && 'id' in done) {
      setFirst('')
      setAgain('')
    }
  }
  return (
    <>
      <Passphrase label={t('Passphrase')} value={first} onChange={setFirst} onEnter={() => void go()} autoFocus />
      <Passphrase label={t('Passphrase again')} value={again} onChange={setAgain} onEnter={() => void go()} />
      <p className="data-card__hint">{t('At least 8 characters. Nobody can recover it.')}</p>
      {again.length >= first.length && again && first !== again && <Problem text={t('The two passphrases don’t match.')} />}
      {result && 'error' in result && <Problem text={result.error} />}
      <button className="btn btn--primary btn--small data-card__go" disabled={!ready || busy} onClick={() => void go()}>
        {busy ? t('Backing up…') : t('Back up')}
      </button>
      {result && 'id' in result && <Done saved={result} />}
    </>
  )
}

function contents(look: Exclude<RestoreLook, { error: string }>): string {
  const date = new Date(look.made).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })
  const vars = { date, chats: look.chats, notes: look.notes }
  if (look.chats === 1) return look.notes === 1 ? t('Made {date} · 1 chat · 1 note', vars) : t('Made {date} · 1 chat · {notes} notes', vars)
  return look.notes === 1 ? t('Made {date} · {chats} chats · 1 note', vars) : t('Made {date} · {chats} chats · {notes} notes', vars)
}

function Restore({ file }: { file: { id: string; name: string } }) {
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [look, setLook] = useState<RestoreLook | null>(null)
  const failed = () => ({ error: t('Otty couldn’t restore that. Nothing was changed.') })
  const open = async () => {
    if (!passphrase || busy) return
    setBusy(true)
    setLook(null)
    setLook(await window.otty.lookAtBackup(file.id, passphrase).catch(failed))
    setBusy(false)
  }
  const replace = async () => {
    setBusy(true)
    const problem = await window.otty.restoreBackup(file.id, passphrase).catch(failed)
    if (!problem) return
    setLook(problem)
    setBusy(false)
  }
  return (
    <>
      <p className="data-card__name">{file.name}</p>
      <Passphrase label={t('Passphrase')} value={passphrase} onChange={(v) => (setPassphrase(v), setLook(null))} onEnter={() => void open()} autoFocus />
      {look && 'error' in look && <Problem text={look.error} />}
      {look && !('error' in look) ? (
        <>
          <p className="data-card__contents">{contents(look)}</p>
          <p className="data-card__hint">{t('Otty restarts when it’s done.')}</p>
          <div className="data-card__go">
            <HoldButton label={t('Replace what’s here')} onDone={() => void replace()} />
          </div>
        </>
      ) : (
        <button className="btn btn--primary btn--small data-card__go" disabled={!passphrase || busy} onClick={() => void open()}>
          {busy ? t('Looking…') : t('Look inside')}
        </button>
      )}
    </>
  )
}

export function YourData({ settings, row }: { settings: PublicSettings; row: Row }) {
  const [open, setOpen] = useState<Card | null>(null)
  const [file, setFile] = useState<{ id: string; name: string } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exported, setExported] = useState<DataSaved>(null)

  const note = settings.dataLocked
    ? t('Otty’s data is locked with a key in your Mac’s Keychain.')
    : !settings.keychain
      ? t('Your Mac’s Keychain isn’t available, so Otty’s data isn’t locked.')
      : settings.databaseFailed
        ? undefined
        : t('Otty couldn’t lock its data yet. It will try again next time.')

  const restore = async () => {
    const picked = await window.otty.pickBackup()
    if (!picked) return
    setFile(picked)
    setOpen('restore')
  }
  const exportAll = async () => {
    setOpen('export')
    setExporting(true)
    setExported(null)
    setExported(await window.otty.exportData().catch(() => ({ error: t('Otty couldn’t export your data. Check there’s room, then try again.') })))
    setExporting(false)
  }

  const button = (label: string, onClick: () => void, disabled = false) => (
    <button className="btn btn--soft btn--small" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  )
  const card = (id: Card, label: string, children: ReactNode) =>
    open === id && (
      <div className="data-card" role="group" aria-label={label} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(null))}>
        {children}
      </div>
    )

  return (
    <Group label={t('Your data')} note={note}>
      <ValueRow {...row('backup')} title={t('Back up')} description={t('Everything in one file, locked with a passphrase you choose.')} value={button(t('Back up…'), () => setOpen(open === 'backup' ? null : 'backup'), Boolean(settings.databaseFailed))} />
      {card('backup', t('Back up'), <Backup />)}
      <ValueRow {...row('restore')} title={t('Restore a backup')} description={t('Replaces what’s in Otty with what’s in a backup.')} value={button(t('Restore…'), () => void restore())} />
      {file && card('restore', t('Restore a backup'), <Restore key={file.id} file={file} />)}
      <ValueRow {...row('export')} title={t('Export as files')} description={t('Chats, notes, documents, calendar and Pouch, in files other apps can open.')} value={button(exporting ? t('Exporting…') : t('Export…'), () => void exportAll(), exporting || Boolean(settings.databaseFailed))} />
      {exported &&
        card(
          'export',
          t('Export as files'),
          'error' in exported ? <Problem text={exported.error} /> : <Done saved={exported} />
        )}
    </Group>
  )
}
