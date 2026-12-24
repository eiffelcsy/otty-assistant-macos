import { BrowserWindow, Menu, Notification } from 'electron'
import type { ActivityItem, BubbleMood, BubbleState, ChatEvent, PanelOpenPayload, PublicSettings, SayPage } from '../shared/types'
import { onOttyMoodChange, signalOtty } from './mood'
import { getStored } from '../core/settings'
import { getBubble, getPanel, getQuick, openPanel, sayAsk, sayLineNow, showSay, whenPanelShownOrHidden } from './windows'
import { sayKey, sayQueue } from '../core/say'
import { OFF_AT } from '../core/attention'
import { t } from '../shared/i18n'

// D-45: what the user is told, and where: chat events to the windows, the otter's face and badge, the Logbook and
// macOS notifications.

let happyTimer: NodeJS.Timeout | null = null
let turnStartedAt = 0

onOttyMoodChange((snapshot) => {
  const bubble = getBubble()
  if (bubble && !bubble.isDestroyed()) bubble.webContents.send('otty:mood', snapshot)
  const panel = getPanel()
  if (panel && !panel.isDestroyed() && panel.isVisible()) panel.webContents.send('otty:mood', snapshot)
})

function setBubbleState(state: BubbleState): void {
  getBubble()?.webContents.send('bubble:state', state)
}

export function setBadge(on: boolean): void {
  getBubble()?.webContents.send('bubble:badge', on)
}

/** A short face from the otter, then back to idle: a cheer, or a head tilt when something failed (D-38). */
export function celebrate(face: 'happy' | 'oops' = 'happy'): void {
  if (happyTimer) clearTimeout(happyTimer)
  setBubbleState(face)
  happyTimer = setTimeout(() => setBubbleState('idle'), 2500)
}

/** Only the chat on show gets here, so the otter follows what the user is looking at. */
export function forward(e: ChatEvent): void {
  getPanel()?.webContents.send('chat:event', e)
  getQuick()?.webContents.send('chat:event', e)
  if (happyTimer) clearTimeout(happyTimer)
  if (e.type === 'start') {
    turnStartedAt = Date.now()
    setBubbleState('thinking')
    signalOtty({ kind: 'turn-start' })
  }
  if (e.type === 'reset') {
    setBubbleState('idle')
    signalOtty({ kind: 'turn-reset' })
  }
  if (e.type === 'load') {
    setBubbleState(e.streaming ? 'thinking' : 'idle')
    signalOtty({ kind: 'turn-load', streaming: Boolean(e.streaming) })
  }
  if (e.type === 'tool' && e.status === 'error') signalOtty({ kind: 'tool-failed' })
  // A chat now on show answers its own questions on its card, so the pool's box steps aside (D-87).
  if (e.type === 'load' || e.type === 'reset') refreshSay()
  // The quick view hides when it loses focus, so an answer can finish with nobody looking.
  const seen = getPanel()?.isVisible() || getQuick()?.isVisible()
  if ((e.type === 'done' || e.type === 'error') && !seen) setBadge(true)
  if (e.type === 'done') {
    if (happyTimer) clearTimeout(happyTimer)
    setBubbleState('happy')
    happyTimer = setTimeout(() => setBubbleState('idle'), 2500)
    signalOtty({ kind: 'turn-done', slow: turnStartedAt > 0 && Date.now() - turnStartedAt > 6_000 })
  }
  if (e.type === 'error') {
    if (happyTimer) clearTimeout(happyTimer)
    setBubbleState('oops')
    happyTimer = setTimeout(() => setBubbleState('idle'), 2500)
    signalOtty({ kind: 'turn-error' })
  }
}

/** D-55: a feature's own words, under its name, so they can't pass for Otty's. Paused, it says nothing. */
export function featureNotify(id: string, name: string, text: string): void {
  if (getStored().workPaused) return
  if (!Notification.isSupported()) return sayLineNow(`${name}: ${text}`)
  const note = new Notification({ title: name, body: text })
  note.on('click', () => openPanel({ context: null, notice: `open-feature:${id}` }, 'bubble'))
  note.show()
}

