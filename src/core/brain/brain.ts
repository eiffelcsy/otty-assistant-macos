import type { Click } from '../routines/steps'
import { setExec } from '../exec'
import { PRIVATE_APPS } from '../act/risk'
import { createTeach, namePrompt, readNames, type Redo } from '../routines/teach'
import { routineStore } from '../routines/store'
import { againBrief, canRefresh, searchPouch, settleFresh } from '../pouch'
import { resolveLanguage } from '../language'
import type { PouchItem } from '../../shared/types'
import { randomUUID } from 'crypto'
import type { ActivityItem, AnswerLanguage, Capture, Grant } from '../../shared/types'
import * as settings from '../settings'
import { setDataFolder, chatStore, database, forgetReplaced, pruneOldChats } from '../store'
import { ChatSession } from '../llm'
import { liveDeps } from './sessionDeps'
import { fileChanges } from './fileChanges'
import { disk, recoverFiles } from '../chat/folders'
import { prune as pruneFiles } from '../folders/changes'
import { loadMath } from '../math'
import { memoryStore } from '../memory'
import { createRunner, jobCost } from '../jobs'
import { recallSoon, startIndexing } from '../recall'
import { setMeaning } from '../recall/meaning'
import { setUsageSink, UsageMeter } from '../usage'
import { MemorySentLog, record, setSentLog, SqliteSentLog } from '../sent'
import { setLocalOnly } from '../net'
import { activeProfile, activeProvider } from '../providers'
import { MemoryLedger, setLedger, SqliteLedger } from '../ledger'
import { MemoryRunCosts, MemoryRunLog, setRunLog, SqliteRunCosts, SqliteRunLog } from '../runs/log'
import { createScheduler } from '../runs/scheduler'
import { forgetHidden } from '../hiddenLines'
import { forgetFiles } from '../files/library'
import { parseChecklist } from '../../shared/checklist'
import { stepCard } from '../act/card'
import { riskyLabel } from '../act/risk'
import type { Pebble } from '../../shared/pebbles'
import { PEBBLE_REF } from '../../shared/page'
import { pictureShelf } from './pictures'
import { MemoryPebbles, SqlitePebbles, putBack as putBackPebble, undoPutBack as undoPutBackPebble, pouchItems } from '../pebbles'
import { createDen, MemoryDen, setDen, SqliteDen } from '../den'
import { eventStore } from '../calendar/hub'
import { docStore, setDocsListener } from '../docs/hub'
import { calendarRange } from '../calendar/range'
import { canvasDeadlines, connected, readCalendars, setOttyCalendar } from '../connections/tools'
import { capStatus } from '../../shared/cap'
import { retentionCutoff } from '../store/retention'
import { createGoals } from '../goals/review'
import { SqliteGoals, MemoryGoals } from '../goals/store'
import { createRecipes, type BriefLine } from '../recipes/run'
import { nameOf } from '../care/replies'
import { clock } from '../logbook/words'
import { MemoryRecipes, SqliteRecipes, type RecipeStore } from '../recipes/store'
import { askKey, countAsk, suggestion } from '../recipes/suggest'
import { plansPage } from '../plans/page'
import { readPageFromMac } from '../pageReader'
import { onSites } from '../runs/scope'
import { maskSecrets } from '../../shared/secrets'
import { LOOKUP_PLACES } from '../../shared/services'
import { t, uiLanguage } from '../../shared/i18n'
import type { Thread } from '../store'
import { morningLine, reportLine } from '../say'
import { createDoor } from '../attention'
import { MemoryOffers, SqliteOffers } from '../attention/offers'
import { createDay } from '../day'
import { appleReminders } from '../connections/apple'
import { createMorning } from '../morning'
import { createNudge } from '../nudge'
import { createCare } from '../care'
import { createPrepared } from '../care/prepared'
import { draftReplies } from '../care/replies'
import { mailDigest, mailFrom, writtenTo } from '../connections/digests'
import { preparedDraft } from '../connections/mailTools'
import { eventOf, moveEvent } from '../connections/writes'
import { savedConnection } from '../connections/store'
import { begin } from '../ledger'
import type { CalendarEvent } from '../connections/types'
import { careOn, type Lately } from '../../shared/care'
import { needsYouEntries } from '../logbook'
import { localDay } from '../../shared/morning'
import type { LogSources } from '../logbook'
import type { HomeSources } from '../home'
import type { HomeWidget } from '../../shared/homeWidgets'
import type { CalendarItem, FeatureWidget } from '../../shared/types'
import { serviceAt, serviceById } from '../../shared/services'
import { refreshAll } from '../connections'
import { setCalendarHelper } from '../connections/apple'
import { setOpener } from '../connections/oauth'
import { setHandsHelper } from '../hands'
import { setVoiceHelper } from '../talk'
import type { FromWorker } from '../sandbox/protocol'
import { createFeatureHost } from '../features/host'
import { processHost, setSandboxHost } from '../sandbox/host'
import { plugFolders } from '../folders'
import { shell } from './shell'
import { askFromPool, dropAsk, state } from './asks'
import { featureStore } from '../features/hub'

// D-45: the chat, the jobs and the stores around them, made once. Windows, menus and IPC reach them from here.

/** Opened at launch, once the database is. Null until then, so nothing waits on it. */
let meter: UsageMeter | null = null

export const usageMeter = (): UsageMeter | null => meter

/** This month against the limit, or null with no limit (or no meter yet). */
export function cap() {
  const month = meter?.month()
  return month ? capStatus(settings.getStored().monthlyCap, month) : null
}

/** The limit, when this month has reached it: then Otty asks before starting anything by itself (D-33). */
function overCap() {
  const c = cap()
  return c?.over ? { unit: c.unit, limit: c.limit } : null
}

