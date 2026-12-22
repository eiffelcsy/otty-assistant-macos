import { useState } from 'react'
import type { PressOffer, Step, StepCard as Card } from '../../../shared/types'
import { Icon } from './Icon'

/** The button's words. With no app to act in, only what works anywhere gets one. */
function buttonLabel(step: Step, app?: string): string | null {
  const a = step.action
  if (!a || step.manual) return null
  switch (a.kind) {
    case 'copy':
      return 'Copy'
    case 'open':
      return 'Open'
    case 'paste':
      if (!app) return 'Copy'
      return a.mode === 'insert' ? `Paste into ${app}` : `Replace in ${app}`
    case 'menu':
      return app ? `Click ${a.path.join(' › ')}` : null
    case 'keys':
      return app ? 'Press for me' : null
  }
}

function StepRow({ answerId, step, index, current, app, stuck }: { answerId: string; step: Step; index: number; current: boolean; app?: string; stuck: boolean }) {
  const [sure, setSure] = useState(false)
  const [working, setWorking] = useState(false)
  /** After Show me: whether Otty can press what the paw is on, and whether it asks first. */
  const [offer, setOffer] = useState<PressOffer>(null)
  const [offerSure, setOfferSure] = useState(false)
  const label = buttonLabel(step, app)

  const press = async () => {
    if (step.risky && !sure) return setSure(true)
    setSure(false)
    setWorking(true)
    await window.otty.runStep(answerId, index, step.risky ? true : undefined)
    setWorking(false)
  }

  const show = async () => {
    setOffer(null)
    setOfferSure(false)
    setOffer(await window.otty.showStep(answerId, index))
  }

  const pressIt = async () => {
    if (offer === 'ask' && !offerSure) return setOfferSure(true)
    setOffer(null)
    setOfferSure(false)
    await window.otty.pressStep(answerId, index, offer === 'ask' ? true : undefined)
  }

  return (
    <li className={`step${step.done ? ' step--done' : ''}${current ? ' step--current' : ''}`}>
      <button
        className="step__tick"
        role="checkbox"
        aria-checked={!!step.done}
        aria-label={`Step ${index + 1}: ${step.done ? 'done' : 'not done'}`}
        onClick={() => void window.otty.tickStep(answerId, index, !step.done)}
      >
        {step.done ? <Icon name="check" /> : index + 1}
      </button>
      <div className="step__body">
        <div className="step__text">{step.text}</div>
        {step.action?.kind === 'keys' && <kbd className="step__keys">{step.action.combo}</kbd>}
        {(step.action?.kind === 'paste' || step.action?.kind === 'copy') && <code className="step__paste">{step.action.text}</code>}
        {(label || step.target) && !step.done && (
          <div className="step__row">
            {step.target && (
              // D-94: Otty's paw points at the control on screen; the user presses it.
              <button className="btn btn--small btn--soft" title={`Show me where “${step.target.label}” is`} onClick={() => void show()}>
                <Icon name="paw" />
                Show me
              </button>
            )}
            {offer && (
              <button className={`btn btn--small ${offer === 'ask' ? 'btn--warn' : 'btn--soft'}`} onClick={() => void pressIt()}>
                {offerSure ? 'Sure? Press it' : 'Press it for me'}
              </button>
            )}
            {offerSure && (
              <button className="btn btn--small btn--soft" onClick={() => setOfferSure(false)}>
                No
              </button>
            )}
            {label && (
              <button className={`btn btn--small ${step.risky ? 'btn--warn' : 'btn--soft'}`} disabled={working} onClick={press}>
                {sure ? 'Sure?' : label}
              </button>
            )}
            {sure && (
              <button className="btn btn--small btn--soft" onClick={() => setSure(false)}>
                No
              </button>
            )}
          </div>
        )}
        {step.note && <div className="step__note">{step.note}</div>}
        {current && stuck && (
          <div className="step__row">
            <button className="btn btn--small btn--soft" onClick={() => void window.otty.tickStep(answerId, index, true)}>
              Done
            </button>
            <button className="btn btn--small btn--soft" onClick={() => void window.otty.checkStep(answerId, index)}>
              Done, check it
            </button>
            <button className="step__stuck" onClick={() => void window.otty.stuckOnStep(answerId, index)}>
              I’m stuck
            </button>
          </div>
        )}
      </div>
    </li>
  )
}

const clock = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** Start the first one (D-92): the first step on Otty's calendar from now, with its Undo right there. */
function StartFirst({ answerId, start }: { answerId: string; start: NonNullable<Card['start']> }) {
  return (
    <div className="step-card__start">
      {start.until ? (
        <>
          <Icon name="calendar-clock" />
          <span className="step-card__start-text">On your calendar until {clock(start.until)}</span>
          <button className="btn btn--small btn--soft" onClick={() => void window.otty.startFirstStep(answerId, false)}>
            Undo
          </button>
        </>
      ) : (
        <button className="btn btn--small btn--primary" onClick={() => void window.otty.startFirstStep(answerId, true)}>
          Start the first one · {start.minutes} min
        </button>
      )}
    </div>
  )
}

/** A checklist under an answer. The model proposes; nothing happens until the user presses a button. */
export function StepCard({ answerId, card, guiding = false, stuck = true }: { answerId: string; card: Card; guiding?: boolean; stuck?: boolean }) {
  const done = card.steps.filter((s) => s.done).length
  const current = card.steps.findIndex((s) => !s.done)
  const left = card.steps.filter((s) => !s.done && s.target).length
  return (
    <div className="step-card">
      <div className="step-card__head">
        <span className="step-card__title">{card.title}</span>
        <span className="step-card__count">
          {done} of {card.steps.length}
        </span>
      </div>
      <ol className="step-list">
        {card.steps.map((s, i) => (
          <StepRow key={i} answerId={answerId} step={s} index={i} current={i === current} app={card.app?.name} stuck={stuck} />
        ))}
      </ol>
      {/* D-94: one place to point at is Show me's; two or more, Otty can follow along. */}
      {guiding ? (
        <div className="step-card__start" role="status">
          <Icon name="paw" />
          <span className="step-card__start-text">Otty is guiding you. You do the steps.</span>
          <button className="btn btn--small btn--soft" onClick={() => void window.otty.stopShowing()}>
            Stop
          </button>
        </div>
      ) : (
        left > 1 &&
        stuck && (
          <div className="step-card__start">
            <button className="btn btn--small btn--soft" title="Otty’s paw points at each step in turn, as you do them" onClick={() => void window.otty.guideMe(answerId)}>
              <Icon name="paw" />
              Guide me
            </button>
          </div>
        )
      )}
      {card.start && !card.steps[0].done && <StartFirst answerId={answerId} start={card.start} />}
    </div>
  )
}
