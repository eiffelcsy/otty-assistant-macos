import { t } from '../../../../shared/i18n'
import { useState } from 'react'
import { TILE_ICONS, TILE_LIMITS, TILE_WHEN, WHEN_LABELS, type MyTile } from '../../../../shared/tiles'
import { Icon } from '../../components/Icon'
import { Group } from './rows'

// My own tiles (D-56): add, edit, reorder and delete. A tile is a saved question; main checks every field again.

export const newTile = (): MyTile => ({ id: crypto.randomUUID(), name: '', icon: 'sparkles', prompt: '', when: 'any' })

/** The fields of one tile, with Save. Also the card a chat drafts a tile on, so nothing is kept without this button. */
export function TileEditor({ tile, saveLabel = t('Save'), onSave, onCancel }: { tile: MyTile; saveLabel?: string; onSave: (tile: MyTile) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState(tile)
  const set = (patch: Partial<MyTile>) => setDraft((old) => ({ ...old, ...patch }))
  const ready = draft.name.trim() && draft.prompt.trim()
  return (
    <div className="tile-edit">
      <label className="label">
        {t('Name')}
        <input className="field" maxLength={TILE_LIMITS.name} value={draft.name} placeholder={t('Make flashcards')} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div className="label" role="radiogroup" aria-label={t('Icon')}>
        {t('Icon')}
        <div className="tile-edit__icons">
          {TILE_ICONS.map((i) => (
            <button key={i} role="radio" aria-checked={draft.icon === i} aria-label={i} className={`icon-btn icon-btn--sm${draft.icon === i ? ' icon-btn--on' : ''}`} onClick={() => set({ icon: i })}>
              <Icon name={i} />
            </button>
          ))}
        </div>
      </div>
      <label className="label">
        {t('What Otty is asked')}
        <textarea className="field tile-edit__prompt" maxLength={TILE_LIMITS.prompt} rows={3} value={draft.prompt} placeholder={t('Turn this into five flashcards, question on the front.')} onChange={(e) => set({ prompt: e.target.value })} />
      </label>
      <label className="label">
        {t('Shows for')}
        <span className="popup">
          <select value={draft.when} onChange={(e) => set({ when: e.target.value as MyTile['when'] })}>
            {TILE_WHEN.map((w) => (
              <option key={w} value={w}>
                {WHEN_LABELS[w]}
              </option>
            ))}
          </select>
        </span>
      </label>
      <div className="tile-edit__buttons">
        {onCancel && (
          <button className="btn btn--quiet btn--small" onClick={onCancel}>
            {t('Cancel')}
          </button>
        )}
        <button className="btn btn--primary btn--small" disabled={!ready} onClick={() => onSave({ ...draft, name: draft.name.trim(), prompt: draft.prompt.trim() })}>
          {saveLabel}
        </button>
      </div>
    </div>
  )
}

export function MyTiles({ tiles, save }: { tiles: MyTile[]; save: (tiles: MyTile[]) => void }) {
  const [editing, setEditing] = useState<MyTile | null>(null)
  const put = (tile: MyTile) => {
    save(tiles.some((x) => x.id === tile.id) ? tiles.map((x) => (x.id === tile.id ? tile : x)) : [...tiles, tile])
    setEditing(null)
  }
  const move = (i: number, by: number) => {
    const next = [...tiles]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    save(next)
  }
  return (
    <Group label={t('My tiles')} mark="tiles">
      {tiles.map((tile, i) =>
        editing?.id === tile.id ? (
          <TileEditor key={tile.id} tile={tile} onSave={put} onCancel={() => setEditing(null)} />
        ) : (
          <div key={tile.id} className="set-row">
            <Icon name={tile.icon} className="set-row__glyph" />
            <span className="set-row__text">
              <span className="set-row__title">{tile.name}</span>
              <span className="set-row__desc">{WHEN_LABELS[tile.when]}</span>
            </span>
            <span className="tile-row__tools">
              <button className="icon-btn icon-btn--sm" aria-label={t('Move {name} up', { name: tile.name })} disabled={i === 0} onClick={() => move(i, -1)}>
                <Icon name="angle-up" />
              </button>
              <button className="icon-btn icon-btn--sm" aria-label={t('Move {name} down', { name: tile.name })} disabled={i === tiles.length - 1} onClick={() => move(i, 1)}>
                <Icon name="angle-down" />
              </button>
              <button className="icon-btn icon-btn--sm" aria-label={t('Edit {name}', { name: tile.name })} onClick={() => setEditing(tile)}>
                <Icon name="edit" />
              </button>
              <button className="icon-btn icon-btn--sm" aria-label={t('Delete {name}', { name: tile.name })} onClick={() => save(tiles.filter((x) => x.id !== tile.id))}>
                <Icon name="trash" />
              </button>
            </span>
          </div>
        )
      )}
      {editing && !tiles.some((x) => x.id === editing.id) ? (
        <TileEditor tile={editing} onSave={put} onCancel={() => setEditing(null)} />
      ) : (
        <button className="set-row set-row--tap" disabled={tiles.length >= TILE_LIMITS.tiles} onClick={() => setEditing(newTile())}>
          <Icon name="add" className="set-row__glyph" />
          <span className="set-row__text">
            <span className="set-row__title">{t('Add a tile')}</span>
            <span className="set-row__desc">{tiles.length >= TILE_LIMITS.tiles ? t('{n} is the most.', { n: TILE_LIMITS.tiles }) : t('A question you ask often, one tap away under what you highlight.')}</span>
          </span>
        </button>
      )}
    </Group>
  )
}