/** What left the Mac (D-31). With "Remember my chats" off, kept only while Otty runs, like the chats themselves. */
let savedSent: SqliteSentLog | null = null
const unsavedSent = new MemorySentLog()
export function sentLog() {
  if (!settings.getStored().rememberChats) return unsavedSent
  try {
    return (savedSent ??= new SqliteSentLog(database()))
  } catch (err) {
    console.error('Could not open what left the Mac', err)
    return unsavedSent
  }
}
setSentLog(sentLog, () => logged())

/** D-52: with a model on this Mac, the one door out refuses everything else. */
setLocalOnly(() => activeProfile().web === 'off')

/** What Otty changed (D-46), kept like what left the Mac. */
let savedLedger: SqliteLedger | null = null
const unsavedLedger = new MemoryLedger()
export function ledger() {
  if (!settings.getStored().rememberChats) return unsavedLedger
  try {
    return (savedLedger ??= new SqliteLedger(database()))
  } catch (err) {
    console.error('Could not open what Otty changed', err)
    return unsavedLedger
  }
}
setLedger(ledger, () => logged())

/** What happened and what each request used (D-100), kept like the ledger. */
let savedRuns: { log: SqliteRunLog; costs: SqliteRunCosts } | null = null
const unsavedRuns = { log: new MemoryRunLog(), costs: new MemoryRunCosts() }
export function runs() {
  if (!settings.getStored().rememberChats) return unsavedRuns
  try {
    return (savedRuns ??= { log: new SqliteRunLog(database()), costs: new SqliteRunCosts(database()) })
  } catch (err) {
    console.error('Could not open the event log', err)
    return unsavedRuns
  }
}
setRunLog(() => runs().log, () => runs().costs)

/** D-100: the one timer for everything that happens by the clock. */
export const scheduler = createScheduler({ now: () => Date.now() })

/** Kept Pebbles (D-77): always in `otty.db` once it opens, whatever "Remember my chats" says; memory only if it fails. */
let savedPebbles: SqlitePebbles | null = null
const unsavedPebbles = new MemoryPebbles()
export function pebbles() {
  try {
    return (savedPebbles ??= new SqlitePebbles(database()))
  } catch (err) {
    console.error('Could not open kept Pebbles', err)
    return unsavedPebbles
  }
}

/** Otty's den (D-124): in `otty.db`, or in memory if it won't open. */
let savedDen: SqliteDen | null = null
const unsavedDen = new MemoryDen()
export const den = createDen(
  () => {
    try {
      return (savedDen ??= new SqliteDen(database()))
    } catch (err) {
      console.error('Could not open the den', err)
      return unsavedDen
    }
  },
  () => settings.getStored().den
)
setDen(den)

/** Keep or put back a Pebble from an answer in the chat on show. Main looks it up, so a window keeps only what's there. */
export function keepPebble(answerId: string, index: number, keep: boolean): boolean {
  const found = chat.pebbleAt(answerId, index)
  if (!found) return false
  if (keep) {
    // What's kept must stand on its own: a picture, and any a page names, go in with it.
    const pebble = selfContained(found.pebble, answerId)
    if (!pebble) return false
    const look = found.ask && canRefresh(pebble.kind) ? { look: { ask: found.ask } } : {}
    pebbles().keep({ ...pebble, ...look, chatId: found.chatId, answerId, index, kept: Date.now(), chatTitle: found.title, chatAt: found.updatedAt })
    shell().signal({ kind: 'pebble-kept' })
  } else pebbles().drop(answerId, index)
  return true
}

function selfContained(pebble: Pebble, answerId: string): Pebble | null {
  if (pebble.drawing === 'image') {
    const data = chat.pictureAt(answerId, pebble.code)
    return data && { ...pebble, code: JSON.stringify(data) }
  }
  if (pebble.drawing !== 'page') return pebble
  return { ...pebble, code: pebble.code.replace(PEBBLE_REF, (all, id: string) => chat.pictureAnywhere(id)?.src ?? all) }
}

/** D-77: the Pouch screen's reads and changes. Main looks every item up by its answer and place. */
/** D-113: "Do it with me". The kept steps are read again as a fresh card, so only what a card may hold gets in. */
export function doKept(answerId: string, index: number): { chatId: string; answerId: string } | null {
  const row = pebbles().get(answerId, index)
  const list = row?.kind === 'checklist' ? parseChecklist(row.code) : null
  const card = list && stepCard({ title: list.title, steps: list.steps }, null)
  if (!card) return null
  for (const step of card.steps) if (step.target && riskyLabel(step.target.label)) step.risky = true
  resetChat()
  return chat.startChecklist(card)
}

export function pouch() {
  return pouchItems(pebbles())
}

/** D-121: the Pouch as it opens, with any finished look-up's new version on its stone. */
export async function pouchNow() {
  try {
    await settleFresh(pebbles(), () => jobs.all(), async (threadId) => {
      const thread = jobs.report(threadId) ?? (await chatStore().get(threadId))
      const answer = thread?.messages.filter((m) => m.role === 'assistant').at(-1)
      return answer?.role === 'assistant' ? answer.text : ''
    })
  } catch (err) {
    console.error('Could not check a new version', err)
  }
  return pouch()
}

