import { useEffect, useRef, useState } from 'react'
import { m, useAnimate, useReducedMotion } from 'motion/react'
import { KEEPSAKES, keepsakeWords, PROMISE_CHARS, PROMISES_MAX, type DenPage, type DenStats, type KeepsakeId, type StoryItem } from '../../../shared/den'
import { t, uiLocale } from '../../../shared/i18n'
import floatPaddle from '../assets/otty/float-paddle.webp'
import floatPaddle2 from '../assets/otty/float-paddle-2.webp'
import float from '../assets/otty/float.webp'
import { CoveOtty, useCoveWater } from '../components/Cove'
import { Icon } from '../components/Icon'
import { InWater, Ripple } from '../components/InWater'
import { glide, swell, T } from '../lib/motion'
import { KeepsakeShell, Shell } from './shells'

// Otty's den (D-124): the cove close to the water. Otty to play with, what you've gathered, and a few little things for
// today. Everything here is one-shot: nothing moves by itself but Otty floating.

const KICK: [string, string][] = [
  [float, 'rest'],
  [floatPaddle, 'kick'],
  [floatPaddle2, 'kick-back']
]
const SNACK = 'application/x-otty-snack'

type Toss = { n: number; x: number; y: number; phase: 'fly' | 'out' | 'back' }

