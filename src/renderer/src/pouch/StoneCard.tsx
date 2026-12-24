import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { PouchItem } from '../../../shared/types'
import type { Drawn } from '../draw/render'
import { SlideView } from '../draw/SlideView'
import { t, uiLocale } from '../../../shared/i18n'
import { ChoiceRow } from '../panel/settings/rows'
import { parseChecklist } from '../../../shared/checklist'
import { Icon } from '../components/Icon'
import { tableMarkdown } from '../../../shared/pouchText'
import { docLines, drawOne, Face, fromLine, MiniTable } from './Stone'
import { useDragOut } from './useDragOut'
import { exportOf } from '../draw/exportOf'
import type { PendingFile } from '../../../shared/types'

// A stone's card (D-77, Spec 12 Part 4): the picture big, its shelf, and what to do with it. Esc closes it.

const NONE = ''
const NEW = '\u0000new'
const SHELF_MAX = 40

interface Props {
  item: PouchItem
  shelves: string[]
  onClose: () => void
  /** null takes it off its shelf. */
  onShelf: (shelf: string | null) => void
  onOpenChat: (chatId: string, answerId: string) => void
  onPutBack: () => void
  /** A checklist's tick; step -1 clears them all. */
  onCheck: (step: number, on: boolean) => void
  onDo: () => void
  onAsk: (file: PendingFile) => void
  onRefresh: () => void
  onTake: (use: boolean) => void
  /** Why Refresh couldn't start. */
  problem?: string
}

export function StoneCard({ item, shelves, onClose, onShelf, onOpenChat, onPutBack, onCheck, onDo, onAsk, onRefresh, onTake, problem }: Props) {
  const card = useRef<HTMLDivElement>(null)
  const [picture, setPicture] = useState<Drawn | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  useEffect(() => {
    let live = true
    void drawOne(item.drawing, item.code).then((d) => live && setPicture(d))
    return () => {
      live = false
    }
  }, [item.drawing, item.code])

  useEffect(() => card.current?.focus(), [])

  const choose = (value: string) => {
    if (value === NEW) return setAdding(true)
    onShelf(value === NONE ? null : value)
  }
  const shelveAs = () => {
    const shelf = name.trim()
    if (!shelf) return
    setAdding(false)
    setName('')
    onShelf(shelf.slice(0, SHELF_MAX))
  }
  const drag = useDragOut(item.answerId, item.index, item.title, item.code, picture)
  const written = item.drawing === 'doc' || item.drawing === 'note' || item.drawing === 'table'
  const ask = () => void window.otty.askKept(item.answerId, item.index).then((file) => file && onAsk(file), () => undefined)
  const save = async () => {
    const drawing = picture ? await exportOf(picture, item.title) : null
    void window.otty.saveKept(item.answerId, item.index, drawing ? { drawing } : {}).catch(() => undefined)
  }
  const bigView = () => {
    if (written) void window.otty.showDrawing({ kind: 'doc', title: item.title, text: item.drawing === 'table' ? tableMarkdown(item.code) : item.code })
    else if (picture?.kind === 'picture') void window.otty.showDrawing({ kind: 'picture', dataUrl: picture.dataUrl, width: picture.width, height: picture.height, ...(picture.page || picture.by ? { made: true } : {}) })
    else if (picture?.kind === 'slides') void window.otty.showDrawing({ kind: 'slides', pages: picture.pages, notes: picture.deck.slides.map((s) => s.notes) })
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    if (adding) setAdding(false)
    else onClose()
  }

  return (
    <div className="pouch-card" role="dialog" aria-label={item.title} tabIndex={-1} ref={card} onKeyDown={onKey}>
      {item.drawing === 'checklist' ? (
        <KeptSteps item={item} onCheck={onCheck} />
      ) : item.refresh?.fresh ? (
        <Versions item={item} fresh={item.refresh.fresh} onTake={onTake} />
      ) : (
        <div className={`pouch-card__pic${item.drawing === 'table' ? ' pouch-card__pic--table' : ''}`} data-ghost {...drag}>
          {item.drawing === 'table' ? (
            <MiniTable code={item.code} rows={50} columns={8} />
          ) : written ? (
            <span className="stone__doc">{docLines(item.code)}</span>
          ) : picture?.kind === 'picture' ? (
            <img src={picture.dataUrl} alt="" draggable={false} />
          ) : picture?.kind === 'slides' ? (
            <SlideView page={picture.pages[0]} className="pouch-card__slide" />
          ) : null}
        </div>
      )}
      <h3 className="pouch-card__title">{item.title}</h3>
      <div className="pouch-card__from">{fromLine(item)}</div>
      {picture?.kind === 'picture' && picture.by && <div className="pouch-card__from">{t('Made by {who}', { who: picture.by })}</div>}
      {adding ? (
        <div className="pouch-card__new">
          <label className="label">
            {t('New shelf')}
            <input
              className="field"
              autoFocus
              maxLength={SHELF_MAX}
              placeholder={t('Trips')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), shelveAs())}
            />
          </label>
          <div className="pouch-card__buttons">
            <button className="btn btn--primary btn--small" disabled={!name.trim()} onClick={shelveAs}>
              {t('Save')}
            </button>
            <button className="btn btn--soft btn--small" onClick={() => setAdding(false)}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : (
        <ChoiceRow
          title={t('Shelf')}
          value={item.shelf ?? NONE}
          options={[{ value: NONE, label: t('Not on a shelf') }, ...shelves.map((s) => ({ value: s, label: s })), { value: NEW, label: t('New shelf…') }]}
          onChange={choose}
        />
      )}
      {(item.refresh?.checking || problem) && (
        <div className="pouch-card__from" role="status">
          {problem || t('Looking it up again…')}
        </div>
      )}
      <div className="pouch-card__buttons">
        <button className="btn btn--warn btn--small pouch-card__put" onClick={onPutBack}>
          {t('Put back')}
        </button>
        <span className="pouch-card__spacer" />
        <button className="icon-btn icon-btn--sm" title={t('Ask Otty')} aria-label={t('Ask Otty')} onClick={ask}>
          <Icon name="comment-alt" />
        </button>
        <button className="icon-btn icon-btn--sm" title={t('Save as a file…')} aria-label={t('Save as a file…')} onClick={() => void save()}>
          <Icon name="download" />
        </button>
        {item.refresh && !item.refresh.fresh && (
          <button className="icon-btn icon-btn--sm" title={item.refresh.checking ? t('Looking it up again…') : t('Look it up again')} aria-label={t('Look it up again')} disabled={item.refresh.checking} onClick={onRefresh}>
            <Icon name="refresh" />
          </button>
        )}
        {item.chatId && (
          <button className="btn btn--soft" onClick={() => onOpenChat(item.chatId!, item.answerId)}>
            {t('Go to the chat')}
          </button>
        )}
        {item.drawing === 'checklist' ? (
          <button className="btn btn--primary" onClick={onDo}>
            {t('Do it with me')}
          </button>
        ) : (
          <button className="btn btn--primary" onClick={bigView} disabled={!written && (!picture || picture.kind === 'error')}>
          {t('Open big')}
        </button>
        )}
      </div>
    </div>
  )
}