export async function refreshKept(answerId: string, index: number): Promise<{ items: PouchItem[]; problem?: string }> {
  const row = pebbles().get(answerId, index)
  if (!row?.look || row.look.job) return { items: pouch() }
  if (activeProfile().web === 'off') return { items: pouch(), problem: t('Otty can’t look things up while it stays on this Mac.') }
  const id = randomUUID()
  const refused = await jobs.start({ id, title: row.title, brief: againBrief(row, row.look.ask), seedUrls: [], language: resolveLanguage({ typed: row.look.ask, home: settings.getStored().homeLanguage }) })
  if (refused) return { items: pouch(), problem: t('Otty has plenty to look up already. Try again in a while.') }
  pebbles().setLook(answerId, index, { ask: row.look.ask, job: id })
  return { items: pouch() }
}

export function searchKept(query: string): string[] {
  return searchPouch(pebbles(), docStore(), query)
}
export function putBack(answerId: string, index: number): boolean {
  return putBackPebble(pebbles(), answerId, index)
}
export function undoPutBack(answerId: string, index: number): boolean {
  return undoPutBackPebble(pebbles(), answerId, index)
}
/** "Forget my Pouch": the only thing that empties it. */
export function forgetPouch(): void {
  pebbles().clear()
  unsavedPebbles.clear()
  docStore().clear()
}

// D-118: the panel hears when a document changes.
setDocsListener((id) => shell().send('panel', 'docs:changed', { id }))

// D-73: Otty's own calendar, kept whatever "Remember my chats" says. Plugged in for the connections' reads and the chat.
export { eventStore }
setOttyCalendar(eventStore)

/** Today's events from every calendar, for Home's Today. A failed read gives none, and the rest of Home still shows. */
async function todaysEvents(now: number): Promise<CalendarItem[]> {
  const d = new Date(now)
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
  try {
    return (await calendarRange(eventStore(), from, to)).items
  } catch {
    return []
  }
}

/** What Home reads (D-66): the Logbook's sources, and what Home's sentences need besides. */
export async function homeSources(): Promise<HomeSources> {
  const base = await logbookSources()
  const s = settings.getStored()
  return {
    ...base,
    events: await todaysEvents(base.now),
    goals: goals.list(),
    remembered: s.rememberChats,
    webOff: activeProfile().web === 'off',
    service: serviceById(serviceAt(s.baseUrl)).label,
    asked: base.chats.size > 0 || base.sent.some((i) => i.kind === 'question'),
    morning: todaysMorning(base.chats, base.now)
  }
}

/** Today's morning note, while its chat is still there. */
function todaysMorning(chats: ReadonlyMap<string, string>, now: number) {
  const m = settings.getStored().morningMade
  const title = m?.chatId && m.day === localDay(now) ? chats.get(m.chatId) : undefined
  return title ? { chatId: m!.chatId!, title } : undefined
}

/** A sent-log or ledger row was written: the Logbook hears once a second at most, never by polling (D-63). */
let loggedTimer: ReturnType<typeof setTimeout> | null = null
function logged(): void {
  loggedTimer ??= setTimeout(() => {
    loggedTimer = null
    shell().tellLogbook()
  }, 1_000)
}

/** Background work and answers in other chats. */
export async function activity(): Promise<ActivityItem[]> {
  const answers = chat
    .running()
    .filter((t) => !t.shown)
    .map((t): ActivityItem => ({ id: t.threadId, kind: 'answer', title: t.title, state: 'working', pages: 0, chatId: t.threadId, unseen: false }))
  return [...answers, ...(await jobs.list())]
}

/** What the Logbook reads (D-63): everything worded in main, nothing sent to a window but the words. */
export async function logbookSources(): Promise<LogSources> {
  const { workPaused, workPausedUntil } = settings.getStored()
  const chats = new Map((await chatStore().list({ limit: 500 }).catch(() => [])).map((c) => [c.id, c.title]))
  for (const t of chat.running()) chats.set(t.threadId, t.title)
  const all = await jobs.all()
  return {
    now: Date.now(),
    jobs: all.filter((j) => !j.parentId),
    parts: all.filter((j) => j.parentId),
    held: workPaused,
    pausedUntil: workPausedUntil ?? null,
    overCap: overCap() !== null,
    sent: sentLog().list(),
    changes: ledger().list(),
    tooOld: (batch) => !fileChanges().list(batch).length,
    chats,
    cards: chat.asking(),
    stopped: recipeStore()
      .list()
      .flatMap((r) => (r.state === 'paused' && r.pausedWhy ? [{ id: r.id, title: r.title, why: t('It didn’t work three times, so Otty stopped it.'), at: r.updatedAt }] : []))
  }
}

/** Home's widgets changed by Otty itself (the first saved word turns the phrasebook's on). */
export function setHomeWidgets(homeWidgets: HomeWidget[]): void {
  settings.update({ homeWidgets })
  shell().tellSettings()
}

/** Something Otty is doing changed. `news` means there's something for the user to see. */
export async function activityChanged(news: boolean): Promise<void> {
  const items = await activity()
  shell().awake(items.some((i) => i.kind === 'job' && i.state === 'working'))
  shell().tellActivity(items, news)
}

/** D-105: what was offered, kept in `otty.db`; memory only if it fails. */
let savedOffers: SqliteOffers | null = null
const unsavedOffers = new MemoryOffers()
export function offers() {
  try {
    return (savedOffers ??= new SqliteOffers(database()))
  } catch (err) {
    console.error('Could not open what Otty offered', err)
    return unsavedOffers
  }
}

/** D-105: everything Otty brings up by itself goes through here. */
export const door = createDoor({
  signals: () => shell().signals(),
  busy: () => state.busy,
  offers,
  scheduler,
  attention: () => settings.getStored().nudge?.attention,
  saveAttention: (attention) => settings.saveNudge({ told: settings.getStored().nudge?.told ?? [], attention }),
  quieted: () => settings.getStored().quieted,
  setQuieted: (quieted) => {
    settings.update({ quieted })
    shell().tellSettings()
  }
})

