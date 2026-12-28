import { useCallback, useContext, useEffect, useState } from 'react'
import type { CalendarItem, DayPage, HomeNeed, HomePage, LogControl, Words } from '../../../shared/types'
import { Kit } from '../features/Kit'
import { useFeatures, useWidgets } from '../features/useFeatures'
import { flipWidget, HOME_WIDGETS, WIDGET_NAMES, type HomeWidget } from '../../../shared/homeWidgets'
import type { MyTile } from '../../../shared/tiles'
import { MenuButton } from '../components/MenuButton'
import { addDays, clock, comma, dayStart, shortDay } from '../calendar/time'
import { AnimatePresence, m } from 'motion/react'
import { Icon } from '../components/Icon'
import { T, surface } from '../lib/motion'
import { Ready } from './Ready'
import { CoveOtty } from '../components/Cove'
import { StillMove } from '../frame/Frame'
import { t } from '../../../shared/i18n'

// Home (D-66, Spec 06): the otter, how things stand in one sentence, then only the blocks with something in them.
// Every word comes from main (`core/home/`); deciding an item sends its Logbook id through the same channels as the
// Logbook and the chat's cards. Laid out by its own width (container queries), never the window's.

const jobId = (id: string) => id.slice(id.indexOf(':') + 1)

/** Main's words, with their bold parts. */
function Said({ words }: { words: Words }) {
  return (
    <>
      {words.map((w, i) => (w.strong ? <b key={i}>{w.text}</b> : <span key={i}>{w.text}</span>))}
    </>
  )
}

async function decide(item: HomeNeed, c: LogControl, onOpenChat: (id: string) => void, onOpenEntry: (id: string) => void): Promise<void> {
  const id = jobId(item.id)
  if (item.id.startsWith('recipe:')) {
    await window.otty.recipeAction(id, c.kind === 'remove' ? 'remove' : 'on')
    return
  }
  if (c.kind === 'allow' || c.kind === 'deny') return window.otty.answerActivity(id, c.kind === 'allow')
  if (c.kind === 'resume') return window.otty.resumeActivity(id)
  if (c.kind === 'retry') return window.otty.retryActivity(id)
  if (c.kind === 'carry-on') {
    await window.otty.saveSettings({ workPaused: false })
    return
  }
  if (c.kind === 'open-work') return window.otty.openWork(id).then(() => onOpenChat(''))
  if (c.kind === 'open' && item.chatId && item.id.startsWith('card:')) return onOpenChat(item.chatId)
  if (c.kind === 'open') return window.otty.openActivity(id).then(() => onOpenChat(''))
  onOpenEntry(item.id)
}

/** Home arrives in reading order, 60 ms apart: the greeting, then each block; not when it takes over from the empty chat (Spec 09). */
const arrive = (order: number, calm: boolean) =>
  calm ? { ...surface, initial: false as const } : { ...surface, animate: { ...surface.animate, transition: { delay: 0.1 + order * 0.06 } } }

/**
 * A block surfaces when it has something in it and ebbs away when it's empty; the blocks around it glide to their new
 * place (`layout="position"`, so glass and text are moved, never stretched).
 */
export function Block({ label, glyph, value, wait, order, shared, action, children }: { label: string; glyph: string; value?: string; wait?: boolean; order: number; shared?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <m.section layout="position" {...arrive(order, false)} data-shared={shared} className={`home-block${wait ? ' home-block--wait' : ''}`} aria-label={label}>
      <h2 className="home-block__head">
        <Icon name={glyph} />
        <span className="home-block__label">{label}</span>
        {value && <span className="home-block__value">{value}</span>}
        {action}
      </h2>
      {children}
    </m.section>
  )
}

