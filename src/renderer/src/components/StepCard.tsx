import { useEffect, useRef, useState } from 'react'
import type { PressOffer, Step, StepCard as Card, StepSpot } from '../../../shared/types'
import { t, uiLocale } from '../../../shared/i18n'
import { checklistCode } from '../../../shared/checklist'
import { ConfirmCard } from './ConfirmCard'
import { Icon } from './Icon'
import { KeepList } from './KeepList'

/** The button's words. With no app to act in, only what works anywhere gets one. */
function buttonLabel(step: Step, app?: string): string | null {
  const a = step.action
  if (!a || step.manual) return null
  switch (a.kind) {
    case 'copy':
      return t('Copy')
    case 'open':
      return t('Open')
    case 'paste':
      if (!app) return t('Copy')
      return a.mode === 'insert' ? t('Paste into {app}', { app }) : t('Replace in {app}', { app })
    case 'menu':
      return app ? t('Click {path}', { path: a.path.join(' › ') }) : null
    case 'keys':
      return app ? t('Press for me') : null
  }
}

/** D-113: the step's control, cut out of the picture the question carried, ringed. */
const CROP = { w: 280, h: 140 }
function Spot({ spot, n }: { spot: StepSpot; n: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { box } = spot
  // Twice the control's size at least, at most the picture itself.
  const w = Math.min(spot.width, Math.max(CROP.w, box.width * 2))
  const h = Math.min(spot.height, Math.max(CROP.h, box.height * 3))
  const x = Math.max(0, Math.min(spot.width - w, box.x + box.width / 2 - w / 2))
  const y = Math.max(0, Math.min(spot.height - h, box.y + box.height / 2 - h / 2))
  const scale = Math.min(1, CROP.w / w, CROP.h / h)
  useEffect(() => {
    const img = new Image()
    img.onload = () => canvas.current?.getContext('2d')?.drawImage(img, x, y, w, h, 0, 0, w * scale, h * scale)
    img.src = spot.src
  }, [spot.src, x, y, w, h, scale])
  const at = { left: (box.x - x) * scale, top: (box.y - y) * scale, width: box.width * scale, height: box.height * scale }
  return (
    <figure className="step__spot" role="img" aria-label={t('Step {n} on your picture', { n })} style={{ width: w * scale, height: h * scale }}>
      <canvas ref={canvas} width={Math.round(w * scale)} height={Math.round(h * scale)} />
      <span className="step__spot-box" style={at}>
        <span className="step__spot-n">{n}</span>
      </span>
    </figure>
  )
}

function StepRow({ answerId, step, index, current, app, stuck, spot, redo }: { answerId: string; step: Step; index: number; current: boolean; app?: string; stuck: boolean; spot?: StepSpot; redo?: () => void }) {
  const [sure, setSure] = useState(false)
  const [working, setWorking] = useState(false)
  /** After Show me: whether Otty can press what the paw is on, and whether it asks first. */
  const [offer, setOffer] = useState<PressOffer>(null)
  const [offerSure, setOfferSure] = useState(false)
  /** When the look was asked for, for the card's "waiting since". */
  const [asked, setAsked] = useState(0)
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
    const next = await window.otty.showStep(answerId, index)
    setAsked(Date.now())
    setOffer(next)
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
        aria-label={step.done ? t('Step {n}: done', { n: index + 1 }) : t('Step {n}: not done', { n: index + 1 })}
        onClick={() => void window.otty.tickStep(answerId, index, !step.done)}
      >
        {step.done ? <Icon name="check" /> : index + 1}
      </button>
      <div className="step__body">
        <div className="step__text">{step.text}</div>
        {step.you && !step.done && <div className="step__yours">{t('You do this one')}</div>}
        {step.action?.kind === 'keys' && <kbd className="step__keys">{step.action.combo}</kbd>}
        {(step.action?.kind === 'paste' || step.action?.kind === 'copy') && <code className="step__paste">{step.action.text}</code>}
        {(label || step.target) && !step.done && (
          <div className="step__row">
            {step.target && (
              // D-94: Otty's paw points at the control on screen; the user presses it.
              <button className="btn btn--small btn--soft" title={t('Show me where “{target}” is', { target: step.target.label })} onClick={() => void show()}>
                <Icon name="paw" />
                {t('Show me')}
              </button>
            )}
            {typeof offer === 'string' && (
              <button className={`btn btn--small ${offer === 'ask' ? 'btn--warn' : 'btn--soft'}`} onClick={() => void pressIt()}>
                {offerSure ? t('Sure? Press it') : t('Press it for me')}
              </button>
            )}
            {offerSure && (
              <button className="btn btn--small btn--soft" onClick={() => setOfferSure(false)}>
                {t('No')}
              </button>
            )}
            {label && (
              <button className={`btn btn--small ${step.risky ? 'btn--warn' : 'btn--soft'}`} disabled={working} onClick={press}>
                {sure ? t('Sure?') : label}
              </button>
            )}
            {sure && (
              <button className="btn btn--small btn--soft" onClick={() => setSure(false)}>
                {t('No')}
              </button>
            )}
          </div>
        )}
        {spot && !step.done && <Spot spot={spot} n={index + 1} />}
        {step.note && <div className="step__note">{step.note}</div>}
        {redo && step.note && !step.done && (
          <div className="step__row">
            <button className="btn btn--small btn--soft" onClick={redo}>
              {t('Watch me do this one again')}
            </button>
          </div>
        )}
        {offer && typeof offer === 'object' && (
          <ConfirmCard
            confirmId={`look-${answerId}-${index}`}
            card={offer.look}
            since={asked}
            onAnswer={async (yes) => {
              setOffer(await window.otty.lookStep(answerId, index, yes))
            }}
          />
        )}
        {current && stuck && (
          <div className="step__row">
            <button className="btn btn--small btn--soft" onClick={() => void window.otty.tickStep(answerId, index, true)}>
              {t('Done')}
            </button>
            <button className="icon-btn" title={t('Let Otty check it')} aria-label={t('Let Otty check it')} onClick={() => void window.otty.checkStep(answerId, index)}>
              <Icon name="eye" />
            </button>
            <button className="step__stuck" onClick={() => void window.otty.stuckOnStep(answerId, index)}>
              {t('I’m stuck')}
            </button>
          </div>
        )}
      </div>
    </li>
  )
}

