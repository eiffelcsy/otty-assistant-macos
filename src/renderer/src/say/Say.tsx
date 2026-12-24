import { useEffect, useRef, useState } from 'react'
import type { SayPage } from '../../../shared/types'
import { ConfirmCard } from '../components/ConfirmCard'
import { Icon } from '../components/Icon'
import { t } from '../../../shared/i18n'

// D-87, Spec 14 Part 4: the pool's speech box. Otty asks a look-up's question here when no window shows its chat.
// Main sends the words; this sends back only the look-up's id and the answer, and main checks the question is still
// the one shown. It never takes the focus (main shows it inactive), and never links to the page itself. With no
// question waiting it can ask with a few answers to pick from (D-96), or say a short line, like "Copied!", which
// goes by itself (D-91).

/** The tail's half width, so its tip sits at `tailX`. */
const TAIL_HALF = 6

/** The question, as Spec 01's card with the box's extras. `since` is when this box first showed it. */
function Asked({ id, card, ...extras }: { id: string; card: SayPage['items'][number]['card'] } & Pick<React.ComponentProps<typeof ConfirmCard>, 'titleAfter' | 'detailAfter' | 'rowAfter'>) {
  const [since] = useState(() => Date.now())
  return <ConfirmCard confirmId={`say-${id}`} card={card} since={since} onAnswer={(allow) => window.otty.sayDecide(id, allow)} {...extras} />
}

export function Say() {
  const [page, setPage] = useState<SayPage | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => window.otty.onSay(setPage), [])
  const item = page?.items[0]
  // The box on show: a question, or a line Otty says (D-91). Each is its own element, so the size is watched again.
  const shown = item ? `ask ${item.id}` : (page?.ask?.title ?? page?.line ?? null)

  // The window fits the box: its words, plus the tail.
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const fit = new ResizeObserver(() => window.otty.sayHeight(el.getBoundingClientRect().height + 8))
    fit.observe(el)
    return () => fit.disconnect()
  }, [shown])

  if (!page) return null
  const tail = { ['--tail-x' as string]: `${page.tailX - TAIL_HALF}px` }
  if (!item && page.ask) {
    const { title, detail, answers, offered, why } = page.ask
    const menu = offered ? () => void window.otty.sayMenu() : undefined
    return (
      <div className={`say${page.below ? ' say--below' : ''}`} style={tail}>
        <div
          ref={box}
          key={title}
          className={`say__box${offered ? ' say__box--offered' : ''}`}
          role="alertdialog"
          aria-modal="false"
          aria-labelledby="say-pick"
          onContextMenu={(e) => {
            e.preventDefault()
            menu?.()
          }}
        >
          {menu && (
            <button className="icon-btn icon-btn--sm say__more" title={t('More')} aria-label={t('More')} aria-haspopup="menu" onClick={menu}>
              <Icon name="menu-dots" />
            </button>
          )}
          <button className="icon-btn icon-btn--sm say__close" title={t('Not now')} aria-label={t('Not now')} onClick={() => void window.otty.sayAnswer(null)}>
            <Icon name="cross-small" />
          </button>
          <div className="ask__title say__pick" id="say-pick">
            {title}
          </div>
          <div className="ask__meta">{detail}</div>
          {why && (
            <ul className="say__why" aria-label={t('Why this?')}>
              {why.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
          <div className="confirm-card__row">
            {answers.map((a, i) => (
              <button key={a} className="btn btn--soft btn--small" onClick={() => void window.otty.sayAnswer(i)}>
                {a}
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }
  if (!item)
    return page.line ? (
      <div className={`say${page.below ? ' say--below' : ''}`} style={tail}>
        <div ref={box} key={page.line} className="say__box say__box--line" role="status">
          {page.line}
        </div>
      </div>
    ) : null
  const count = page.items.length
  return (
    <div className={`say${page.below ? ' say--below' : ''}`} style={tail}>
      <div ref={box} key={`${item.id}${item.card.host ?? ''}${item.card.rest ?? ''}`} className="say__box" role="alertdialog" aria-modal="false" aria-labelledby={`ask-say-${item.id}`}>
        <button className="icon-btn icon-btn--sm say__close" title={t('Not now')} aria-label={t('Not now')} onClick={() => void window.otty.sayDismiss(item.id)}>
          <Icon name="cross-small" />
        </button>
        <Asked
          id={item.id}
          card={item.card}
          titleAfter={count > 1 && <span className="say__count"> {t('1 of {count}', { count })}</span>}
          detailAfter={<div className="ask__meta say__for">{t('for “{title}”', { title: item.title })}</div>}
          rowAfter={
            <button className="icon-btn icon-btn--sm say__open" title={t('Open the chat')} aria-label={t('Open the chat')} onClick={() => void window.otty.sayOpen(item.id)}>
              <Icon name="arrow-up-right-from-square" />
            </button>
          }
        />
      </div>
    </div>
  )
}
