import { useCallback, useEffect, useState } from 'react'
import type { GoalStepView, GoalView, LookupView, NewRecipe, PlansPage, RecipeView } from '../../../shared/plans'
import { t } from '../../../shared/i18n'
import type { RoutineView, TeachDraft } from '../../../shared/routines'
import { Icon } from '../components/Icon'
import { MenuButton } from '../components/MenuButton'
import { Otter } from '../components/Otter'
import { HoldButton } from '../panel/settings/rows'

// Plans (D-110, ROADMAP 2.8 and 2.11): goals, and what Otty does for you. Every word about them comes from main;
// a press sends an id back.

export type NewKind = 'goal' | 'watch' | 'week' | 'meetings' | 'teach' | 'replies'

const newItems = (): [NewKind, string, string, string][] => [
  ['goal', 'bullseye', t('A goal'), t('A checklist with dates. Otty can look up its own steps.')],
  ['watch', 'eye', t('Watch a page'), t('Otty looks once a day, and speaks up only when it changes.')],
  ['week', 'arrows-repeat', t('Prepare for my week'), t('A note every Monday, from your calendar and what’s due.')],
  ['meetings', 'users-alt', t('Brief me before meetings'), t('A short card on Home before you meet other people.')],
  ['teach', 'eye', t('Teach Otty a routine'), t('Do it once, and Otty can walk you through it again.')],
  ['replies', 'envelope', t('Draft replies for me'), t('Drafts wait on Home. Nothing is sent.')]
]

function NewMenu({ onPick }: { onPick: (k: NewKind) => void }) {
  return (
    <div data-tour="plans-new">
      <MenuButton glyph="plus" label={t('New')} className="plans-new">
        {(close) =>
          newItems().map(([kind, icon, label]) => (
            <button key={kind} className="menu__item" role="menuitem" onClick={() => (close(), onPick(kind))}>
              <Icon name={icon} />
              {label}
            </button>
          ))
        }
      </MenuButton>
    </div>
  )
}

function Form({ kind, onClose, onGoal, onMade }: { kind: NewKind; onClose: () => void; onGoal: (id: string) => void; onMade: () => void }) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [time, setTime] = useState('08:00')
  const [minutes, setMinutes] = useState(15)
  const [failed, setFailed] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (kind === 'teach') {
      if (!(await window.otty.teachStart())) return setFailed(true)
      return onClose()
    }
    if (kind === 'goal') {
      const id = await window.otty.newGoal({ title: a, why: '', ...(b ? { due: b } : {}), steps: [] })
      if (!id) return setFailed(true)
      return onGoal(id)
    }
    const form: NewRecipe = kind === 'watch' ? { kind, url: a, about: b, time } : kind === 'week' ? { kind, time, web: a } : kind === 'replies' ? { kind, time } : { kind, minutes }
    if (!(await window.otty.newRecipe(form))) return setFailed(true)
    onMade()
  }
  const field = (label: string, value: string, set: (v: string) => void, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="plans-form__field">
      <span>{label}</span>
      <input className="field" value={value} onChange={(e) => (set(e.target.value), setFailed(false))} {...more} />
    </label>
  )
  return (
    <form className="set-group plans-form" aria-label={newItems().find(([k]) => k === kind)![2]} onSubmit={(e) => void submit(e)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}>
      <h3 className="plans-form__title">{newItems().find(([k]) => k === kind)![2]}</h3>
      {kind === 'goal' && (
        <>
          {field(t('What do you want to get done?'), a, setA, { required: true, autoFocus: true, maxLength: 80 })}
          {field(t('By when (if there’s a date)'), b, setB, { type: 'date' })}
        </>
      )}
      {kind === 'watch' && (
        <>
          {field(t('Page address'), a, setA, { required: true, autoFocus: true, inputMode: 'url' })}
          {field(t('What do you care about?'), b, setB, { placeholder: t('The price, a new date…'), maxLength: 500 })}
          {field(t('Look every day at'), time, setTime, { type: 'time', required: true })}
          <p className="plans-form__note">{t('Looks once a day. Costs about nothing unless the page changes.')}</p>
        </>
      )}
      {kind === 'week' && (
        <>
          {field(t('Every Monday at'), time, setTime, { type: 'time', required: true, autoFocus: true })}
          {field(t('A website to check too (if you like)'), a, setA, { placeholder: 'nus.edu.sg' })}
          <p className="plans-form__note">{t('Reads your calendar, reminders and coursework. It can’t send, change or open anything.')}</p>
        </>
      )}
      {kind === 'replies' && (
        <>
          {field(t('Every day at'), time, setTime, { type: 'time', required: true, autoFocus: true })}
          <p className="plans-form__note">{t('Drafts wait on Home. Nothing goes in your mail until you say so.')}</p>
        </>
      )}
      {kind === 'meetings' && (
        <>
          <label className="plans-form__field">
            <span>{t('How long before')}</span>
            <select className="field" autoFocus value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[5, 15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {t('{n} minutes', { n })}
                </option>
              ))}
            </select>
          </label>
          <p className="plans-form__note">{t('Reads your calendar and reminders before each meeting with other people, and puts a card on Home.')}</p>
        </>
      )}
      {kind === 'teach' && <p className="plans-form__note">{t('Otty will watch what you click, not what you type.')}</p>}
      {failed && (
        <p className="plans-form__failed" role="alert">
          {kind === 'teach' ? t('Otty can’t watch while it’s paused.') : kind === 'goal' ? t('Give it a name first.') : t('That didn’t work. Check the address, and that there’s room for one more.')}
        </p>
      )}
      <div className="plans-form__row">
        <button type="submit" className="btn btn--primary btn--small" autoFocus={kind === 'teach'}>
          {kind === 'goal' ? t('Add it') : kind === 'teach' ? t('Start') : t('Start it')}
        </button>
        <button type="button" className="btn btn--soft btn--small" onClick={onClose}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  )
}