function Needs({ page, fresh, onOpenChat, onOpenEntry, onOpenLogbook }: { page: HomePage; fresh: boolean; onOpenChat: (id: string) => void; onOpenEntry: (id: string) => void; onOpenLogbook: () => void }) {
  const [open, setOpen] = useState(0)
  return (
    <Block label={t('Needs you')} glyph="inbox-in" value={String(page.needs.total)} wait order={1}>
      <ul className="home-needs">
        {/* A decided item ebbs out of the flow at once and the rest glide up under it; the next one opens in place. */}
        <AnimatePresence mode="popLayout" initial={false}>
          {page.needs.items.map((item, i) =>
            i === open ? (
              <m.li key={item.id} layout="position" exit={surface.exit} className="home-need home-need--open">
                <Icon name={item.glyph} className="home-need__glyph" />
                <m.div className="home-need__body" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: T.quick }}>
                  <div className="home-need__question">{item.question}</div>
                  <div className="home-need__subject">{item.subject}</div>
                  <div className="home-need__actions">
                    {item.actions.map((c) => (
                      <button key={c.kind} className={`btn btn--small ${c.primary ? 'btn--primary' : 'btn--quiet'}`} disabled={!fresh} onClick={() => void decide(item, c, onOpenChat, onOpenEntry)}>
                        {c.label}
                      </button>
                    ))}
                    <span className="home-need__since">{item.since}</span>
                  </div>
                </m.div>
              </m.li>
            ) : (
              <m.li key={item.id} layout="position" exit={surface.exit} className="home-need">
                <button className="home-need__fold" onClick={() => setOpen(i)}>
                  <Icon name={item.glyph} className="home-need__glyph" />
                  <span className="home-need__question">{item.question}</span>
                  <span className="home-need__since">{item.since}</span>
                </button>
              </m.li>
            )
          )}
        </AnimatePresence>
      </ul>
      {page.needs.total > page.needs.items.length && (
        <button className="home-more" onClick={onOpenLogbook}>
          {t('{n} more in the Logbook', { n: page.needs.total - page.needs.items.length })}
        </button>
      )}
    </Block>
  )
}

/** D-105: the next thing on the calendar, with how long there is. Ticks once a minute, only while Home is on show. */
function Next({ next }: { next: NonNullable<DayPage['next']> }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(tick)
  }, [])
  const mins = Math.ceil((next.at - now) / 60_000)
  if (mins <= 0) return null
  const soon = mins < 60 ? t('in {n} min', { n: mins }) : mins < 240 ? t('in {h} h {m} min', { h: Math.floor(mins / 60), m: mins % 60 }) : null
  return (
    <p className="home-next">
      <span className="home-next__title">{t('Next: {title}', { title: next.title })}</span>
      <span className="home-next__when">
        {next.time}
        {soon && `, ${soon}`}
      </span>
    </p>
  )
}

const dueMarks = () => ({ reminders: ['brand-apple', t('Reminders')], canvas: ['brand-canvas', 'Canvas'], otty: ['paw', 'Otty'] }) as const

/** D-105: what's due, from the connections. A source that couldn't be read says so and can be tried again. */
function Due({ day, onRetry }: { day: DayPage; onRetry: () => void }) {
  return (
    <Block label={t('Due')} glyph="list-check" order={2}>
      <ul className="home-after home-due">
        {day.due.map((d, i) => (
          <li key={i} className="home-due__row">
            <span className="home-due__title" title={d.title}>
              {d.title}
            </span>
            <span className="home-after__when">{d.when}</span>
            <span className="home-due__mark" role="img" aria-label={dueMarks()[d.source][1]} title={dueMarks()[d.source][1]}>
              <Icon name={dueMarks()[d.source][0]} />
            </span>
          </li>
        ))}
        {day.more > 0 && <li className="home-cal__clear">{t('and {n} more', { n: day.more })}</li>}
        {day.failed.map((line) => (
          <li key={line} className="home-cal__clear home-due__failed">
            <span>{line}</span>
            <button className="icon-btn icon-btn--sm" title={t('Try again')} aria-label={t('Try again')} onClick={onRetry}>
              <Icon name="rotate-right" />
            </button>
          </li>
        ))}
      </ul>
    </Block>
  )
}

const stateWords = (state: HomePage['today']['ticks'][number]['state']): string =>
  state === 'done' ? t('done') : state === 'failed' ? t('couldn’t finish') : state === 'now' ? t('now') : t('later')

