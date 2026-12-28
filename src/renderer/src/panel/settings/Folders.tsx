import { useEffect, useState } from 'react'
import { t } from '../../../../shared/i18n'
import type { FolderView } from '../../../../shared/types'
import { Icon } from '../../components/Icon'
import { Group } from './rows'

// Settings › Connections › folders (D-109): what Otty may look in, and whether it may change things there.

export function Folders() {
  const [folders, setFolders] = useState<FolderView[] | null>(null)
  const [error, setError] = useState('')
  const failed = () => setError(t('Something went wrong. Try again.'))
  useEffect(() => {
    void window.otty.folders().then(setFolders, failed)
  }, [])
  const pick = async () => {
    setError('')
    try {
      const picked = await window.otty.pickFolder()
      setError(picked.message ?? '')
      setFolders(await window.otty.folders())
    } catch {
      failed()
    }
  }
  return (
    <>
      <Group label={t('Folders Otty may look in')} mark="folders">
        {folders?.map((f) => (
          <div className="set-row" key={f.id}>
            <Icon name="folder" className="set-row__glyph" />
            <span className="set-row__text">
              <span className="set-row__title">{f.name}</span>
              <span className="set-row__desc">{f.where === '~' ? t('in your home folder') : t('in {place}', { place: f.where.replace(/^~\//, '').replace(/\//g, ' › ') })}</span>
            </span>
            <span className="popup folder-row__mode">
              <select aria-label={t('What Otty may do in {name}', { name: f.name })} value={f.change ? 'change' : 'look'} onChange={(e) => void window.otty.setFolderChange(f.id, e.target.value === 'change').then(setFolders, failed)}>
                <option value="look">{t('Look only')}</option>
                <option value="change">{t('Look and change')}</option>
              </select>
              <Icon name="angle-small-down" />
            </span>
            <button className="icon-btn icon-btn--sm" title={t('Remove')} aria-label={t('Remove {name}', { name: f.name })} onClick={() => void window.otty.removeFolder(f.id).then(setFolders, failed)}>
              <Icon name="cross-small" />
            </button>
          </div>
        ))}
        <button className="set-row set-row--tap" onClick={() => void pick()}>
          <Icon name="add-folder" className="set-row__glyph" />
          <span className="set-row__text">
            <span className="set-row__title">{t('Choose a folder…')}</span>
            {folders?.length === 0 && <span className="set-row__desc">{t('Otty can find and tidy files in folders you pick.')}</span>}
          </span>
        </button>
      </Group>
      {error && (
        <div className="error-card" role="alert">
          {error}
        </div>
      )}
    </>
  )
}