const clock = (ms: number): string => new Date(ms).toLocaleTimeString(uiLocale() ?? [], { hour: 'numeric', minute: '2-digit' })

/** Start the first one (D-92): the first step on Otty's calendar from now, with its Undo right there. */
function StartFirst({ answerId, start }: { answerId: string; start: NonNullable<Card['start']> }) {
  return (
    <div className="step-card__start">
      {start.until ? (
        <>
          <Icon name="calendar-clock" />
          <span className="step-card__start-text">{t('On your calendar until {time}', { time: clock(start.until) })}</span>
          <button className="btn btn--small btn--soft" onClick={() => void window.otty.startFirstStep(answerId, false)}>
            {t('Undo')}
          </button>
        </>
      ) : (
        <button className="btn btn--small btn--primary" onClick={() => void window.otty.startFirstStep(answerId, true)}>
          {t('Start the first one · {n} min', { n: start.minutes })}
        </button>
      )}
    </div>
  )
}

/** "Worked here before · Pages 14.2", or the page the steps came from. Nothing when it's what the model knows. */
function From({ from }: { from: NonNullable<Card['from']> }) {
  if (from.kind === 'page') {
    return (
      <div className="step-card__from">
        <a href={from.url} target="_blank" rel="noreferrer">
          {t('From {host}', { host: new URL(from.url).hostname.replace(/^www\./, '') })}
        </a>
      </div>
    )
  }
  const app = [from.app, from.version].filter(Boolean).join(' ')
  return <div className="step-card__from">{from.now ? t('Worked in {app}. You have {now}.', { app, now: from.now }) : t('Worked here before · {app}', { app })}</div>
}