function Today({ page, next, onOpenEntry, onOpenPlans }: { page: HomePage; next?: DayPage['next']; onOpenEntry: (id: string) => void; onOpenPlans: (goalId?: string) => void }) {
  const [unfolded, setUnfolded] = useState(false)
  return (
    <Block label={t('Today')} glyph="clock" value={page.today.date} order={2}>
      {next && <Next next={next} />}
      <ol className="home-river">
        {page.today.folded > 0 && !unfolded && (
          <li className="home-tick home-tick--folded">
            <span className="home-tick__time" />
            <span className="home-tick__dot" />
            <button className="home-tick__text home-more" onClick={() => setUnfolded(true)}>
              {t('{n} earlier', { n: page.today.folded })}
            </button>
          </li>
        )}
        {page.today.ticks.map((tick) => (
          <li key={tick.id} className={`home-tick home-tick--${tick.state}`}>
            <span className="home-tick__time">{tick.time}</span>
            <span className="home-tick__dot" aria-hidden="true" />
            <button className="home-tick__text" aria-label={[tick.time, stateWords(tick.state), tick.title].join(comma())} onClick={() => (tick.id.startsWith('goal:') ? onOpenPlans(tick.id.slice(5)) : onOpenEntry(tick.id))}>
              <span className="home-tick__line">
                <Said words={tick.text} />
              </span>
              {tick.sub && <span className="home-tick__sub">{tick.sub}</span>}
            </button>
          </li>
        ))}
      </ol>
    </Block>
  )
}

function After({ page, onOpenEntry, onOpenComingUp }: { page: HomePage; onOpenEntry: (id: string) => void; onOpenComingUp: () => void }) {
  return (
    <Block label={t('Looking after')} glyph="arrows-repeat" value={String(page.after.total)} order={3}>
      <ul className="home-after">
        {page.after.items.map((a) => (
          <li key={a.id}>
            <button className="home-after__row" onClick={() => onOpenEntry(a.id)}>
              <Icon name={a.repeat ? 'arrows-repeat' : 'calendar'} />
              <span className="home-after__title">{a.title}</span>
              <span className="home-after__when">{a.when}</span>
            </button>
          </li>
        ))}
      </ul>
      {page.after.total > page.after.items.length && (
        <button className="home-more" onClick={onOpenComingUp}>
          {t('All in the Logbook')}
        </button>
      )}
    </Block>
  )
}

/** Today's calendar (D-86): what's left of the day, or tomorrow's first event on a clear day. */
function CalendarWidget({ onOpen }: { onOpen: () => void }) {
  const [got, setGot] = useState<{ items: CalendarItem[]; now: number } | null>(null)
  // shortcut: refreshed when Home opens or the Logbook changes, not on a timer; a past event stays until then.
  const load = useCallback(() => {
    const today = dayStart(Date.now())
    void window.otty.calendarRange(today, addDays(today, 2)).then(
      (r) => setGot({ items: r.items, now: Date.now() }),
      () => setGot({ items: [], now: Date.now() })
    )
  }, [])
  useEffect(() => {
    load()
    return window.otty.onLogbook(load)
  }, [load])
  const items = got?.items ?? null
  const now = got?.now ?? 0
  const tomorrow = addDays(dayStart(now), 1)
  const left = (items ?? []).filter((e) => e.start < tomorrow && e.end > now).sort((a, b) => a.start - b.start)
  const next = left.length ? null : (items ?? []).filter((e) => e.start >= tomorrow).sort((a, b) => a.start - b.start)[0]
  const open = (
    <button className="icon-btn icon-btn--sm home-block__open" title={t('Open Calendar')} data-keys="⌘5" onClick={onOpen}>
      <Icon name="arrow-small-right" />
    </button>
  )
  return (
    <Block label={t('Calendar')} glyph="calendar" value={got ? shortDay(now) : undefined} order={2} action={open}>
      {items && (
        <ul className="home-after home-cal">
          {left.slice(0, 5).map((e) => (
            <li key={e.id}>
              <button className={`home-after__row${e.start <= now ? ' home-cal--now' : ''}`} onClick={onOpen}>
                <span className="home-cal__time">{e.allDay ? t('All day') : clock(e.start)}</span>
                <span className="home-after__title">{e.title}</span>
              </button>
            </li>
          ))}
          {!left.length && (
            <li className="home-cal__clear">
              {next ? (
                <>
                  {t('Nothing else today. Tomorrow:')} <b>{next.allDay ? next.title : `${clock(next.start)} ${next.title}`}</b>
                </>
              ) : (
                t('A clear day.')
              )}
            </li>
          )}
        </ul>
      )}
    </Block>
  )
}