function Bar({ done, total }: { done: number; total: number }) {
  return (
    <span className="plan-progress">
      <span className="plan-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={t('{done} of {total}', { done, total })}>
        <span style={{ width: total ? `${(done / total) * 100}%` : 0 }} />
      </span>
      <span className="plan-progress__count">{t('{done} of {total}', { done, total })}</span>
    </span>
  )
}

function GoalCardRow({ goal, onOpen }: { goal: GoalView; onOpen: () => void }) {
  return (
    <li>
      <button className={`plan-goal${goal.state === 'done' ? ' plan-goal--done' : ''}`} onClick={onOpen}>
        <span className="plan-goal__head">
          <span className="plan-goal__title">{goal.title}</span>
          {goal.word && <span className={`plan-goal__word${goal.word && goal.behind && goal.state === 'active' ? ' plan-goal__word--behind' : ''}`}>{goal.word}</span>}
        </span>
        {goal.next && <span className="plan-goal__next">{goal.next}</span>}
        {goal.total > 0 && <Bar done={goal.done} total={goal.total} />}
      </button>
    </li>
  )
}

function Step({ step, act }: { step: GoalStepView; act: (a: 'tick' | 'untick' | 'remove' | 'date' | 'otty', date?: string) => void }) {
  const [dating, setDating] = useState(false)
  return (
    <li className={`plan-step${step.done ? ' plan-step--done' : ''}`}>
      <label className="plan-step__label">
        <input type="checkbox" className="check" checked={step.done} onChange={() => act(step.done ? 'untick' : 'tick')} />
        <span className="plan-step__title">{step.title}</span>
      </label>
      {step.who === 'otty' && (
        <span className="plan-step__who" role="img" aria-label={t('Otty does this')} title={t('Otty does this')}>
          <Icon name="paw" />
        </span>
      )}
      {dating ? (
        <input
          type="date"
          className="field plan-step__field"
          autoFocus
          aria-label={t('Date')}
          defaultValue={step.due}
          onChange={(e) => e.target.value && act('date', e.target.value)}
          onBlur={() => setDating(false)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && (e.stopPropagation(), setDating(false))}
        />
      ) : (
        <span className={`plan-step__due${step.overdue ? ' plan-step__due--late' : ''}`}>{step.dueWords}</span>
      )}
      <span className="plan-step__actions">
        {!step.done && (
          <button className="icon-btn icon-btn--sm" disabled={step.working} title={t('Let Otty do this')} aria-label={t('Let Otty do this')} onClick={() => act('otty')}>
            <Icon name="play" />
          </button>
        )}
        <button className="icon-btn icon-btn--sm" title={t('Change the date')} aria-label={t('Change the date')} onClick={() => setDating(true)}>
          <Icon name="calendar" />
        </button>
        <button className="icon-btn icon-btn--sm" title={t('Remove this step')} aria-label={t('Remove this step')} onClick={() => act('remove')}>
          <Icon name="cross-small" />
        </button>
      </span>
      {(step.working || step.note) && <span className="plan-step__note">{step.working ? t('Otty is on it.') : step.note}</span>}
    </li>
  )
}