/** A routine's one button (D-123): one press of the user's presses one control. The user's own steps wait. */
function DoNext({ answerId, step }: { answerId: string; step: Step }) {
  const [sure, setSure] = useState(false)
  const [working, setWorking] = useState(false)
  if (step.you) {
    return (
      <span className="step-card__start-text" role="status">
        {t('Your turn. Tick it when you’ve done it.')}
      </span>
    )
  }
  const go = async () => {
    setWorking(true)
    const answer = await window.otty.doNextStep(answerId, sure ? true : undefined)
    setSure(answer === 'ask')
    setWorking(false)
  }
  return (
    <button className={`btn btn--small ${sure ? 'btn--warn' : 'btn--primary'}`} disabled={working} onClick={() => void go()}>
      {sure ? t('Sure? Do it') : t('Do the next step')}
    </button>
  )
}

/** A checklist under an answer. The model proposes; nothing happens until the user presses a button. */
export function StepCard({ answerId, card, guiding = false, stuck = true, keepAt = -1 }: { answerId: string; card: Card; guiding?: boolean; stuck?: boolean; keepAt?: number }) {
  const [spots, setSpots] = useState<StepSpot[]>([])
  // Read once the answer is finished, so the steps are all there.
  const aims = stuck ? checklistCode(card) : ''
  useEffect(() => {
    if (aims) void window.otty.stepSpots?.(answerId).then(setSpots, () => {})
  }, [answerId, aims])
  const done = card.steps.filter((s) => s.done).length
  const current = card.steps.findIndex((s) => !s.done)
  const left = card.steps.filter((s) => !s.done && s.target).length
  // A routine's first step opens the app and wasn't watched.
  const opens = card.steps[0]?.action?.kind === 'open' ? 1 : 0
  return (
    <div className="step-card">
      <div className="step-card__head">
        <span className="step-card__title">{card.title}</span>
        <span className="step-card__count">
          {t('{done} of {total}', { done, total: card.steps.length })}
        </span>
        {keepAt >= 0 && <KeepList answerId={answerId} index={keepAt} />}
      </div>
      <ol className="step-list">
        {card.steps.map((s, i) => (
          <StepRow key={i} answerId={answerId} step={s} index={i} current={i === current} app={card.app?.name} stuck={stuck} spot={spots.find((x) => x.index === i)} redo={card.routine && i === current && i >= opens ? () => void window.otty.teachStart(card.routine!.id, i - opens) : undefined} />
        ))}
      </ol>
      {/* D-94: one place to point at is Show me's; two or more, Otty can follow along. */}
      {guiding ? (
        <div className="step-card__start" role="status">
          <Icon name="paw" />
          <span className="step-card__start-text">{t('Otty is guiding you. You do the steps.')}</span>
          <button className="btn btn--small btn--soft" onClick={() => void window.otty.stopShowing()}>
            {t('Stop')}
          </button>
        </div>
      ) : (
        stuck &&
        (left > 1 || (card.routine && current >= 0)) && (
          <div className="step-card__start">
            {card.routine && current >= 0 && <DoNext key={current} answerId={answerId} step={card.steps[current]} />}
            {left > 1 && (
              <button className="btn btn--small btn--soft" title={t('Otty’s paw points at each step in turn, as you do them')} onClick={() => void window.otty.guideMe(answerId)}>
                <Icon name="paw" />
                {t('Guide me')}
              </button>
            )}
          </div>
        )
      )}
      {card.start && !card.steps[0].done && <StartFirst answerId={answerId} start={card.start} />}
      {card.from && <From from={card.from} />}
    </div>
  )
}
