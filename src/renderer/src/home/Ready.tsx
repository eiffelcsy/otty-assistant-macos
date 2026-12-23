import { useCallback, useEffect, useState } from 'react'
import type { ReadyDetail, ReadyItem, ReadySource } from '../../../shared/care'
import { t } from '../../../shared/i18n'
import { ConfirmCard } from '../components/ConfirmCard'
import { Icon } from '../components/Icon'
import { Block } from './Home'

// D-105b: Ready for you. Three things at most, a line each; opening one reads what it rests on again, and nothing is
// done until the user says so on its card.

const MARKS = (): Record<ReadySource, [string, string]> => ({
  calendar: ['calendar', t('Calendar')],
  mail: ['envelope', t('Mail')],
  reminders: ['bell', t('Reminders')],
  otty: ['paw', 'Otty']
})

function Detail({ detail, onAct, onOpenChat, onOpenCalendar }: { detail: ReadyDetail; onAct: (what: string) => void; onOpenChat: (id: string) => void; onOpenCalendar: () => void }) {
  const [since] = useState(() => Date.now())
  const [copied, setCopied] = useState(false)
  const marks = MARKS()
  const tap = (source: ReadySource) => (source === 'calendar' ? onOpenCalendar() : detail.chatId ? onOpenChat(detail.chatId) : undefined)
  return (
    <div className="ready__detail" role="status">
      {detail.changed && <p className="ready__said">{detail.changed}</p>}
      {detail.problem && <p className="ready__said">{detail.problem}</p>}
      {detail.lines?.map((l, i) => (
        <p key={i} className="ready__line">
          <span>{l.text}</span>
          {(l.source === 'calendar' || detail.chatId) && (
            <button className="icon-btn icon-btn--sm" title={marks[l.source][1]} aria-label={marks[l.source][1]} onClick={() => tap(l.source)}>
              <Icon name={marks[l.source][0]} />
            </button>
          )}
        </p>
      ))}
      {detail.card && <ConfirmCard key={`${detail.id}${detail.card.rows?.map((r) => r.value).join()}`} confirmId={`ready-${detail.id}`} card={detail.card} since={since} onAnswer={async (yes) => onAct(yes ? 'yes' : 'no')} />}
      {(detail.choices || detail.refresh || detail.copy) && (
        <div className="ready__row">
          {detail.choices?.map((c) => (
            <button key={c.id} className="btn btn--soft btn--small" onClick={() => onAct(c.id)}>
              {c.label}
            </button>
          ))}
          {detail.refresh && (
            <button className="btn btn--soft btn--small" onClick={() => onAct('refresh')}>
              {detail.refresh}
            </button>
          )}
          {detail.copy && (
            <button className="btn btn--soft btn--small" onClick={() => void navigator.clipboard.writeText(detail.copy!).then(() => setCopied(true))}>
              {copied ? t('Copied') : t('Copy a message')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function Ready({ onOpenChat, onOpenCalendar }: { onOpenChat: (id: string) => void; onOpenCalendar: () => void }) {
  const [items, setItems] = useState<ReadyItem[]>([])
  const [detail, setDetail] = useState<ReadyDetail | null>(null)
  const load = useCallback(() => void window.otty.readyList().then(setItems, () => {}), [])
  useEffect(() => {
    load()
    return window.otty.onLogbook(load)
  }, [load])
  const act = async (id: string, what: string) => {
    // A clash's card says yes to the time it shows.
    const slot = what === 'yes' && id.startsWith('clash:') ? picked : what
    if (what.startsWith('slot:')) setPicked(what.replace('slot:', 'yes:'))
    // Not now on a draft only closes it: it stays for later.
    if (what === 'no' && id.startsWith('reply:')) return setDetail(null)
    const next = await window.otty.readyAct(id, what === 'no' ? '' : slot)
    setDetail(next)
    if (!next) load()
  }
  const [picked, setPicked] = useState('')
  if (!items.length) return null
  return (
    <Block label={t('Ready for you')} glyph="sparkles" order={1}>
      <ul className="ready">
        {items.map((item) => {
          const open = detail?.id === item.id
          return (
            <li key={item.id}>
              <div className="ready__head">
                <span className="ready__title">{item.line}</span>
                <button className="btn btn--quiet btn--small" aria-expanded={open} onClick={() => (open ? setDetail(null) : void window.otty.readyOpen(item.id).then((d) => (setDetail(d), d || load())))}>
                  {item.action}
                </button>
                <button className="icon-btn icon-btn--sm ready__skip" title={t('Put it away')} aria-label={t('Put it away')} onClick={() => void act(item.id, 'skip')}>
                  <Icon name="cross-small" />
                </button>
              </div>
              {open && <Detail detail={detail} onAct={(what) => void act(item.id, what)} onOpenChat={onOpenChat} onOpenCalendar={onOpenCalendar} />}
            </li>
          )
        })}
      </ul>
    </Block>
  )
}