/** D-110: up to three goals under way. */
function GoalsWidget({ goals, onOpen }: { goals: NonNullable<HomePage['goals']>; onOpen: (id?: string) => void }) {
  return (
    <Block label={t('Goals')} glyph="bullseye" order={3}>
      <ul className="home-after">
        {goals.map((g) => (
          <li key={g.id}>
            <button className="home-after__row" onClick={() => onOpen(g.id)}>
              <span className="home-goal__title">
                <span>{g.title}</span>
                {g.next && <span className="home-after__when">{g.next}</span>}
              </span>
              <span className="home-after__when">{g.behind ? t('Behind') : t('{done} of {total}', { done: g.done, total: g.total })}</span>
            </button>
          </li>
        ))}
      </ul>
    </Block>
  )
}

/** Words due to practise (ROADMAP 5.6): one line, and nothing at all when none are. */
function PhrasesWidget({ onPractise }: { onPractise: () => void }) {
  const [due, setDue] = useState(0)
  useEffect(() => {
    void window.otty.listPhrases().then((all) => setDue(all.filter((p) => p.dueAt <= Date.now()).length), () => {})
  }, [])
  if (!due) return null
  return (
    <Block label={t('Phrasebook')} glyph="bookmark" order={4}>
      <ul className="home-after">
        <li>
          <button className="home-after__row" onClick={onPractise}>
            <Icon name="arrow-small-right" />
            <span className="home-after__title">{due === 1 ? t('1 word to practise') : t('{n} words to practise', { n: due })}</span>
          </button>
        </li>
      </ul>
    </Block>
  )
}

/** The user's own tiles that need no capture (D-86): one tap starts a new chat with the tile's question. */
function TilesWidget({ tiles, needsModel, onAsk, onMake }: { tiles: MyTile[]; needsModel?: boolean; onAsk: (text: string) => void; onMake: () => void }) {
  const mine = tiles.filter((tile) => tile.when === 'any')
  const add = (
    <button className="icon-btn icon-btn--sm home-block__open" title={t('Make a tile')} onClick={onMake}>
      <Icon name="plus" />
    </button>
  )
  return (
    <Block label={t('My tiles')} glyph="apps" order={4} action={add}>
      <ul className="home-after">
        {mine.map((tile) => (
          <li key={tile.id}>
            <button className="home-after__row" title={needsModel ? t('Needs a model') : tile.prompt} disabled={needsModel} onClick={() => onAsk(tile.prompt)}>
              <Icon name={tile.icon} />
              <span className="home-after__title">{tile.name}</span>
              {needsModel && <span className="home-after__needs">{t('Needs a model')}</span>}
            </button>
          </li>
        ))}
        {!mine.length && <li className="home-cal__clear">{t('Save a question you ask often, and it lands here.')}</li>}
      </ul>
    </Block>
  )
}

export interface HomeProps {
  /** No key yet (onboarding's Later): tiles can't ask. */
  needsModel?: boolean
  /** Just through onboarding's practice. */
  firstTip?: boolean
  /** D-129: Show me around, offered beside the first tip. */
  onTour?: () => void
  onOpenChat: (chatId: string) => void
  /** Opens an entry in the Logbook, by its id. */
  onOpenEntry: (id: string) => void
  onOpenLogbook: (view: 'wait' | 'next' | 'sent') => void
  /** Try asking: fills the message box, never sends. */
  onSuggest: (text: string) => void
  suggestions: string[]
  /** D-86: the widgets on, in Home's order, and the user's tiles. */
  widgets: HomeWidget[]
  tiles: MyTile[]
  onWidgets: (widgets: HomeWidget[]) => void
  /** Starts a new chat with these words, as typed (a tile). */
  onAsk: (text: string) => void
  onOpenCalendar: () => void
  onOpenPlans: (goalId?: string) => void
  onMakeTile: () => void
  onPractise: () => void
  /** Otty’s den (D-124), while it’s on. */
  onOpenDen?: () => void
}