/** A line that answers something the user asked for waits for a good moment, half an hour at most. */
function speakWhenGood(chatId: string, line: string): void {
  void door.whenGood(`line ${chatId}`, () => shell().speak(chatId, line), 30 * 60_000)
}

/** "Always for this site", said on a card or taken back in Settings. */
export function setGrant(tool: Grant['tool'], host: string, on: boolean): void {
  settings.saveGrant(tool, host, on)
  shell().tellSettings()
}

export const chat = new ChatSession((e) => shell().chatEvent(e, chat.threadId), {
  // Read on use: both are made just below.
  get plans() {
    return { recipes, goals }
  },
  onAsked: (typed, action) => offerRecipe(typed, action),
  onTurn: (unseen) => {
    recallSoon()
    void activityChanged(unseen)
  },
  startJob: (job) => (job.dueAt ? jobs.schedule({ ...job, dueAt: job.dueAt }) : jobs.start(job)),
  jobCost: (deep) => jobCost(jobs, () => meter?.summary() ?? null, deep),
  overCap: () => overCap() !== null,
  jobLive: (id) => jobs.isLive(id),
  withdrawJob: (id) => jobs.withdraw(id),
  onHomeUsed: () => {
    settings.update({ homeUsed: true })
    shell().tellSettings()
  },
  onSpoken: (chatId, line) => shell().speak(chatId, line),
  onTeach: () => beginTeaching(),
  onUndone: (ref) => door.undone(ref)
}, { ...liveDeps, grants: { has: settings.hasGrant, since: (tool, host) => settings.getStored().grants.find((g) => g.tool === tool && g.host === host)?.at, add: (tool, host) => setGrant(tool, host, true) } })
export const jobs = createRunner((news) => void activityChanged(news), overCap, async (job, report) => {
  const delivered = await chat.deliverReport(job.sourceThread!, job.id, job.title, report, job.language)
  if (delivered) speakWhenGood(job.sourceThread!, reportLine(job.title))
  return delivered
}, scheduler, {
  finished: async (job, report) => (await recipes.finished(job, report)) ?? goals.finished(job, report),
  failed: (job) => recipes.failed(job)
})

// D-110: recipes and goals. In `otty.db` whatever "Remember my chats" says; memory only if it fails.
let savedPlans: { recipes: SqliteRecipes; goals: SqliteGoals } | null = null
const unsavedPlans = { recipes: new MemoryRecipes(), goals: new MemoryGoals() }
function planStores() {
  try {
    return (savedPlans ??= { recipes: new SqliteRecipes(database()), goals: new SqliteGoals(database()) })
  } catch (err) {
    console.error('Could not open plans', err)
    return unsavedPlans
  }
}
const recipeStore = (): RecipeStore => planStores().recipes

function plansChanged(): void {
  shell().send('panel', 'plans:changed')
  logged()
}

/** Adds to a chat, or makes one. What it holds came from elsewhere, so the chat is marked for both. */
async function deliverTo(chatId: string | undefined, title: string, text: string): Promise<string | undefined> {
  if (chatId && (await chat.deliverReport(chatId, randomUUID(), title, text, inLanguage()))) return chatId
  if (!settings.getStored().rememberChats) return undefined
  const at = Date.now()
  const thread: Thread = {
    id: randomUUID(),
    title,
    createdAt: at,
    updatedAt: at,
    messages: [
      { id: randomUUID(), role: 'user', text: title, captures: [], app: null, language: inLanguage(), at },
      { id: randomUUID(), role: 'assistant', text, tools: [], language: inLanguage(), at }
    ],
    history: [
      { role: 'user', content: title },
      { role: 'assistant', content: text }
    ],
    taint: { private: true, outside: true }
  }
  await chatStore().write(thread)
  return thread.id
}

const paused = () => settings.getStored().workPaused
const inLanguage = (): AnswerLanguage => (uiLanguage() === 'zh-Hant' ? 'zh-HK' : 'en')
const webOff = () => activeProfile().web === 'off'

export const recipes = createRecipes({
  store: recipeStore,
  jobs,
  scheduler,
  paused,
  webOff,
  overCap: () => overCap() !== null,
  language: inLanguage,
  readPage: async (url) => {
    const { hostname, host } = new URL(url)
    record({ kind: 'page', service: LOOKUP_PLACES.page, host, local: false, what: url })
    const site = hostname.replace(/^www\./, '')
    return maskSecrets(await readPageFromMac(url, undefined, undefined, (next) => onSites(next, [site]))).text
  },
  ask: async (prompt, title) => (await activeProvider({ kind: 'job', what: title }).complete({ messages: [{ role: 'user', content: prompt }], maxTokens: 700 })).text,
  events: async (from, to) => (await calendarRange(eventStore(), from, to)).items,
  deliver: deliverTo,
  propose: (docId, title, text) => {
    const doc = docStore().get(docId)
    return Boolean(doc && docStore().propose(docId, `${doc.body}\n\n## ${title}\n\n${text}`, title) !== undefined)
  },
  told: (chatId, title) => {
    if (chatId) speakWhenGood(chatId, reportLine(title))
  },
  briefFacts: meetingFacts,
  replies: (already) =>
    draftReplies(already, {
      unread: () => mailDigest(2),
      writtenTo,
      ask: async (prompt) => (await activeProvider({ kind: 'job', what: t('Draft replies for me') }).complete({ messages: [{ role: 'user', content: prompt }], maxTokens: 700 })).text
    }),
  onChange: plansChanged
})

