import { t } from '../../../shared/i18n'
import { useState } from 'react'
import type { ActivityItem, WorkCard as Work } from '../../../shared/types'
import { ConfirmCard, ReceiptLine } from '../components/ConfirmCard'
import { Icon } from '../components/Icon'
import { MenuButton } from '../components/MenuButton'
import { useWorkContext } from '../lib/useWork'

// A look-up's card in the chat that started it (D-87, Spec 14 Part 2). Every word comes from main, from the same job
// the Logbook reads, so the two never disagree; deciding sends the look-up's id through the Logbook's own channels.

/** Receipts shown before "and 2 more". */
const SHOWN = 3

/** The report's answer, below in the same chat. */
const goToReport = (id: string) => document.querySelector(`[data-report-job="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })

function Progress({ work }: { work: Work }) {
  return (
    <div className="log-now__progress" role="progressbar" aria-label={work.line} aria-valuemin={0} aria-valuemax={work.expected} aria-valuenow={work.done}>
      {work.expected <= 12 ? (
        Array.from({ length: work.expected }, (_, i) => <span key={i} className={`log-now__seg${i < work.done ? ' log-now__seg--done' : i === work.done ? ' log-now__seg--now' : ''}`} />)
      ) : (
        <span className="log-now__bar" style={{ width: `${Math.round((work.done / work.expected) * 100)}%` }} />
      )}
    </div>
  )
}

function Receipts({ work }: { work: Work }) {
  const [all, setAll] = useState(false)
  if (!work.receipts.length) return null
  const shown = all ? work.receipts : work.receipts.slice(-SHOWN)
  const more = work.receipts.length - shown.length
  return (
    <div className="receipts work-card__receipts">
      {more > 0 && (
        <button className="work-card__more" onClick={() => setAll(true)}>
          {t('and {n} more', { n: more })}
        </button>
      )}
      {shown.map((r, i) => (
        <ReceiptLine key={i} answerId="" at={i} receipt={r} />
      ))}
    </div>
  )
}

/** Folded to one line once it's over: done, failed or stopped. */
function Ended({ item, ended }: { item: ActivityItem; ended: NonNullable<Work['ended']> }) {
  return (
    <div className={`work-line work-line--${ended.tone}`} role="group" aria-label={item.title}>
      <Icon name={ended.tone === 'done' ? 'check' : 'minus-small'} />
      <span className="work-line__text">{ended.line}</span>
      {ended.checked && <span className="work-line__checked">· {ended.checked}</span>}
      {ended.tone === 'done' && ended.reportHere && (
        <button className="icon-btn icon-btn--sm" title={t('Go to the report')} aria-label={t('Go to the report')} onClick={() => goToReport(item.id)}>
          <Icon name="arrow-down" />
        </button>
      )}
      {ended.tone === 'done' && !ended.reportHere && (
        <button className="icon-btn icon-btn--sm" title={t('Open the report')} aria-label={t('Open the report')} onClick={() => void window.otty.openActivity(item.id)}>
          <Icon name="arrow-up-right-from-square" />
        </button>
      )}
      {ended.tone === 'failed' && (
        <button className="btn btn--soft btn--small" onClick={() => void window.otty.retryActivity(item.id)}>
          {t('Try again')}
        </button>
      )}
    </div>
  )
}

/** The question it's waiting on, as Spec 01's card, answered by the look-up's id. `since` is when this window saw it. */
function Asking({ id, card }: { id: string; card: NonNullable<Work['asking']> }) {
  const [since] = useState(() => Date.now())
  return <ConfirmCard confirmId={`work-${id}`} card={card} since={since} onAnswer={(allow) => window.otty.answerActivity(id, allow)} />
}

export function WorkCard({ item }: { item: ActivityItem }) {
  const { showLog } = useWorkContext()
  const [noting, setNoting] = useState(false)
  const [note, setNote] = useState('')
  const work = item.work
  if (!work) return null
  if (work.ended) return <Ended item={item} ended={work.ended} />
  const waiting = item.state === 'waiting' && work.asking
  const paused = item.state === 'paused'
  const send = async () => {
    if (await window.otty.noteJob(item.id, note)) {
      setNote('')
      setNoting(false)
    }
  }
  return (
    <div className={`work-card${waiting ? ' work-card--waiting' : ''}${paused ? ' log-now--paused' : ''}`} role="group" aria-labelledby={`work-${item.id}`} data-work-id={item.id}>
      <span className="sr-only" role="status">
        {waiting ? t('{title} needs your OK', { title: item.title }) : ''}
      </span>
      <div className="work-card__head">
        <span className="log-now__dot" aria-hidden="true" />
        <span className="work-card__title" id={`work-${item.id}`}>
          {item.title}
        </span>
        <MenuButton glyph="menu-dots" label={t('More')}>
          {(close) => (
            <>
              <button
                className="menu__item"
                role="menuitem"
                onClick={() => {
                  close()
                  setNoting(true)
                }}
              >
                {t('Add a note')}
              </button>
              <button
                className="menu__item"
                role="menuitem"
                onClick={() => {
                  close()
                  void window.otty.stopActivity(item.id)
                }}
              >
                {t('Stop')}
              </button>
              {showLog && (
                <button
                  className="menu__item"
                  role="menuitem"
                  onClick={() => {
                    close()
                    showLog(item.id)
                  }}
                >
                  {t('Show in the Logbook')}
                </button>
              )}
            </>
          )}
        </MenuButton>
      </div>
      <div className="log-now__line">{work.line}</div>
      <Progress work={work} />
      {noting && (
        <input
          className="field log-now__field"
          autoFocus
          maxLength={500}
          value={note}
          aria-label={t('A note for this look-up')}
          placeholder={t('Tell it something, like “only check JR East”')}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && note.trim()) void send()
            if (e.key === 'Escape') {
              e.stopPropagation()
              setNoting(false)
            }
          }}
        />
      )}
      <Receipts work={work} />
      {waiting && <Asking key={`${work.asking!.host}${work.asking!.rest ?? ''}`} id={item.id} card={work.asking!} />}
      {paused && (
        <div className="log-now__actions">
          <button className="btn btn--primary btn--small" onClick={() => void (item.held ? window.otty.saveSettings({ workPaused: false }) : window.otty.resumeActivity(item.id))}>
            {item.overCap ? t('Run it anyway') : t('Carry on')}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * The strip over the message box while the chat on show has a look-up going (Spec 14 Part 3), so the user can keep
 * talking without losing it. Hidden while its card is on screen, so the same thing never shows twice.
 */
export function WorkStrip({ items, hidden }: { items: ActivityItem[]; hidden: boolean }) {
  const first = items[0]
  if (!first) return null
  const waiting = first.state === 'waiting'
  const more = items.length - 1
  const go = () => {
    const card = document.querySelector<HTMLElement>(`[data-work-id="${CSS.escape(first.id)}"]`)
    card?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    if (waiting) card?.querySelector<HTMLElement>('.ask')?.focus({ preventScroll: true })
  }
  const words = waiting ? t('needs your OK') : first.work?.line.toLowerCase()
  const label = waiting ? t('Go to {title}, needs your OK', { title: first.title }) : t('Go to {title}', { title: first.title })
  return (
    <div className={`work-strip${waiting ? ' work-strip--waiting' : ''}`} data-hidden={hidden || undefined} inert={hidden || undefined}>
      {waiting ? (
        <button className="work-strip__whole" aria-label={label} onClick={go}>
          <span className="log-now__dot" aria-hidden="true" />
          <span className="work-strip__title">{first.title}</span>
          <span className="work-strip__line">
            · {words}
            {more > 0 && ` · ${t('and {n} more', { n: more })}`}
          </span>
        </button>
      ) : (
        <>
          <span className="log-now__dot" aria-hidden="true" />
          <span className="work-strip__title">{first.title}</span>
          <span className="work-strip__line">
            · {words}
            {more > 0 && ` · ${t('and {n} more', { n: more })}`}
          </span>
          <button className="icon-btn icon-btn--sm" title={t('Go to it')} aria-label={label} onClick={go}>
            <Icon name="arrow-up" />
          </button>
        </>
      )}
    </div>
  )
}