/** A kept checklist's steps, ticked where you left them. */
function KeptSteps({ item, onCheck }: { item: PouchItem; onCheck: (step: number, on: boolean) => void }) {
  const list = parseChecklist(item.code)
  return (
    <div className="pouch-card__list">
      {list?.steps.map((step, i) => (
        <label key={i} className="pouch-card__step">
          <input type="checkbox" className="check" checked={item.state?.[i] === true} onChange={(e) => onCheck(i, e.target.checked)} />
          <span>{step.text}</span>
        </label>
      ))}
      {item.state?.some(Boolean) && (
        <button className="btn btn--quiet btn--small" onClick={() => onCheck(-1, false)}>
          {t('Start over')}
        </button>
      )}
    </div>
  )
}

/** The new version beside the old one, to take or leave. */
function Versions({ item, fresh, onTake }: { item: PouchItem; fresh: { code: string; at: number }; onTake: (use: boolean) => void }) {
  const day = (ms: number) => new Date(ms).toLocaleDateString(uiLocale() ?? 'en-GB', { day: 'numeric', month: 'short' })
  const [now] = useState(() => Date.now())
  const today = day(fresh.at) === day(now)
  return (
    <div className="pouch-card__versions">
      <Version label={t('New · {day}', { day: today ? t('today') : day(fresh.at) })} item={item} code={fresh.code} />
      <Version label={t('Old · {day}', { day: day(item.kept) })} item={item} code={item.code} />
      <button className="btn btn--primary btn--small" onClick={() => onTake(true)}>
        {t('Use the new one')}
      </button>
      <button className="btn btn--soft btn--small" onClick={() => onTake(false)}>
        {t('Keep the old')}
      </button>
    </div>
  )
}

function Version({ label, item, code }: { label: string; item: PouchItem; code: string }) {
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  useEffect(() => {
    let live = true
    void drawOne(item.drawing, code).then((d) => live && setDrawn(d))
    return () => {
      live = false
    }
  }, [item.drawing, code])
  return (
    <figure className="pouch-card__version">
      <span className="stone__pic">
        <Face drawing={item.drawing} code={code} kind={item.kind} drawn={drawn} />
      </span>
      <figcaption>{label}</figcaption>
    </figure>
  )
}