/** What each job was last time, so a notification fires once, on the change. Null until the first look. */
let lastStates: Map<string, ActivityItem['state']> | null = null

/** A finished, failed or waiting job the user asked for, told through macOS when they've opted in. */
function notifyChanges(items: ActivityItem[]): void {
  const before = lastStates
  lastStates = new Map(items.filter((i) => i.kind === 'job').map((i) => [i.id, i.state]))
  if (!before || !getStored().notifyDone || getPanel()?.isVisible() || !Notification.isSupported()) return
  for (const item of items) {
    if (item.kind !== 'job' || before.get(item.id) === item.state) continue
    const body =
      item.state === 'done' ? t('Ready: {title}', { title: item.title }) : item.state === 'waiting' ? t('{title} needs your OK to read a page.', { title: item.title }) : item.state === 'failed' ? t('{title} couldn’t finish.', { title: item.title }) : null
    if (!body) continue
    const note = new Notification({ title: 'Otty', body, silent: false })
    // D-87: a question from a look-up started in a chat opens that chat at its card; anything else, the Logbook.
    const notice = item.state === 'waiting' && item.work ? `open-work:${item.id}` : 'open-activity'
    note.on('click', () => openPanel({ context: null, notice }, 'bubble'))
    note.show()
  }
}

// D-87, Spec 14 Part 4: the pool's speech box. `sayQueue` chooses; this keeps what it needs to: the latest activity,
// the questions the user said Not now to (memory only: after a restart a question may be asked once more), and which
// chat the panel shows, which core tells it.
let lastItems: ActivityItem[] = []
const notNow = new Set<string>()
let shownChat: () => string | null = () => null

export function setShownChat(fn: () => string | null): void {
  shownChat = fn
}

export function refreshSay(): void {
  const panel = getPanel()
  const showing = panel?.isVisible() ? shownChat() : null
  const items = sayQueue(lastItems, showing, notNow, Boolean(getStored().workPaused))
  asked = new Map(items.map((i) => [i.id, lastItems.find((l) => l.id === i.id)?.waitUrl]))
  showSay(items)
}
whenPanelShownOrHidden(refreshSay)

/**
 * Otty speaks (D-91): a short line from the pool about something that happened in a chat, but only when no window
 * shows that chat, which says it already, and only if the user hasn't turned it off.
 */
export function speak(chatId: string, line: string): void {
  const s = getStored()
  if (quiet || !s.speaks || !s.showBubble) return
  const shown = shownChat() === chatId && (getPanel()?.isVisible() || getQuick()?.isVisible())
  if (!shown) sayLineNow(line)
}

/** While Otty works beside the user (D-96), it says nothing by itself. A question it needs answered still shows. */
let quiet = false
export function setQuiet(on: boolean): void {
  quiet = on
  tellBusy(busyAsking())
}

/** The brain mirrors this: it decides what to bring up. */
let tellBusy: (busy: boolean) => void = () => {}
export function onBusy(fn: (busy: boolean) => void): void {
  tellBusy = fn
}

type Question = NonNullable<SayPage['ask']>
/** The question the pool is asking, and whoever waits on it. */
type Offered = { why: string[]; less: () => number | Promise<number> }
let pick: { question: Question; answer: (index: number | null) => void; offered?: Offered } | null = null
export const askedNow = (): Question | null => pick?.question ?? null
/** The menu bar shows the question too. */
let tellAsking = (): void => {}
export function onAsking(fn: () => void): void {
  tellAsking = fn
}

/** Working beside the user, or already asking: nothing unprompted now (D-97). */
export const busyAsking = (): boolean => quiet || pick !== null

/**
 * The pool asks something with a few answers to pick from (D-96, D-97). `answer` hears the pick's place, or null for
 * Not now. With the pool hidden, macOS says `otherwise` instead, and there's nothing to answer.
 */
export function askFromPool(question: Question, otherwise: string, answer: (index: number | null) => void, offered?: Offered): void {
  if (getBubble()?.isVisible()) {
    pick = { question, answer, offered }
    tellBusy(true)
    sayAsk(offered ? { ...question, offered: true } : question)
    tellAsking()
  } else if (Notification.isSupported()) new Notification({ title: 'Otty', body: otherwise }).show()
}