function GoalPage({ goal, set, onOpenChat, onDropped }: { goal: GoalView; set: (p: PlansPage) => void; onOpenChat: (id: string) => void; onDropped: () => void }) {
  const [title, setTitle] = useState('')
  const goalAct = (a: 'pause' | 'resume' | 'done' | 'drop' | 'add', step?: { title: string }) => window.otty.goalAction(goal.id, a, step).then(set)
  return (
    <div className="plans__column">
      <header className="plan-page__head">
        <h2 className="plan-page__title">{goal.title}</h2>
        {goal.why && <p className="plan-page__why">{goal.why}</p>}
        <p className="plan-page__meta">
          {[goal.dueWords, goal.word].filter(Boolean).join(' · ')}
        </p>
        {goal.total > 0 && <Bar done={goal.done} total={goal.total} />}
      </header>
      <ul className="set-group plan-steps">
        {goal.steps.map((s) => (
          <Step key={s.id} step={s} act={(a, date) => void window.otty.stepAction(s.id, a, date).then(set)} />
        ))}
        {goal.steps.length < 12 && (
          <li>
            <form
              className="plan-add"
              onSubmit={(e) => {
                e.preventDefault()
                if (title.trim()) void goalAct('add', { title }).then(() => setTitle(''))
              }}
            >
              <Icon name="plus" />
              <input className="plan-add__field" aria-label={t('Add a step')} placeholder={t('Add a step')} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
            </form>
          </li>
        )}
      </ul>
      <footer className="plan-page__foot">
        {goal.state !== 'done' && (
          <>
            <button className="btn btn--soft btn--small" onClick={() => void goalAct(goal.state === 'paused' ? 'resume' : 'pause')}>
              {goal.state === 'paused' ? t('Resume') : t('Pause')}
            </button>
            <button className={`btn ${goal.done === goal.total ? 'btn--primary' : 'btn--soft'} btn--small`} onClick={() => void goalAct('done')}>
              {t('Mark as done')}
            </button>
          </>
        )}
        <HoldButton label={t('Hold to drop')} onDone={() => void goalAct('drop').then(onDropped)} />
        {goal.chatId && (
          <button className="link-btn plan-page__chat" onClick={() => onOpenChat(goal.chatId!)}>
            {t('Open its chat')}
          </button>
        )}
      </footer>
    </div>
  )
}

