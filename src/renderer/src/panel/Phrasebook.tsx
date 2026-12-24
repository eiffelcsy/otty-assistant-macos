import { useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import { LANGUAGE_SHORT } from '../../../shared/languages'
import { fold } from '../../../shared/match'
import { blanked, schedule, SITTING, whenWords } from '../../../shared/practice'
import type { Phrase, PracticeAnswer } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { Otter } from '../components/Otter'

const langName = (p: Phrase) => (p.lang === 'en' ? t('English') : LANGUAGE_SHORT[p.lang])

const answers = (): { id: PracticeAnswer; label: string }[] => [
  { id: 'again', label: t('Again') },
  { id: 'good', label: t('Got it') },
  { id: 'easy', label: t('Easy') }
]

/** One card at a time. Space shows the meaning, then 1, 2 or 3. No score and no streak. */
function Practice({ cards, onAnswer, onDone }: { cards: Phrase[]; onAnswer: (id: string, answer: PracticeAnswer) => void; onDone: () => void }) {
  const [at, setAt] = useState(0)
  const [shown, setShown] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const card = cards[at]

  const answer = (a: PracticeAnswer) => {
    onAnswer(card.id, a)
    setShown(false)
    setAt(at + 1)
  }

  useEffect(() => box.current?.focus(), [at, shown])
  useEffect(() => {
    if (!card) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.repeat) return
      // A focused button presses itself.
      if (e.key === ' ' && !shown && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        setShown(true)
      }
      const picked = shown && answers()[Number(e.key) - 1]
      if (picked) answer(picked.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!card)
    return (
      <div className="practice practice--done" ref={box} tabIndex={-1}>
        <Otter state="happy" size={96} />
        <p className="practice__term">{t('That’s all for today.')}</p>
        <button className="btn btn--soft" onClick={onDone}>
          {t('Back to the phrasebook')}
        </button>
      </div>
    )
  return (
    <div className="practice" ref={box} tabIndex={-1} aria-live="polite">
      <button className="icon-btn icon-btn--sm practice__close" title={t('Stop practising')} aria-label={t('Stop practising')} onClick={onDone}>
        <Icon name="cross-small" />
      </button>
      <p className="practice__term">{card.term}</p>
      {card.example && <p className="practice__example">{shown ? card.example : blanked(card.example, card.term)}</p>}
      {shown ? (
        <>
          <p className="practice__meaning">{card.meaning}</p>
          <div className="practice__answers">
            {answers().map((a, i) => (
              <button key={a.id} className="btn btn--soft practice__answer" data-keys={String(i + 1)} onClick={() => answer(a.id)}>
                {a.label}
                <span className="practice__when">{whenWords(schedule(card, a.id, 0).days)}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <button className="btn btn--primary" onClick={() => setShown(true)}>
          {t('Show')} <kbd>{t('Space')}</kbd>
        </button>
      )}
    </div>
  )
}

export function Phrasebook({ phrases, onChange, practising, onPractising }: { phrases: Phrase[]; onChange: (all: Phrase[]) => void; practising: boolean; onPractising: (on: boolean) => void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [now] = useState(() => Date.now())
  const due = phrases.filter((p) => p.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt)
  // The sitting's cards are fixed when it starts, so answering one doesn't reshuffle the rest.
  const [sitting, setSitting] = useState<Phrase[] | null>(null)
  if (practising && !sitting && phrases.length) setSitting(due.slice(0, SITTING))

  if (practising && sitting)
    return (
      <Practice
        cards={sitting}
        onAnswer={(id, a) => void window.otty.answerPhrase(id, a).then(onChange)}
        onDone={() => {
          setSitting(null)
          onPractising(false)
        }}
      />
    )

  const found = phrases.filter((p) => fold(`${p.term} ${p.meaning}`).includes(fold(query.trim())))
  return (
    <div className="phrasebook">
      <div className="phrasebook__top">
        <input className="field" type="search" placeholder={t('Search your phrases')} aria-label={t('Search your phrases')} value={query} onChange={(e) => setQuery(e.target.value)} />
        {due.length > 0 && (
          <button className="btn btn--primary btn--small" onClick={() => onPractising(true)}>
            {t('Practise {n}', { n: Math.min(due.length, SITTING) })}
          </button>
        )}
      </div>
      {found.length === 0 && <p className="hint">{t('No phrase matches that.')}</p>}
      <ul className="memory-list">
        {found.map((p) => (
          <li key={p.id} className="phrase">
            <button type="button" className="phrase__row" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
              <span className="phrase__term">{p.term}</span>
              {open !== p.id && <span className="phrase__meaning">{p.meaning}</span>}
              <span className="phrase__tags">
                {langName(p)}
                {p.dueAt <= now && <span className="phrase__due">{t('To practise')}</span>}
              </span>
            </button>
            {open === p.id && (
              <div className="phrase__more">
                <p>{p.meaning}</p>
                {p.example && <p className="phrase__example">{p.example}</p>}
                <button className="btn btn--quiet btn--small" onClick={() => void window.otty.removePhrase(p.id).then(onChange)}>
                  {t('Remove')}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