/** Pause everything takes an open question back, and nobody hears an answer. */
export function dropQuestion(): void {
  pick = null
  tellBusy(busyAsking())
  sayAsk(null)
  tellAsking()
}

/** The user picked an answer, or Not now (null). */
export function answerPool(index: number | null): void {
  const asked = pick
  dropQuestion()
  asked?.answer(index)
}

/** D-105: the menu on something Otty brought up by itself. */
export function sayMenu(): void {
  const asked = pick
  const offered = asked?.offered
  if (!offered) return
  const still = () => pick === asked
  Menu.buildFromTemplate([
    { label: t('Why this?'), click: () => still() && sayAsk({ ...asked.question, offered: true, why: offered.why }) },
    {
      label: t('Less of this'),
      click: () => void (async () => {
        if (!still()) return
        // Asked for first: dropping the question forgets what "less" means.
        const counted = offered.less()
        dropQuestion()
        if ((await counted) >= OFF_AT) sayLineNow(t('Otty won’t bring these up. You can turn them back on in Settings.'))
      })()
    },
    { label: t('Not now'), click: () => still() && answerPool(null) }
  ]).popup()
}

/** What the box was last shown, by look-up: an answer counts only for the question the user saw. */
let asked = new Map<string, string | undefined>()

/** Read it or Skip from the box. True when the look-up is still waiting on the question the box showed. */
export function sayFits(id: string): boolean {
  const item = lastItems.find((i) => i.id === id)
  return Boolean(item && item.state === 'waiting' && asked.has(id) && asked.get(id) === item.waitUrl)
}

/** Not now: this question isn't asked from the pool again. It stays on its card, the Logbook and Home. */
export function dismissSay(id: string): void {
  const item = lastItems.find((i) => i.id === id)
  if (item) notNow.add(sayKey(item))
  refreshSay()
}

/** The look-up the pool's needs-you click opens (D-87): the oldest waiting on the user with a card in a chat. */
let waitingWork: string | null = null

/** What a click on the pool opens instead of asking about the selection, while a look-up waits in a chat. */
export const poolOpens = (): PanelOpenPayload | null => (waitingWork && !getStored().workPaused ? { context: null, notice: `open-work:${waitingWork}` } : null)

/** The otter's mood about its own work: paused by the user first, then waiting for an OK, then busy. */
function bubbleMood(items: ActivityItem[]): BubbleMood {
  if (getStored().workPaused) return 'paused'
  if (items.some((i) => i.state === 'waiting')) return 'waiting'
  return items.some((i) => i.state === 'working') ? 'working' : null
}

/** Every window shows the same settings, whichever one (or the menu bar, or main) changed them. */
export function tellSettings(now: PublicSettings): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('settings:changed', now)
  signalOtty({ kind: 'paused', on: Boolean(now.workPaused) })
}

/** Something was written to what left the Mac or what Otty changed: an open Logbook asks again. */
export function tellLogbook(): void {
  getPanel()?.webContents.send('logbook:changed')
}

export function tellActivity(items: ActivityItem[], news: boolean): void {
  lastItems = items
  refreshSay()
  waitingWork = items.find((i) => i.state === 'waiting' && i.work)?.id ?? null
  getPanel()?.webContents.send('activity:changed', items)
  getPanel()?.webContents.send('logbook:changed')
  getBubble()?.webContents.send('bubble:mood', bubbleMood(items))
  const before = lastStates
  const completed = Boolean(before && items.some((i) => i.kind === 'job' && i.state === 'done' && before.get(i.id) && before.get(i.id) !== 'done'))
  const failed = Boolean(before && items.some((i) => i.kind === 'job' && i.state === 'failed' && before.get(i.id) && before.get(i.id) !== 'failed'))
  notifyChanges(items)
  signalOtty({ kind: 'paused', on: Boolean(getStored().workPaused) })
  signalOtty({
    kind: 'activity',
    waiting: items.some((i) => i.state === 'waiting'),
    working: items.some((i) => i.state === 'working'),
    completed,
    failed
  })
  if (news && !getPanel()?.isVisible()) setBadge(true)
}
