import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import type { ConfirmCard as Card, Receipt, Unusual } from '../../../shared/types'
import { t, uiLocale } from '../../../shared/i18n'
import { Icon } from './Icon'
import { GoalEdit, RecipeLines } from './PlanCards'
import { Why } from './Why'

// Confirm cards and the receipts they leave (D-60, docs/design/specs/01-decisions.md). Main sends each card already
// split into its parts; this only lays them out. A card can't be approved by a stray click: its buttons ignore the
// pointer until it has been at least half on screen for ARM_MS. The keyboard is never delayed, because reaching a
// button with Tab is already a deliberate step.

export const ARM_MS = 400
/** After this long, the card says since when it has been waiting. */
const WAITING_MS = 10 * 60_000
/** Coming back to a card older than this draws one slow ring around it. */
const RING_MS = 60_000

const GLYPH: Record<Card['kind'], string> = { read: 'globe', open: 'arrow-up-right-from-square', search: 'search', reminder: 'bell', job: 'lookup', use: 'puzzle-alt', event: 'calendar-plus', write: 'edit', files: 'folder', folder: 'folder', recipe: 'arrows-repeat', goal: 'bullseye', 'goal-change': 'bullseye', teach: 'eye', window: 'browser' }

const unusual = (): Record<Exclude<Unusual, 'files' | 'from-mail' | 'page'>, string> => ({
  alphabet: t('This address uses letters from another alphabet.'),
  http: t('This page isn’t private: anyone on your network could see it.'),
  private: t('These words leave your Mac. Check they don’t include anything private.'),
  cap: t('You’re past this month’s limit.')
})

/** Said when the card is drawn, so it's in the app's language. */
const unusualWords = (why: Unusual): string =>
  why === 'from-mail' ? t('This address came from an email, not from you.') : why === 'files' ? t('Some files are replaced or go to the Trash. You can undo it.') : why === 'page' ? t('This came from a page, not from you.') : unusual()[why]

/** True once the element has been at least half visible for ARM_MS. Without an observer (tests), it counts from now. */
function useArmed(el: React.RefObject<HTMLElement | null>): boolean {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const start = () => (timer ??= setTimeout(() => setArmed(true), ARM_MS))
    const stop = () => {
      clearTimeout(timer)
      timer = undefined
    }
    if (typeof IntersectionObserver === 'undefined' || !el.current) {
      start()
      return stop
    }
    const seen = new IntersectionObserver(([e]) => (e.intersectionRatio >= 0.5 ? start() : stop()), { threshold: [0, 0.5] })
    seen.observe(el.current)
    return () => {
      seen.disconnect()
      stop()
    }
  }, [el])
  return armed
}

/** A query clipped to three lines, with Show all when there's more. */
function Query({ text }: { text: string }) {
  const el = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [all, setAll] = useState(false)
  useLayoutEffect(() => setLong((el.current?.scrollHeight ?? 0) > (el.current?.clientHeight ?? 0) + 1), [text])
  return (
    <>
      <div ref={el} className={`ask__query${all ? '' : ' ask__query--clip'}`}>“{text}”</div>
      {long && !all && (
        <button className="ask__more" onClick={() => setAll(true)}>
          {t('Show all')}
        </button>
      )}
    </>
  )
}

/** How many changes show before "Show all". */
const FIRST = 6

/** D-109: every change on the card. A replaced file folds open to its words, old and new. */
function Files({ card }: { card: Card }) {
  const [all, setAll] = useState(false)
  const files = card.files ?? []
  return (
    <>
      {card.item && <div className="ask__host">{card.item}</div>}
      <div className="ask__meta">{card.summary}</div>
      <ul className={`ask-files${all ? ' ask-files--all' : ''}`}>
        {(all ? files : files.slice(0, FIRST)).map((f, i) => (
          <li key={i} className={`ask-files__line${f.warn ? ' ask-files__line--warn' : ''}`}>
            {f.diff ? (
              <details open={files.length === 1}>
                <summary>{f.text}</summary>
                <div className="ask-files__diff" tabIndex={0}>
                  {f.diff.map((p, n) => (p.kind === 'same' ? <span key={n}>{p.text}</span> : p.kind === 'added' ? <ins key={n}>{p.text}</ins> : <del key={n}>{p.text}</del>))}
                </div>
              </details>
            ) : (
              f.text
            )}
          </li>
        ))}
      </ul>
      {!all && files.length > FIRST && (
        <button className="ask__more" onClick={() => setAll(true)}>
          {t('Show all {n}', { n: files.length })}
        </button>
      )}
    </>
  )
}