function Recipe({ recipe, open, onToggle, set, onOpenChat }: { recipe: RecipeView; open: boolean; onToggle: () => void; set: (p: PlansPage) => void; onOpenChat: (id: string) => void }) {
  const act = (a: 'on' | 'off' | 'run' | 'remove' | 'time', time?: string) => void window.otty.recipeAction(recipe.id, a, time).then(set)
  return (
    <li className="plan-recipe">
      <div className="plan-recipe__row">
        <button className="plan-recipe__main" aria-expanded={open} onClick={onToggle}>
          <Icon name={recipe.icon} />
          <span className="plan-recipe__words">
            <span className="plan-recipe__title">{recipe.title}</span>
            <span className="plan-recipe__line">{recipe.pausedWhy || recipe.line}</span>
          </span>
        </button>
        <input type="checkbox" role="switch" className="switch" aria-label={t('Keep doing “{title}”', { title: recipe.title })} checked={recipe.on} onChange={() => act(recipe.on ? 'off' : 'on')} />
      </div>
      {open && (
        <div className="plan-recipe__detail">
          <dl className="plan-lines">
            <dt>{t('When')}</dt>
            <dd className="plan-lines__when">
              {recipe.when}
              {recipe.time && <input type="time" className="field plan-lines__time" aria-label={t('Time')} value={recipe.time} onChange={(e) => e.target.value && act('time', e.target.value)} />}
            </dd>
            <dt>{t('Looks at')}</dt>
            <dd>{recipe.looks}</dd>
            <dt>{t('Puts it')}</dt>
            <dd>{recipe.puts}</dd>
            <dt>{t('Asks')}</dt>
            <dd>{recipe.brief}</dd>
          </dl>
          {recipe.runs.length > 0 && (
            <ul className="plan-runs" aria-label={t('Last few times')}>
              {recipe.runs.map((r, i) => (
                <li key={i}>
                  <span>{r.time}</span>
                  <span>{r.word}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="plan-recipe__actions">
            <button className="btn btn--soft btn--small" onClick={() => act('run')}>
              {t('Run now')}
            </button>
            {recipe.pausedWhy && (
              <button className="btn btn--primary btn--small" onClick={() => act('on')}>
                {t('Try again')}
              </button>
            )}
            {recipe.chatId && (
              <button className="icon-btn icon-btn--sm" title={t('Open its chat')} aria-label={t('Open its chat')} onClick={() => onOpenChat(recipe.chatId!)}>
                <Icon name="comment-alt" />
              </button>
            )}
            <HoldButton label={t('Hold to remove')} onDone={() => act('remove')} />
          </div>
        </div>
      )}
    </li>
  )
}

function Lookup({ item, onCancel }: { item: LookupView; onCancel: () => void }) {
  return (
    <li className="plan-recipe plan-recipe__row">
      <span className="plan-recipe__main">
        <Icon name="lookup" />
        <span className="plan-recipe__words">
          <span className="plan-recipe__title">{item.title}</span>
          <span className="plan-recipe__line">{item.line}</span>
        </span>
      </span>
      <button className="icon-btn icon-btn--sm" title={t('Cancel')} aria-label={t('Cancel “{title}”', { title: item.title })} onClick={onCancel}>
        <Icon name="cross-small" />
      </button>
    </li>
  )
}

/** What Otty just watched (D-123), for the user to check. Nothing of it is kept until Save. */
function Review({ draft }: { draft: TeachDraft }) {
  const [title, setTitle] = useState(draft.title)
  const [rows, setRows] = useState(() => draft.steps.map((s, from) => ({ from, ...s })))
  const edit = (i: number, more: Partial<(typeof rows)[number]>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...more } : r)))
  const move = (i: number, by: number) => {
    const next = [...rows]
    next.splice(i + by, 0, ...next.splice(i, 1))
    setRows(next)
  }
  return (
    <form
      className="set-group teach"
      aria-label={t('Check the steps')}
      onSubmit={(e) => {
        e.preventDefault()
        void window.otty.teachSave({ title, steps: rows.map(({ from, text, you }) => ({ from, text, you })) })
      }}
    >
      <h3 className="plans-form__title">{t('Check the steps')}</h3>
      <label className="plans-form__field">
        <span>{t('What it’s called')}</span>
        <input className="field" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <ol className="teach__steps">
        {rows.map((r, i) => (
          <li key={r.from} className="teach__step">
            <span className="teach__n">{i + 1}</span>
            <input className="field teach__text" aria-label={t('Step {n}', { n: i + 1 })} value={r.text} maxLength={300} onChange={(e) => edit(i, { text: e.target.value })} />
            <span className="teach__actions">
              <button type="button" className="icon-btn icon-btn--sm" disabled={i === 0} title={t('Move up')} aria-label={t('Move up')} onClick={() => move(i, -1)}>
                <Icon name="angle-small-up" />
              </button>
              <button type="button" className="icon-btn icon-btn--sm" disabled={i === rows.length - 1} title={t('Move down')} aria-label={t('Move down')} onClick={() => move(i, 1)}>
                <Icon name="angle-small-down" />
              </button>
              <button type="button" className="icon-btn icon-btn--sm" title={t('Remove this step')} aria-label={t('Remove this step')} onClick={() => setRows(rows.filter((x) => x !== r))}>
                <Icon name="cross-small" />
              </button>
            </span>
            <label className="teach__you">
              <input type="checkbox" className="check" checked={r.you} disabled={r.locked} onChange={(e) => edit(i, { you: e.target.checked })} />
              <span>{t('You type this')}</span>
            </label>
          </li>
        ))}
      </ol>
      <div className="plans-form__row">
        <button type="submit" className="btn btn--primary btn--small" disabled={!rows.length}>
          {t('Save')}
        </button>
        <button type="button" className="btn btn--soft btn--small" onClick={() => void window.otty.teachDiscard()}>
          {t('Throw away')}
        </button>
      </div>
    </form>
  )
}

function Routine({ routine, onPlay }: { routine: RoutineView; onPlay: () => void }) {
  return (
    <li className="plan-recipe plan-recipe__row">
      <span className="plan-recipe__main">
        <Icon name="paw" />
        <span className="plan-recipe__words">
          <span className="plan-recipe__title">{routine.title}</span>
          <span className="plan-recipe__line">{routine.line}</span>
        </span>
      </span>
      <button className="icon-btn icon-btn--sm" title={t('Play')} aria-label={t('Play “{title}”', { title: routine.title })} onClick={onPlay}>
        <Icon name="play" />
      </button>
      <HoldButton label={t('Hold to remove')} onDone={() => void window.otty.removeRoutine(routine.id)} />
    </li>
  )
}

export function Plans({ goalId, onGoal, onOpenChat, teaching = false, onTeaching }: { goalId: string | null; onGoal: (id: string | null) => void; onOpenChat: (chatId: string) => void; teaching?: boolean; onTeaching?: () => void }) {
  const [page, setPage] = useState<PlansPage | null>(null)
  const [picked, setForm] = useState<NewKind | null>(null)
  // "Teach Otty a routine" from the menu bar lands on its form.
  const form = teaching ? 'teach' : picked
  const closeForm = () => (setForm(null), onTeaching?.())
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(() => void window.otty.plans().then(setPage, (err) => console.error('Could not read plans', err)), [])
  useEffect(() => {
    load()
    return window.otty.onPlans(load)
  }, [load])
  if (!page) return <div className="frame__screen plans" />
  const goal = page.goals.find((g) => g.id === goalId)
  if (goal)
    return (
      <div className="frame__screen plans">
        <GoalPage key={goal.id} goal={goal} set={setPage} onOpenChat={onOpenChat} onDropped={() => onGoal(null)} />
      </div>
    )
  const rest = page.recipes.length + page.lookups.length + page.routines.length > 0
  const empty = !page.goals.length && !rest && !page.draft
  return (
    <div className="frame__screen plans">
      <div className="plans__column">
        {!page.goals.length && !rest && (form || page.draft) && (
          <div className="plans-head plans-head--alone">
            <NewMenu onPick={setForm} />
          </div>
        )}
        {form && <Form key={form} kind={form} onClose={closeForm} onGoal={(id) => (closeForm(), load(), onGoal(id))} onMade={() => (closeForm(), load())} />}
        {page.draft && <Review key={page.draft.steps.map((s) => s.text).join() + page.draft.title} draft={page.draft} />}
        {empty && !form && (
          <div className="plans-empty">
            <Otter state="idle" size={96} />
            <h2>{t('What would you like to hand over?')}</h2>
            <p>{t('Tell Otty something you want to get done, or something to keep an eye on.')}</p>
            <div className="plans-choices" data-tour="plans-new">
              {newItems().map(([kind, icon, label, line]) => (
                <button key={kind} type="button" className="plans-choice" onClick={() => setForm(kind)}>
                  <Icon name={icon} />
                  <span>
                    <span className="plans-choice__name">{label}</span>
                    <span className="plans-choice__line">{line}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {page.goals.length > 0 && (
          <section aria-label={t('Goals')}>
            <div className="plans-head">
              <h3 className="set-group__label">{t('Goals')}</h3>
              <NewMenu onPick={setForm} />
            </div>
            <ul className="plan-goals">
              {page.goals.map((g) => (
                <GoalCardRow key={g.id} goal={g} onOpen={() => onGoal(g.id)} />
              ))}
            </ul>
          </section>
        )}
        {rest && (
          <section aria-label={t('Things Otty does for you')}>
            <div className="plans-head">
              <h3 className="set-group__label">{t('Things Otty does for you')}</h3>
              {!page.goals.length && <NewMenu onPick={setForm} />}
            </div>
            <ul className="set-group plan-recipes">
              {page.routines.map((r) => (
                <Routine
                  key={r.id}
                  routine={r}
                  onPlay={() =>
                    void window.otty.playRoutine(r.id).then((played) => {
                      if (played) onOpenChat(played.chatId)
                    })
                  }
                />
              ))}
              {page.recipes.map((r) => (
                <Recipe key={r.id} recipe={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} set={setPage} onOpenChat={onOpenChat} />
              ))}
              {page.lookups.map((l) => (
                <Lookup key={l.id} item={l} onCancel={() => void window.otty.stopActivity(l.id).then(load)} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