/** D-105b: what code knows about a meeting: when and where, what's due that day, and the last mail that names it. */
async function meetingFacts(event: { title: string; start: number }): Promise<BriefLine[]> {
  const day0 = new Date(event.start).setHours(0, 0, 0, 0)
  const lines: BriefLine[] = []
  const found = (await readEvents(day0, day0 + 86_400_000, 'a meeting brief')).events.find((e) => e.title === event.title && e.start === event.start)
  if (found)
    lines.push({ source: 'calendar', text: [clock(found.start), found.location, found.others ? t('{n} other people', { n: found.others }) : ''].filter(Boolean).join(' · ') })
  const due = (await day.facts()).due.find((d) => d.source === 'reminders')
  if (due) lines.push({ source: 'reminders', text: t('Due: “{title}”', { title: due.title }) })
  const words = event.title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3)
  const mail = (await mailDigest(14)).find((m) => words.some((w) => `${m.subject} ${m.from}`.toLowerCase().includes(w)))
  if (mail) lines.push({ source: 'mail', text: t('Unread from {name}: “{subject}”', { name: nameOf(mail.from), subject: mail.subject }) })
  return lines
}

export const goals = createGoals({
  store: () => planStores().goals,
  jobs,
  scheduler,
  morning: () => settings.getStored().morningNote ?? '09:00',
  paused,
  language: inLanguage,
  offer: (offering) => door.offer(offering),
  ask: (question, answer, offered) => askFromPool(question, `${question.title}: ${question.detail}`, answer, offered),
  open: (id) => shell().open({ context: null, notice: `open-plans:${id}` }, 'bubble'),
  deliver: deliverTo,
  onGoalDone: (goal) => shell().sayLine(t('“{title}” is done. Nice one!', { title: goal.title })),
  moved: (stepId) => care.moved(stepId),
  spokenFor: (stepId) => care.speaksFor(stepId),
  onChange: plansChanged
})

/** "Otty could do this for you", after the third time in a month. The words go in the message box, never sent. */
function offerRecipe(typed: string, action?: string): void {
  const key = askKey(typed, action)
  if (!key || !typed) return
  try {
    if (countAsk(database(), key) < 3) return
    const offering = suggestion(key, offers().ofKind('recipe'), Date.now(), (react) => {
      askFromPool(
        { title: t('Do this for you regularly?'), detail: t('You’ve asked this a few times lately'), answers: [t('Set it up')] },
        t('Do this for you regularly?'),
        (index) => {
          if (index === null) return void react('later')
          react('taken')
          resetChat()
          chat.setDraft(t('Do this for me regularly: {words}', { words: typed.slice(0, 300) }))
          shell().open({ context: null }, 'bubble')
        },
        { why: [t('You’ve asked this a few times lately')], less: () => react('less') }
      )
      return true
    })
    if (offering) void door.offer(offering)
  } catch (err) {
    console.error('Could not count a question', err)
  }
}

/** The clicks the shell is hearing for Teach, by id. */
const recording = new Map<number, { click: (click: Click) => void; end: (why: string) => void }>()
let lastRecording = 0
export const clicked = (id: number, click: Click): void => recording.get(id)?.click(click)
export function clicksEnded(id: number, why: string): void {
  recording.get(id)?.end(why)
  recording.delete(id)
}

function recordClicks(onClick: (click: Click) => void, onEnd: (why: string) => void): () => void {
  const id = ++lastRecording
  recording.set(id, { click: onClick, end: onEnd })
  shell().clicks.start(id, PRIVATE_APPS.source)
  return () => {
    recording.delete(id)
    shell().clicks.stop(id)
  }
}

// D-123: teaching Otty a routine. What the user sees while it watches is here; the menu bar's part is in `controls.ts`.
function showWatching(count: number | null): void {
  shell().watching(count)
  const title = t('Watching')
  if (count === null) dropAsk('watching')
  else {
    // The bar with Done and Cancel. Closing it counts as Done: the steps are checked before anything is saved.
    askFromPool({ title, detail: t('{n} steps', { n: count }), answers: [t('Done'), t('Cancel')] }, title, (index) => (index === 1 ? teach.cancel() : void teach.done()), undefined, 'watching', count > 0)
  }
}

export const teach = createTeach({
  store: routineStore,
  record: recordClicks,
  name: async (app, list) => {
    if (webOff()) return null
    const provider = activeProvider({ kind: 'question', what: t('Naming a routine you showed Otty') })
    return readNames((await provider.complete({ messages: [{ role: 'user', content: namePrompt(app, list) }], maxTokens: 700, reasoning: 'least' })).text)
  },
  watching: showWatching,
  review: () => shell().open({ context: null, notice: 'open-plans:' }, 'bubble'),
  failed: (words) => shell().sayLine(words),
  changed: plansChanged
})

/** Only ever from the user's press. Otty gets out of the way so they can work. */
export function beginTeaching(redo?: Redo): boolean {
  if (paused()) return false
  chat.stopShowing()
  shell().hideWindows()
  teach.start(redo)
  return true
}

export async function plans() {
  return plansPage({ routines: teach.list(), draft: teach.draft(), now: Date.now(), goals: goals.list(), recipes: recipeStore().list(), jobs: await jobs.all(), runs: (id) => runs().log.forRun(id) })
}

/** D-105: the day from the connections, for Home and the morning note. */
export const day = createDay({
  events: async (from, to) => {
    const r = await calendarRange(eventStore(), from, to)
    if (r.note && !r.items.length) throw new Error('calendar unreadable')
    return r.items
  },
  reminders: () => {
    if (!connected('apple')) return null
    return appleReminders().then((list) => {
      record({ kind: 'connection', service: 'Apple Reminders', host: 'this Mac', local: true, what: `Read ${list.length} reminders for your day` })
      return list
    })
  },
  canvas: (from, to) =>
    connected('canvas')
      ? canvasDeadlines(from, to, 'your day').then((list) => {
          if (!list) throw new Error('unreadable')
          return list
        })
      : null,
  lookups: async () => (await jobs.all()).flatMap((j) => (j.status === 'scheduled' && j.dueAt ? [{ title: j.title, dueAt: j.dueAt }] : []))
})

