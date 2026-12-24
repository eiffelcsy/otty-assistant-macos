import { useState } from 'react'
import type { GoalDraft, RecipeCardLines } from '../../../shared/plans'
import { t } from '../../../shared/i18n'
import { Icon } from './Icon'

// What's inside a recipe or goal card (D-110). Edits go to main as they're made; main checks them and keeps them on
// the waiting card.

export function RecipeLines({ confirmId, plan }: { confirmId: string; plan: RecipeCardLines }) {
  const [time, setTime] = useState(plan.time)
  const row = (label: string, value: React.ReactNode) => (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  )
  return (
    <>
      <dl className="plan-lines">
        {row(
          t('When'),
          <span className="plan-lines__when">
            {plan.when}
            {time !== undefined && (
              <input
                type="time"
                className="field plan-lines__time"
                aria-label={t('Time')}
                value={time}
                onChange={(e) => {
                  setTime(e.target.value)
                  if (e.target.value) void window.otty.editCard(confirmId, { time: e.target.value })
                }}
              />
            )}
          </span>
        )}
        {row(t('Looks at'), plan.looks)}
        {row(t('Puts it'), plan.puts)}
        {plan.brief && row(t('Asks'), plan.brief)}
      </dl>
      <div className="ask__sub">{plan.cant}</div>
      <div className="ask__meta">{plan.cost}</div>
    </>
  )
}

export function GoalEdit({ confirmId, goal }: { confirmId: string; goal: GoalDraft }) {
  const [draft, setDraft] = useState(goal)
  const change = (next: GoalDraft) => {
    setDraft(next)
    void window.otty.editCard(confirmId, { goal: next })
  }
  const step = (i: number, to: Partial<GoalDraft['steps'][number]>) => change({ ...draft, steps: draft.steps.map((s, n) => (n === i ? { ...s, ...to } : s)) })
  return (
    <div className="goal-edit">
      <input className="field goal-edit__title" aria-label={t('Goal')} maxLength={80} value={draft.title} onChange={(e) => change({ ...draft, title: e.target.value })} />
      <ol className="goal-edit__steps">
        {draft.steps.map((s, i) => (
          <li key={i} className="goal-edit__step">
            <input className="field goal-edit__name" aria-label={t('Step {n}', { n: i + 1 })} maxLength={80} value={s.title} onChange={(e) => step(i, { title: e.target.value })} />
            <input type="date" className="field goal-edit__date" aria-label={t('Date of step {n}', { n: i + 1 })} value={s.due ?? ''} onChange={(e) => step(i, { due: e.target.value || undefined })} />
            <span className="goal-edit__who">{s.who === 'otty' && <span role="img" aria-label={t('Otty does this')} title={t('Otty does this')}><Icon name="paw" /></span>}</span>
            <button className="icon-btn icon-btn--sm" title={t('Remove this step')} aria-label={t('Remove this step')} onClick={() => change({ ...draft, steps: draft.steps.filter((_, n) => n !== i) })}>
              <Icon name="cross-small" />
            </button>
          </li>
        ))}
      </ol>
      {draft.steps.length < 12 && (
        <button className="ask__more" onClick={() => change({ ...draft, steps: [...draft.steps, { title: '', who: 'user' }] })}>
          {t('Add a step')}
        </button>
      )}
      {draft.steps.some((s) => s.who === 'otty') && <div className="ask__meta">{t('Steps with a paw: Otty looks them up on public web pages when they’re due.')}</div>}
    </div>
  )
}