function Detail({ card, confirmId }: { card: Card; confirmId: string }) {
  switch (card.kind) {
    case 'files':
      return <Files card={card} />
    case 'folder':
      return (
        <>
          {card.item && !card.folderId && <div className="ask__host">{card.item}</div>}
          <div className="ask__meta">{card.folderId ? t('It’s set to Look only now. You can change that back in Settings.') : t('Otty can only look in folders you pick.')}</div>
        </>
      )
    case 'read':
    case 'open':
      return (
        <>
          <div className="ask__host">
            {card.host}
            {card.readable && <span className="ask__readable"> {card.readable}</span>}
          </div>
          {card.rest && <div className="ask__sub">{card.rest}</div>}
          {card.kind === 'open' && <div className="ask__meta">{t('Opens in your browser')}</div>}
        </>
      )
    case 'search':
      return (
        <>
          <Query text={card.query ?? ''} />
          {card.service && <div className="ask__meta">{t('Goes to {service}', { service: card.service })}</div>}
        </>
      )
    case 'reminder':
      return (
        <>
          <div className="ask__host">{card.item}</div>
          {card.when && <div className="ask__sub">{card.when}</div>}
          {card.list && <div className="ask__meta">{card.list}</div>}
        </>
      )
    case 'use':
      return (
        <>
          <div className="ask__host">{card.item}</div>
          {card.query && <Query text={card.query} />}
          {card.service && <div className="ask__meta">{card.query ? card.service : t('Goes to {service}', { service: card.service })}</div>}
        </>
      )
    case 'event':
      return (
        <>
          <div className="ask__host">{card.item}</div>
          {card.when && <div className="ask__meta">{card.when}</div>}
        </>
      )
    case 'recipe':
      return (
        <>
          <div className="ask__host">{card.item}</div>
          {card.plan && <RecipeLines confirmId={confirmId} plan={card.plan} />}
        </>
      )
    case 'teach':
      return <div className="ask__meta">{card.item}</div>
    case 'goal':
      return card.goal ? <GoalEdit confirmId={confirmId} goal={card.goal} /> : null
    case 'goal-change':
      return (
        <>
          <div className="ask__host">{card.item}</div>
          {card.changes?.map((c, i) => (
            <div key={i} className="ask__sub">
              {c}
            </div>
          ))}
        </>
      )
    case 'job':
      return <div className="ask__long">{card.detail}</div>
    case 'write':
      return (
        <>
          <dl className="ask-write">
            {card.rows?.map((r) => (
              <div key={r.label} className="ask-write__row">
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
          {/* Focusable, so a long text can be scrolled with the keyboard. */}
          {card.body && (
            <div className="ask-write__body" tabIndex={0} role="region" aria-label={t('What will be written')}>
              {card.body}
            </div>
          )}
        </>
      )
    case 'window':
      return <div className="ask__sub">{card.item}</div>
  }
}

const clock = (at: number) => new Date(at).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' })

/** A card waiting for the user. `since` is when it appeared, for "waiting since" and the ring on return. */
export function ConfirmCard({
  confirmId,
  card,
  since,
  onAnswer,
  titleAfter,
  detailAfter,
  rowAfter
}: {
  confirmId: string
  card: Card
  since: number
  /** Answers some other way than a chat's card: a look-up's question, by its id (D-87). */
  onAnswer?: (allow: boolean) => Promise<void>
  /** The speech box's extras (Spec 14 Part 4): "1 of 3", "for “Train times”", Open the chat. */
  titleAfter?: React.ReactNode
  detailAfter?: React.ReactNode
  rowAfter?: React.ReactNode
}) {
  const el = useRef<HTMLDivElement>(null)
  const armed = useArmed(el)
  const [pressed, setPressed] = useState<'yes' | 'no' | 'always' | null>(null)
  const [failed, setFailed] = useState(false)
  /** Why a picked folder was turned away. */
  const [refused, setRefused] = useState('')
  const [said, setSaid] = useState('')
  const [ring, setRing] = useState(false)
  const [late, setLate] = useState(false)
  const what = card.host ?? card.item ?? card.query ?? ''

  useEffect(() => {
    // Said once, politely, after the region exists. Focus moves to the card only when the user isn't typing somewhere.
    const say = setTimeout(() => setSaid(t('Otty is asking: {what}', { what: `${card.title} ${what}` })), 50)
    const active = document.activeElement
    if (!active || active === document.body) el.current?.focus({ preventScroll: true })
    const waited = setTimeout(() => setLate(true), Math.max(0, since + WAITING_MS - Date.now()))
    const back = () => document.visibilityState === 'visible' && Date.now() - since > RING_MS && setRing(true)
    document.addEventListener('visibilitychange', back)
    return () => {
      clearTimeout(say)
      clearTimeout(waited)
      document.removeEventListener('visibilitychange', back)
    }
  }, [card.title, what, since])

  const answer = (how: 'yes' | 'no' | 'always') => (e: MouseEvent) => {
    // A pointer click before the card is armed does nothing; Enter and Space on a focused button (detail 0) always count.
    if ((!armed && e.detail > 0) || pressed !== null) return
    setPressed(how)
    setFailed(false)
    const allow = how !== 'no'
    setRefused('')
    // D-109: the folder is handed over here, by this press, before the card is answered.
    const hand = async (): Promise<boolean> => {
      if (card.kind !== 'folder' || !allow) return true
      if (card.folderId) return (await window.otty.setFolderChange(card.folderId, true), true)
      const picked = await window.otty.pickFolder()
      if (picked.folder) return true
      setRefused(picked.message ?? '')
      setPressed(null)
      return false
    }
    // A look-up's question (D-87) goes back by the look-up's id, through the same channel as the Logbook's.
    const send = () => (onAnswer ? onAnswer(allow) : how === 'always' ? window.otty.respondConfirm(confirmId, true, true) : window.otty.respondConfirm(confirmId, allow))
    ;(card.kind === 'folder' && allow ? hand().then((ok) => (ok ? send() : undefined)) : send()).catch(() => {
      setPressed(null)
      setFailed(true)
    })
  }

  return (
    <div
      ref={el}
      className={`confirm-card ask${card.unusual ? ' ask--unusual' : ''}${armed ? '' : ' ask--arming'}${ring ? ' ask--ring' : ''}`}
      role="group"
      aria-labelledby={`ask-${confirmId}`}
      tabIndex={-1}
      onAnimationEnd={() => setRing(false)}
    >
      <span className="sr-only" role="status">
        {said}
      </span>
      <Icon name={card.icon ?? GLYPH[card.kind]} className="ask__glyph" />
      <div className="ask__body">
        <div className="ask__title" id={`ask-${confirmId}`}>
          {card.title}
          {titleAfter}
        </div>
        <div className="ask__detail">
          <Detail card={card} confirmId={confirmId} />
          {detailAfter}
        </div>
        {card.unusual && (
          <div className="ask__unusual">
            <Icon name="triangle-warning" />
            {unusualWords(card.unusual)}
          </div>
        )}
        <div className="confirm-card__row">
          <button className="btn btn--primary" aria-label={what ? t('{label}: {text}', { label: card.yes, text: what }) : card.yes} aria-busy={pressed === 'yes'} disabled={pressed !== null && pressed !== 'yes'} onClick={answer('yes')}>
            {card.yes}
          </button>
          <button className="btn btn--soft" aria-busy={pressed === 'no'} disabled={pressed !== null && pressed !== 'no'} onClick={answer('no')}>
            {card.no ?? (card.kind === 'window' ? t('Not now') : t('Skip'))}
          </button>
          {card.always && (
            <button className="btn btn--soft" title={card.kind === 'open' ? t('Otty won’t ask before opening pages on {host}. Take it back in Settings.', { host: card.host ?? '' }) : t('Otty won’t ask before reading pages on {host}. Take it back in Settings.', { host: card.host ?? '' })} aria-busy={pressed === 'always'} disabled={pressed !== null && pressed !== 'always'} onClick={answer('always')}>
              {t('Always for this site')}
            </button>
          )}
          {late && <span className="ask__since">{t('waiting since {time}', { time: clock(since) })}</span>}
          {rowAfter}
        </div>
        {refused && <div className="ask__failed" role="alert">{refused}</div>}
        {failed && <div className="ask__failed">{t('Couldn’t send that. Try again.')}</div>}
      </div>
    </div>
  )
}

/** What a card was answered with, kept in the chat. Undo shows only when main recorded how to take it back. */
export function ReceiptLine({ answerId, at, receipt, fresh = false }: { answerId: string; at: number; receipt: Receipt; fresh?: boolean }) {
  const [failed, setFailed] = useState(false)
  const [unopened, setUnopened] = useState(false)
  const [why, setWhy] = useState(false)
  const undo = async () => setFailed(!(await window.otty.undoReceipt(answerId, at).catch(() => false)))
  const open = async () => setUnopened(!(await window.otty.openReceipt(answerId, at).catch(() => false)))
  return (
    <>
    <div className={`receipt${receipt.allowed ? '' : ' receipt--skipped'}${fresh ? ' receipt--fresh' : ''}`}>
      <Icon name={receipt.allowed ? 'check' : 'minus-small'} />
      <span className="receipt__text">
        {t(receipt.verb)} <b>{receipt.what}</b>
        {receipt.why && ` (${receipt.why})`}
        {receipt.undone && ` · ${t('Undone')}`}
        {receipt.undo && !receipt.undone && (
          <>
            {' · '}
            <button className="receipt__undo" aria-label={receipt.undo.label} onClick={() => void undo()}>
              {t('Undo')}
            </button>
          </>
        )}
        {receipt.open && !receipt.undone && (
          <>
            {' · '}
            <button className="receipt__undo" onClick={() => void open()}>
              {t('Open Mail')}
            </button>
          </>
        )}
        {failed && ` · ${t('Couldn’t undo that.')}`}
        {unopened && ` · ${t('Couldn’t open Mail.')}`}
      </span>
      {receipt.undo && (
        <button type="button" className="icon-btn icon-btn--sm receipt__why" title={t('Why?')} aria-label={`${t('Why?')} ${receipt.what}`} aria-expanded={why} onClick={() => setWhy(!why)}>
          <Icon name="interrogation" />
        </button>
      )}
    </div>
    {why && receipt.undo && (
      <div className="why-inline">
        <Why kind="action" id={`${receipt.undo.kind}:${receipt.undo.ref}`} />
      </div>
    )}
    </>
  )
}