/** D-93: the morning note, made from the same sources as Home. */
export const morning = createMorning({
  scheduler,
  time: () => settings.getStored().morningNote,
  made: () => settings.getStored().morningMade?.day ?? null,
  markMade: (day, chatId) => settings.saveMorningMade(day, chatId),
  paused: () => settings.getStored().workPaused,
  overCap: () => overCap() !== null,
  facts: async (now) => {
    const base = await logbookSources()
    const evening = new Date(new Date(now).setHours(0, 0, 0, 0) - 6 * 3_600_000).getTime()
    const today = await day.facts()
    return {
      events: await todaysEvents(now),
      dueToday: today.due.flatMap((d) => (d.source === 'otty' ? [] : [{ title: d.title, source: d.source === 'canvas' ? 'Canvas' : 'Reminders' }])),
      failed: today.failed,
      due: base.jobs.filter((j) => j.status === 'scheduled' && j.dueAt && localDay(j.dueAt) === localDay(now)).map((j) => ({ title: j.title, dueAt: j.dueAt! })),
      finished: base.jobs.filter((j) => j.status === 'done' && j.updatedAt >= evening).map((j) => j.title),
      needs: needsYouEntries(base).length,
      // Told and well-kept memories only (no question to match), and only while Otty may learn.
      about: settings.getStored().learn ? memoryStore().forPrompt('', null, now).note : ''
    }
  },
  ask: async (prompt) => (await activeProvider({ kind: 'morning' }).complete({ messages: [{ role: 'user', content: prompt }], maxTokens: 700 })).text,
  save: async (thread) => {
    if (!settings.getStored().rememberChats) return false
    await chatStore().write(thread)
    return true
  },
  onMade: (chatId) => {
    shell().tellLogbook()
    speakWhenGood(chatId, morningLine())
  }
})

/** D-97: one thing due on Canvas, brought up once from the pool, with free time to put aside for it. */
export const nudge = createNudge({
  scheduler,
  // Looking out for the day covers deadlines too, with two days' notice unless more was chosen: one voice.
  days: () => settings.getStored().deadlineNudge ?? (settings.getStored().lookAfterMe?.day ? 2 : null),
  silent: () => settings.getStored().workPaused || settings.getStored().petMode === 'quiet',
  busy: () => state.busy,
  state: () => settings.getStored().nudge ?? { told: [] },
  save: settings.saveNudge,
  deadlines: canvasDeadlines,
  events: async (from, to) => (await calendarRange(eventStore(), from, to)).items,
  offer: (offering) => door.offer(offering),
  ask: (question, answer, offered) => askFromPool(question, `${question.title}: ${question.detail}`, answer, offered),
  plan: (title, start, end) => {
    const now = Date.now()
    const id = randomUUID()
    eventStore().save({ id, title, start, end, allDay: false, madeBy: 'otty', created: now, updated: now })
    shell().tellLogbook()
    shell().sayLine('It’s on your calendar')
    return id
  }
})

/** D-55: your features, run sealed off. This is all they reach. */
export const features = createFeatureHost({
  store: featureStore,
  scheduler,
  paused: () => Boolean(settings.getStored().workPaused),
  notify: (id, name, text) => shell().featureNotify(id, name, text),
  cheer: () => shell().celebrate(),
  changed: () => shell().send('panel', 'features:changed'),
  calendarToday: async () => (await todaysEvents(Date.now())).map((e) => ({ title: e.title, start: e.start, end: e.end, allDay: e.allDay })),
  ask: async (question, name) => {
    if (overCap() || settings.getStored().workPaused) throw new Error('Otty can’t be asked right now.')
    const out = await activeProvider({ kind: 'feature', what: name }).complete({
      messages: [{ role: 'user', content: `A small tool of mine called “${name}” asks:\n${question}\n\nAnswer briefly, in plain text.` }],
      maxTokens: 600,
      reasoning: 'least'
    })
    return out.text
  }
})

/** Home's widgets from features that have one. */
export async function featureWidgets(): Promise<FeatureWidget[]> {
  const on = settings.getStored().homeWidgets
  const rows = featureStore()
    .list()
    .filter((f) => f.state === 'on' && on.includes(`feature:${f.id}`))
  const drawn = await Promise.all(rows.map(async (f) => ({ id: f.id, name: f.name, icon: f.icon, tree: await features.home(f.id) })))
  return drawn.flatMap((w) => (w.tree ? [{ ...w, tree: w.tree }] : []))
}

/** D-105b: Look after me. Silent until chosen. */
export const care = createCare({
  scheduler,
  setting: () => settings.getStored().lookAfterMe,
  turnOn: (lookAfterMe) => {
    settings.update({ lookAfterMe })
    shell().tellSettings()
    care.check()
    nudge.check()
  },
  state: () => settings.getStored().care ?? {},
  save: settings.saveCare,
  onboarded: () => settings.getStored().onboarded,
  silent: () => settings.getStored().workPaused || settings.getStored().petMode === 'quiet',
  offers,
  attention: () => settings.getStored().nudge?.attention,
  offer: (offering) => door.offer(offering),
  ask: (question, answer, offered) => askFromPool(question, `${question.title}: ${question.detail}`, answer, offered),
  events: async (from, to) => (await readEvents(from, to, 'looking out for you')).events,
  idleMs: () => shell().idleMs(),
  word: () =>
    overCap() !== null
      ? null
      : async (prompt) => (await activeProvider({ kind: 'job', what: t('Look after me') }).complete({ messages: [{ role: 'user', content: prompt }], maxTokens: 200, reasoning: 'least' })).text,
  goals: () => goals.list(),
  dropGoal: (id) => goals.setState(id, 'dropped'),
  open: (where, goalId) => shell().open({ context: null, notice: where === 'goal' ? `open-plans:${goalId}` : 'open-calendar' }, 'bubble')
})