/** The play: a shell arcs onto the water, Otty swims to it and brings it home. Reduced motion shows where it landed. */
function usePlay(stage: React.RefObject<HTMLDivElement | null>) {
  const reduced = useReducedMotion()
  const [toss, setToss] = useState<Toss | null>(null)
  const [scope, animate] = useAnimate<HTMLSpanElement>()
  const count = useRef(0)
  const throwTo = (x: number, y: number) => {
    const box = stage.current?.getBoundingClientRect()
    if (!box || toss) return
    // Offsets from Otty, kept inside the stage.
    const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v))
    setToss({ n: ++count.current, x: clamp(x, Math.max(40, box.width / 2 - 56)), y: clamp(y, box.height / 4), phase: 'fly' })
  }
  const toRandom = () => throwTo((Math.random() < 0.5 ? -1 : 1) * (130 + Math.random() * 60), 20 + Math.random() * 40)
  const phase = toss?.phase
  useEffect(() => {
    if (!toss) return
    const fetched = () => {
      window.otty.petInteract?.('pat')
      setToss(null)
    }
    if (reduced) {
      const rest = setTimeout(fetched, 1500)
      return () => clearTimeout(rest)
    }
    if (phase === 'fly') return
    const el = scope.current
    if (!el) return
    const run = animate(el, phase === 'out' ? { x: toss.x * 0.82, y: toss.y * 0.6 } : { x: 0, y: 0 }, { duration: T.camera, ease: swell })
    let gone = false
    void run.then(() => {
      if (gone) return
      if (phase === 'out') setToss({ ...toss, phase: 'back' })
      else fetched()
    })
    return () => {
      gone = true
      run.stop()
    }
    // toss is read whole, but only a new throw or a new leg of it starts a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toss?.n, phase, reduced, animate, scope])
  const landed = () => setToss((s) => (s && s.phase === 'fly' ? { ...s, phase: 'out' } : s))
  return { toss, scope, throwTo, toRandom, landed, swimming: !reduced && (phase === 'out' || phase === 'back') }
}

function Stage({ page, onPage }: { page: DenPage; onPage: (p: DenPage | null) => void }) {
  const stage = useRef<HTMLDivElement>(null)
  const down = useRef<{ x: number; y: number } | null>(null)
  const play = usePlay(stage)
  const water = useCoveWater()
  const [ring, setRing] = useState(0)
  const eat = () => {
    if (!page.snacks) return
    setRing((n) => n + 1)
    window.otty.petInteract?.('feed-drop')
    void window.otty.feedDen().then(onPage)
  }
  /** Where a point on screen is, from Otty's middle. */
  const fromOtty = (x: number, y: number) => {
    const otty = stage.current!.querySelector('.den__otty')!.getBoundingClientRect()
    return { x: x - (otty.left + otty.width / 2), y: y - (otty.top + otty.height * 0.6) }
  }
  const over = (e: React.DragEvent) => e.dataTransfer.types.includes(SNACK)
  // Heading right, he turns: his head is on the left of the painting.
  const right = play.toss ? (play.toss.phase === 'out') === play.toss.x > 0 : false
  return (
    <div
      className="den__stage"
      ref={stage}
      onPointerDown={(e) => {
        down.current = e.target === e.currentTarget ? { x: e.clientX, y: e.clientY } : null
      }}
      onPointerUp={(e) => {
        const from = down.current
        down.current = null
        if (!from) return
        const start = fromOtty(from.x, from.y)
        const flick = { x: e.clientX - from.x, y: e.clientY - from.y }
        // A press lands where it was; a flick carries the shell on.
        if (Math.hypot(flick.x, flick.y) < 16) play.throwTo(start.x, start.y)
        else play.throwTo(start.x + flick.x * 2.5, start.y + flick.y * 2.5)
      }}
    >
      <div
        className="den__otty"
        data-swimming={play.swimming || undefined}
        onDragOver={(e) => over(e) && e.preventDefault()}
        onDragEnter={(e) => over(e) && window.otty.petInteract?.('feed-over')}
        onDragLeave={(e) => over(e) && !e.currentTarget.contains(e.relatedTarget as Node) && window.otty.petInteract?.('feed-leave')}
        onDrop={(e) => {
          if (!over(e)) return
          e.preventDefault()
          eat()
        }}
      >
        <CoveOtty />
        <Ripple trigger={ring} className="den__ring" />
        <span className="den__swimmer" ref={play.scope} aria-hidden="true">
          {play.swimming && (
            <span className={`den__facing${right ? ' den__facing--right' : ''}`}>
              {KICK.map(([src, beat]) => (
                <span key={beat} className={`pool__swap pool__swap--${beat}`}>
                  <InWater water={water} maskSrc={src} frames={<img className="cove-otty__img" src={src} alt="" draggable={false} />} />
                </span>
              ))}
              {play.toss?.phase === 'back' && <Shell form="scallop" tone="var(--chart-2)" className="den__carried" />}
            </span>
          )}
        </span>
        {play.toss && play.toss.phase !== 'back' && (
          <span key={play.toss.n} className="den__tossed" style={{ translate: `${play.toss.x}px ${play.toss.y}px` }} aria-hidden="true">
            <m.span
              className="den__arc"
              initial={{ x: -play.toss.x, y: -play.toss.y - 40, rotate: -200 }}
              animate={{ x: 0, y: [-play.toss.y - 40, -play.toss.y - 130, 0], rotate: 0 }}
              transition={{ duration: T.drift, ease: glide }}
              onAnimationComplete={play.landed}
            >
              <Shell form="scallop" tone="var(--chart-2)" />
            </m.span>
            {play.toss.phase === 'out' && <Ripple trigger={play.toss.n} className="den__splash" />}
          </span>
        )}
      </div>
      <div className="den__dock">
        {page.snacks > 0 && (
          <ul className="den__basket" aria-label={t('Snack basket')}>
            {Array.from({ length: page.snacks }, (_, i) => (
              <li key={i}>
                <span className="den__snack" draggable onDragStart={(e) => e.dataTransfer.setData(SNACK, '1')} onDragEnd={() => window.otty.petInteract?.('feed-leave')}>
                  <Shell form="clam" tone="var(--chart-4)" />
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="den__buttons den__glass" role="group" aria-label={t('Play with Otty')}>
          <button className="den__button" title={page.snacks ? t('Give a snack') : t('The basket is empty for now')} aria-label={t('Give a snack')} disabled={!page.snacks} onClick={eat}>
            <Icon name="snack" />
          </button>
          <button className="den__button" title={t('Toss a shell')} aria-label={t('Toss a shell')} disabled={!!play.toss} onClick={play.toRandom}>
            <Icon name="shell" />
          </button>
          <button className="den__button" title={t('Pat Otty')} aria-label={t('Pat Otty')} onClick={() => (stage.current?.querySelector('.cove-otty') as HTMLElement | null)?.click()}>
            <Icon name="paw" />
          </button>
        </div>
      </div>
    </div>
  )
}

function Keepsakes({ page }: { page: DenPage }) {
  const [picked, setPicked] = useState<KeepsakeId | null>(null)
  const have = new Map(page.keepsakes.map((k) => [k.id, k]))
  const shown = picked ?? page.keepsakes.at(-1)?.id ?? KEEPSAKES[0]
  const words = keepsakeWords(shown)
  return (
    <section className="den__card den__glass den__keepsakes" data-tour="keepsakes" aria-label={t('Keepsakes')}>
      <h2 className="den__head">{t('Keepsakes')}</h2>
      <ul className="den__shelf">
        {KEEPSAKES.map((id) => {
          const got = have.get(id)
          const w = keepsakeWords(id)
          return (
            <li key={id}>
              <button
                className={`den__keepsake${got ? '' : ' den__keepsake--locked'}${got?.fresh ? ' den__keepsake--new' : ''}`}
                title={got ? w.title : w.hint}
                aria-label={got ? w.title : t('Not found yet: {hint}', { hint: w.hint })}
                aria-pressed={shown === id}
                onClick={() => setPicked(id)}
              >
                <KeepsakeShell id={id} />
              </button>
            </li>
          )
        })}
      </ul>
      <p className="den__words" aria-live="polite">
        <b>{have.has(shown) ? words.title : words.hint}</b>
        {have.has(shown) && <span>{words.line}</span>}
      </p>
    </section>
  )
}

function Promises({ page, onPage, onKept }: { page: DenPage; onPage: (p: DenPage | null) => void; onKept: () => void }) {
  const [text, setText] = useState('')
  const [everyDay, setEveryDay] = useState(false)
  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    void window.otty.addPromise(text, everyDay).then(onPage)
    setText('')
    setEveryDay(false)
  }
  return (
    <section className="den__card den__glass den__promises" aria-label={t('Little promises')}>
      <h2 className="den__head">{t('Little promises')}</h2>
      <ul className="den__list">
        {page.promises.map((p) => (
          <li key={p.id} className="den__promise">
            <label>
              <input
                type="checkbox"
                className="check"
                checked={p.kept}
                onChange={(e) => {
                  if (e.target.checked) onKept()
                  void window.otty.tickPromise(p.id, e.target.checked).then(onPage)
                }}
              />
              <span className="den__promise-text">{p.text}</span>
              {p.everyDay && <span className="den__daily">{t('Every day')}</span>}
            </label>
            <button className="icon-btn icon-btn--sm den__drop" title={t('Remove')} aria-label={t('Remove “{words}”', { words: p.text })} onClick={() => void window.otty.dropPromise(p.id).then(onPage)}>
              <Icon name="cross-small" />
            </button>
          </li>
        ))}
      </ul>
      {page.promises.length < PROMISES_MAX && (
        <form className="den__add" onSubmit={add}>
          <span className="den__add-row">
            <input className="den__input" value={text} maxLength={PROMISE_CHARS} placeholder={t('A walk, water, 20 pages')} aria-label={t('A little promise for today')} onChange={(e) => setText(e.target.value)} />
            <button className="icon-btn icon-btn--sm" title={t('Add')} aria-label={t('Add')} disabled={!text.trim()}>
              <Icon name="plus" />
            </button>
          </span>
          {text && (
            <label className="den__every">
              <input type="checkbox" className="check" checked={everyDay} onChange={(e) => setEveryDay(e.target.checked)} />
              {t('Every day')}
            </label>
          )}
        </form>
      )}
    </section>
  )
}

/** This month's growing numbers, only those above zero. */
function statLines(s: DenStats): string[] {
  return [
    s.words === 1 ? t('1 new word this month') : s.words > 1 && t('{n} new words this month', { n: s.words }),
    s.kept === 1 ? t('1 thing kept this month') : s.kept > 1 && t('{n} things kept this month', { n: s.kept }),
    s.lookups === 1 ? t('1 look-up this month') : s.lookups > 1 && t('{n} look-ups this month', { n: s.lookups }),
    s.promises === 1 ? t('1 little promise kept this month') : s.promises > 1 && t('{n} little promises kept this month', { n: s.promises })
  ].filter((l): l is string => !!l)
}

function storyLine(item: StoryItem): string {
  if (item.kind === 'keepsake') return keepsakeWords(item.id).title
  if (item.kind === 'goal') return t('Goal reached: {title}', { title: item.title })
  if (item.kind === 'month') return t('A month of swimming together')
  return item.years === 1 ? t('A year of swimming together') : t('{n} years of swimming together', { n: item.years })
}

function Story({ page, onClose }: { page: DenPage; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    close.current?.focus()
    // Esc closes the sheet, not the window.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', esc, true)
    return () => {
      window.removeEventListener('keydown', esc, true)
      before?.focus()
    }
  }, [onClose])
  const stats = statLines(page.stats)
  return (
    <div className="den__veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="den__sheet" role="dialog" aria-modal="true" aria-label={t('Our story')}>
        <header className="den__sheet-head">
          <h2 className="den__head">{t('Our story')}</h2>
          <button ref={close} className="icon-btn icon-btn--sm" title={t('Close')} aria-label={t('Close')} onClick={onClose}>
            <Icon name="cross-small" />
          </button>
        </header>
        {stats.length > 0 && (
          <ul className="den__stats">
            {stats.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        {page.story.length ? (
          <ol className="den__story">
            {page.story.map((item, i) => (
              <li key={i}>
                <time dateTime={new Date(item.at).toISOString()}>{new Date(item.at).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' })}</time>
                <span>{storyLine(item)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="den__none">{t('Your story starts with your first hello.')}</p>
        )}
      </div>
    </div>
  )
}

export function Den() {
  const [page, setPage] = useState<DenPage | null>(null)
  const [story, setStory] = useState(false)
  const [spin, setSpin] = useState(0)
  useEffect(() => {
    const load = () => void window.otty.den().then(setPage, () => {})
    load()
    return window.otty.onLogbook(load)
  }, [])
  // A reload marks nothing new, so a shine already on show stays for this visit.
  const show = (next: DenPage | null) => next && setPage((was) => ({ ...next, keepsakes: next.keepsakes.map((k) => ({ ...k, fresh: k.fresh || !!was?.keepsakes.find((w) => w.id === k.id)?.fresh })) }))
  return (
    <div className={`frame__screen den cove-scroll${spin ? ` den--spin${spin % 2}` : ''}`}>
      {page && (
        <div className="den__layout">
          <button className="den__story-btn den__glass" onClick={() => setStory(true)}>
            <Icon name="book-alt" />
            {t('Our story')}
          </button>
          <Stage page={page} onPage={show} />
          <Keepsakes page={page} />
          <Promises
            page={page}
            onPage={show}
            onKept={() => {
              setSpin((n) => n + 1)
              window.otty.petInteract?.('pat')
            }}
          />
        </div>
      )}
      {page && story && <Story page={page} onClose={() => setStory(false)} />}
    </div>
  )
}