/** The last page shown, so Home opens on it instead of an empty frame while the next one loads (Spec 09). */
let lastPage: HomePage | null = null
let lastDay: DayPage | null = null

export function Home({ onOpenChat, onOpenEntry, onOpenLogbook, onSuggest, suggestions, widgets, tiles, onWidgets, onAsk, onOpenCalendar, onOpenPlans, onMakeTile, onPractise, onOpenDen, needsModel, firstTip, onTour }: HomeProps) {
  const on = (w: HomeWidget) => widgets.includes(w)
  // D-55: features with a widget of their own, and all of them for Customise.
  const [features] = useFeatures()
  const mine = features?.filter((f) => f.state === 'on' && f.uses.includes('home')) ?? []
  const theirs = useWidgets(widgets.join(' '))
  const [page, setPage] = useState<HomePage | null>(lastPage)
  // Spec 09: taking over from the empty chat, what mounts with Home skips its arrival; anything that appears later arrives.
  const still = useContext(StillMove)
  const [calm] = useState(still)
  // The cached page is shown at once, but nothing on it can be decided until the fresh one is in.
  const [fresh, setFresh] = useState(false)
  // D-105: connections are slower, so Home draws without them and fills them in.
  const [day, setDay] = useState<DayPage | null>(lastDay)
  const loadDay = useCallback(
    (again = false) =>
      void window.otty.homeDay(again).then(
        (d) => {
          lastDay = d
          setDay(d)
        },
        () => {}
      ),
    []
  )
  useEffect(() => {
    loadDay()
    return window.otty.onLogbook(() => loadDay())
  }, [loadDay])
  const load = useCallback(
    () =>
      void window.otty.home().then((p) => {
        lastPage = p
        setPage(p)
        setFresh(true)
      }),
    []
  )
  useEffect(() => {
    load()
    return window.otty.onLogbook(load)
  }, [load])
  if (!page) return <div className="home cove-scroll" />
  return (
    <div className="home cove-scroll">
      {/* The greeting on the sky and Otty in the water, over the frame's cove (D-74, Spec 07). */}
      <div className="cove-hero">
        <div className="cove-hero__words" data-shared="words">
          <m.div className="cove-hero__arrive" data-fresh {...arrive(0, calm)}>
            <span className="cove-hero__date">{page.date}</span>
            <h1 className="cove-hero__hello">{page.greeting}</h1>
            <p className="cove-hero__sentence" aria-live="polite">
              {page.status}
            </p>
          </m.div>
        </div>
        {/* A press stays a pat; a right-click goes to the den, as its place in the menu does. */}
        <div
          className="home-otty"
          onContextMenu={(e) => {
            if (!onOpenDen) return
            e.preventDefault()
            onOpenDen()
          }}
        >
          <CoveOtty />
        </div>
      </div>
      <div className="home__column">
        {firstTip && (
          <p className="home-first-tip" role="status">
            {t('Try it on something you’re reading.')}
            <button className="btn btn--quiet btn--small" onClick={onTour}>
              {t('Show me around')}
            </button>
          </p>
        )}
        {page.now.length > 0 && (
          <m.div className="home__now" {...arrive(1, calm)}>
            {page.now.map((n) => (
              <button key={n.id} className="home-now" onClick={() => onOpenEntry(n.id)}>
                <span className={`home-now__dot${n.paused ? ' home-now__dot--paused' : ''}`} aria-hidden="true" />
                <span>
                  <Said words={n.text} />
                </span>
              </button>
            ))}
          </m.div>
        )}
        <div className="home__blocks">
          {page.morning && (
            <m.button className="home-morning" {...arrive(1, calm)} onClick={() => onOpenChat(page.morning!.chatId)}>
              <Icon name="sun" />
              <span className="home-morning__title">{page.morning.title}</span>
              <span className="home-morning__open">{t('Open')}</span>
            </m.button>
          )}
          <Ready onOpenChat={onOpenChat} onOpenCalendar={onOpenCalendar} />
          <AnimatePresence initial={!calm}>
            {page.needs.total > 0 && <Needs key="needs" page={page} fresh={fresh} onOpenChat={onOpenChat} onOpenEntry={onOpenEntry} onOpenLogbook={() => onOpenLogbook('wait')} />}
          </AnimatePresence>
          <div className="home__pair">
            <div className="home__side">
              <AnimatePresence initial={!calm}>
                {on('calendar') && <CalendarWidget key="calendar" onOpen={onOpenCalendar} />}
                {on('due') && day && day.due.length + day.failed.length > 0 && <Due key="due" day={day} onRetry={() => loadDay(true)} />}
                {on('today') && (page.today.ticks.length + page.today.folded > 0 || day?.next) && <Today key="today" page={page} next={day?.next} onOpenEntry={onOpenEntry} onOpenPlans={onOpenPlans} />}
              </AnimatePresence>
            </div>
            <div className="home__side">
              <AnimatePresence initial={!calm}>
                {on('goals') && page.goals && <GoalsWidget key="goals" goals={page.goals} onOpen={onOpenPlans} />}
                {on('after') && page.after.total > 0 && <After key="after" page={page} onOpenEntry={onOpenEntry} onOpenComingUp={() => onOpenLogbook('next')} />}
                {on('phrases') && <PhrasesWidget key="phrases" onPractise={onPractise} />}
                {theirs.map((w) => (
                  <Block key={w.id} label={w.name} glyph={w.icon} order={4}>
                    <div className="home-feature">
                      <Kit node={w.tree} onEvent={(event, value) => void window.otty.featureEvent(w.id, null, event, value)} />
                    </div>
                  </Block>
                ))}
                {on('tiles') && <TilesWidget key="tiles" tiles={tiles} needsModel={needsModel} onAsk={onAsk} onMake={onMakeTile} />}
              </AnimatePresence>
              <m.section layout="position" {...arrive(4, calm)} className="home-left" aria-label={t('What left your Mac')}>
                <Icon name="arrow-up-right-from-square" />
                <span>
                  <Said words={page.left} />{' '}
                  <button className="home-left__link" onClick={() => onOpenLogbook('sent')}>
                    {t('Logbook')}
                  </button>
                </span>
              </m.section>
            </div>
          </div>
          <AnimatePresence initial={!calm}>
            {page.firstRun && suggestions.length > 0 && (
              <Block key="try" label={t('Try asking')} glyph="comment" order={5} shared="try">
                <ul className="home-try" data-fresh>
                  {suggestions.slice(0, 3).map((ask) => (
                    <li key={ask}>
                      <button className="home-try__row" onClick={() => onSuggest(ask)}>
                        <Icon name="arrow-turn-down-right" />
                        {ask}
                      </button>
                    </li>
                  ))}
                </ul>
              </Block>
            )}
          </AnimatePresence>
          <div className="tour-mark--end" data-tour="customise">
          <MenuButton glyph="settings-sliders" label={t('Customise Home')} className="home-custom">
              {() =>
                [
                  ...HOME_WIDGETS.map((w) => ({ w: w as HomeWidget, name: WIDGET_NAMES[w] })),
                  ...mine.map((f) => ({ w: `feature:${f.id}` as const, name: f.name }))
                ].map(({ w, name }) => (
                  <button key={w} className="menu__item home-custom__item" role="menuitemcheckbox" aria-checked={on(w)} onClick={() => onWidgets(flipWidget(widgets, w))}>
                    <Icon name={on(w) ? 'check' : 'minus-small'} />
                    {name}
                  </button>
                ))
              }
            </MenuButton>
          </div>
        </div>
      </div>
    </div>
  )
}