/** An event Otty may move: its own, or a connected one that may be changed and has nobody else in it. */
const movable = (e: CalendarEvent): boolean =>
  e.source === 'Otty' ? true : Boolean(e.ref && !e.others && savedConnection(e.ref.split(':')[0])?.writes)

async function moveForUser(e: CalendarEvent, start: number, end: number): Promise<string | null> {
  const done = begin({ tool: 'calendar_move', chatId: 'home', summary: t('Moved “{title}”', { title: e.title }), undo: 'link' })
  try {
    const link = await moveLinked(e, start, end)
    if (typeof link === 'string') {
      done({ status: 'failed' })
      return link
    }
    done({ status: 'done', ...(link ? { ref: JSON.stringify(link), undoLabel: t('Move “{title}” back', { title: e.title }) } : {}) })
    return null
  } catch (err) {
    console.error('Could not move an event', err)
    done({ status: 'failed' })
    return t('Otty couldn’t move it just now.')
  }
}

async function moveLinked(e: CalendarEvent, start: number, end: number) {
  if (e.source === 'Otty') {
    const own = eventStore().range(e.start, e.end).find((x) => x.title === e.title && x.start === e.start)
    if (!own) return t('It has been changed since, so Otty left it.')
    const updated = Date.now()
    eventStore().save({ ...own, start, end, updated })
    return { k: 'own' as const, id: own.id, updated, start: e.start, end: e.end }
  }
  const [c, ...rest] = e.ref!.split(':')
  const id = c as 'google' | 'apple' | 'microsoft'
  const now = await eventOf(id, rest.join(':'))
  if (now.guests) return t('Other people are in that event, so Otty won’t move it.')
  const moved = await moveEvent(id, rest.join(':'), now.etag, start, end, now.allDay)
  if (!moved) return t('It has been changed since, so Otty left it.')
  record({ kind: 'connection', service: e.source, host: id === 'apple' ? 'this Mac' : e.source, local: id === 'apple', what: 'Moved an event' })
  return { k: 'move' as const, c: id, ...moved, start: e.start, end: e.end, allDay: e.allDay }
}

export const prepared = createPrepared({
  briefs: () => recipes.briefs(),
  refreshBrief: (id) => recipes.runNow(id),
  dropBrief: (id) => recipes.dropBrief(id),
  replies: () => recipes.replies(),
  dropReply: (id) => recipes.dropReply(id),
  events: async (from, to) => (await readEvents(from, to, 'what’s prepared')).events,
  mailFrom,
  draft: preparedDraft,
  movable,
  move: moveForUser,
  noteDraft: (subject, ref) =>
    begin({ tool: 'mail_draft', chatId: 'home', summary: t('Saved a draft “{title}”', { title: subject }), undo: 'link' })({ status: 'done', ref, undoLabel: t('Delete the draft “{title}”', { title: subject }) }),
  done: () => settings.getStored().care?.done ?? [],
  markDone: (key) => settings.saveCare({ ...settings.getStored().care, done: [...(settings.getStored().care?.done ?? []), key].slice(-50) })
})

/** The connected calendars and Otty's own, noted in what left the Mac. */
function readEvents(from: number, to: number, purpose: string) {
  return readCalendars(from, to, (service, host, local, what) => record({ kind: 'connection', service, host, local, what: `${what} for ${purpose}` }))
}

/** "Lately" in Settings: the last five things brought up, and what became of each. */
export function careLately(): Lately[] {
  const words = () => ({ shown: t('No answer'), taken: t('You said yes'), later: t('Not now'), less: t('Less of this'), undone: t('You undid it') })
  return offers()
    .latest(5)
    .map((o) => ({ id: o.id, title: o.title, answer: words()[o.outcome], because: o.because }))
}

export function careLess(id: number): Lately[] {
  const offer = offers().latest(50).find((o) => o.id === id)
  if (offer && offer.outcome !== 'less') {
    offers().settle(id, 'less', Date.now())
    const quieted = settings.getStored().quieted
    settings.update({ quieted: { ...quieted, [offer.kind]: (quieted[offer.kind] ?? 0) + 1 } })
    shell().tellSettings()
  }
  return careLately()
}

export function resetChat(): void {
  chat.reset()
  shell().chatEvent({ type: 'reset' }, chat.threadId)
}

/** "Forget all chats", or turning off "Remember my chats": the open one goes too, even mid-answer. */
export async function forgetAllChats(): Promise<void> {
  for (const { threadId } of chat.running()) chat.forget(threadId)
  chat.forget(chat.threadId)
  shell().chatEvent({ type: 'reset' }, chat.threadId)
  await jobs.forgetAll()
  await chatStore().clear()
  sentLog().clear()
  unsavedSent.clear()
  ledger().clear()
  unsavedLedger.clear()
  // D-109: with the ledger gone there's no Undo, so the kept copies go too.
  fileChanges().clear()
  await pruneFiles(disk(fileChanges()), Date.now() + 3_600_001).catch((err) => console.error('Could not clear kept copies', err))
  for (const r of [runs(), unsavedRuns]) {
    r.log.clear()
    r.costs.clear()
  }
  recipes.forgetChats()
  forgetHidden()
  forgetFiles()
  // A preview never added is part of its chat.
  for (const f of featureStore().list()) if (f.state === 'draft') features.remove(f.id)
  forgetReplaced()
  pictureShelf.clear()
}

/** One chat deleted: its jobs, its rows in what left the Mac, and the chat itself. */
export async function deleteChat(id: string): Promise<void> {
  const open = chat.threadId === id
  chat.forget(id)
  await jobs.forgetChat(id)
  await chatStore().delete(id)
  sentLog().forgetChat(id)
  ledger().forgetChat(id)
  runs().costs.forget(runs().log.forgetChat(id))
  pebbles().chatGone(id)
  pictureShelf.forgetChat(id)
  if (open) shell().chatEvent({ type: 'reset' }, chat.threadId)
}

/** The otter's snip of what's on screen, for "I'm stuck". Without Screen Recording, the words go alone. */
export async function stuckOnStep(answerId: string, index: number, check = false): Promise<void> {
  const question = check ? chat.checkQuestion(answerId, index) : chat.stuckQuestion(answerId, index)
  if (!question) return
  if (check) chat.tickStep(answerId, index, true)
  const context = await shell().captureScreen()
  const captures: Capture[] = context ? [{ id: randomUUID(), context, app: null }] : []
  void chat.send(question, captures, null)
}

// D-54: the connections layer reaches the Mac only through these plug-ins.
setCalendarHelper(() => shell().info.helpers.calendar)
setHandsHelper(() => shell().info.helpers.hands)
setVoiceHelper(() => shell().info.helpers.voice)
setOpener((url) => shell().openExternal(url))

/** The sandbox processes the shell runs for the brain, by id. */
const sandboxes = new Map<number, { message: (m: FromWorker) => void; exit: () => void }>()
let lastSandbox = 0
export const sandboxMessage = (id: number, m: FromWorker): void => sandboxes.get(id)?.message(m)
export function sandboxExit(id: number): void {
  sandboxes.get(id)?.exit()
  sandboxes.delete(id)
}

/** What needs to know the shell, once it's plugged in. */
export function plugBrain(): void {
  setExec((program, args, { signal, ...options }, done) => {
    void shell()
      .exec(program, args, options, signal)
      .then(
        ({ error, out, err }) => done(error && Object.assign(new Error(error.message), error), out, err),
        (e: Error) => done(e, '', '')
      )
  })
  /** Where `otty.db` lives (D-90 stage 2). */
  setDataFolder(shell().info.folder)
  // D-112: meaning is the Mac's here. Without it, recall searches words only.
  if (shell().info.platform === 'darwin') setMeaning({ embed: (texts, lang) => shell().meaning.embed(texts, lang, activeProfile().web !== 'off') })
  setSandboxHost(
    processHost(() => {
      const id = ++lastSandbox
      const heard: { message?: (m: FromWorker) => void; exit?: () => void } = {}
      sandboxes.set(id, { message: (m) => heard.message?.(m), exit: () => heard.exit?.() })
      shell().sandbox.open(id)
      return {
        post: (m) => shell().sandbox.post(id, m),
        onMessage: (cb) => (heard.message = cb),
        onExit: (cb) => (heard.exit = cb),
        kill: () => shell().sandbox.kill(id)
      }
    })
  )
  plugFolders({
    ...(shell().info.platform === 'darwin' ? { pick: () => shell().files.pickFolder(), pdf: (html: string) => shell().files.pdf(html) } : {}),
    read: async (path, name, kind) => {
      const reply = await shell().files.read(path, name, kind)
      if (!reply.ok) throw new Error(reply.message ?? 'It may be damaged.')
      return reply.result
    }
  })
}

/** Chats past the "Keep chats" setting, and the finished jobs from the same time. */
export async function tidyOldChats(): Promise<void> {
  await pruneOldChats()
  const cutoff = retentionCutoff(settings.getStored().keepChats)
  if (cutoff !== null) {
    await jobs.prune(cutoff)
    sentLog().prune(cutoff)
    ledger().prune(cutoff)
    runs().log.prune(cutoff)
    runs().costs.prune(cutoff)
  }
  // Pictures go with their chats.
  for (const id of pictureShelf.chats()) if (!(await chatStore().get(id))) pictureShelf.forgetChat(id)
}

/** Opens the database (and imports any chats.json) off the first click's path, then tidies and carries on. */
export function startServices(): void {
  chatStore()
  try {
    meter = new UsageMeter(database())
    setUsageSink(meter)
  } catch (err) {
    console.error('Could not open the usage meter', err)
  }
  memoryStore().pruneExpired()
  void loadMath()
  void tidyOldChats().catch((err) => console.error('Could not tidy old jobs', err))
  void jobs.launch().catch((err) => console.error('Could not resume background work', err))
  // D-54: connections of the user's own are checked again at launch.
  void refreshAll().catch((err) => console.error('Could not check connections', err))
  // D-109: a batch Otty quit in the middle of gets its Undo, and old copies go.
  recoverFiles(ledger(), fileChanges())
  void pruneFiles(disk(fileChanges())).catch((err) => console.error('Could not tidy kept copies', err))
  morning.check()
  nudge.check()
  if (careOn(settings.getStored().lookAfterMe) || settings.getStored().lookAfterMe === null) care.check()
  recipes.check()
  goals.check()
  void features.start()
  startIndexing(
    scheduler,
    () => settings.getStored().rememberChats,
    async () => (settings.getStored().workPaused ? 'stop' : shell().pace())
  )
}
