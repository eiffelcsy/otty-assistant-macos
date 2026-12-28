import { cardLines } from '../../src/core/plans/words'
import { routineCard } from '../../src/core/routines/card'
import { plansPage } from '../../src/core/plans/page'
import { cleanDraft, stepsFor } from '../../src/core/recipes/clean'
import { ready } from '../../src/core/recipes/ready'
import type { Recipe } from '../../src/core/recipes/store'
import type { Goal } from '../../src/core/goals/store'
import type {
  ActivityItem,
  AnswerLanguage,
  AttachResult,
  CalendarItem,
  Capture,
  ChatEvent,
  ChatMessage,
  ConfirmCard,
  ConnectionKind,
  ConnectionOffer,
  ConnectionToolView,
  ConnectionView,
  ConnectionsState,
  ConnectRequest,
  ConnectResult,
  FileAttachment,
  Memory,
  OttyApi,
  Phrase,
  Slip,
  PanelOpenPayload,
  PouchItem,
  FeaturePageView,
  FeatureSummary,
  PublicSettings,
  SentItem
} from '../../src/shared/types'
import type { DenPage } from '../../src/shared/den'
import { setUiLanguage, t } from '../../src/shared/i18n'
import { DocStore, MemoryDocs } from '../../src/core/docs/store'
import { PAGE_SIZES, pageDocument } from '../../src/shared/page'
import { emptyDeck, parseDeck } from '../../src/shared/docs/deck'
import { pageHtml, slidePages } from '../../src/renderer/src/docs/deck/parts'
import { searchThreads } from '../../src/core/store/search'
import { draw } from '../../src/renderer/src/draw/render'
import type { BubbleMood, BubbleState, DrawingView } from '../../src/shared/types'
import { DEFAULT_PET_STATE } from '../../src/shared/ottyPet'
import type { Thread } from '../../src/core/store/types'
import { entryDetails, logbook, type LogSources } from '../../src/core/logbook'
import { home } from '../../src/core/home'
import type { Job } from '../../src/core/jobs/types'
import type { ActionRow } from '../../src/core/ledger'

// ?view=panel|quick|pickup|viewer|say  ?scene=den|den-compact|den-roomy|den-night|den-story|den-new|den-promises|joined|card-window|steps-replanned|onboarding-hello|onboarding-words|onboarding-key|onboarding-key-found|onboarding-key-error|onboarding-permission|onboarding-practice|onboarding-done (each also -wide)|chat|empty|compose|tray|settings|provider|page|proofread|memory|memories|tone|tone-menu|notebook-writing|phrasebook|phrasebook-practice|phrasebook-done|phrasebook-compact|math|code|drawing|chart|worked|cap|tour|tour-part|tour-stop|tour-menu|tour-away|tour-end|steps|logbook|logbook-wait|logbook-next|logbook-sent|logbook-changed|logbook-noted|logbook-empty|logbook-running|logbook-paused|logbook-entry|logbook-search|logbook-none|typography|paused|frame-menu|frame-pushed|frame-rail|frame-medium|frame-wide|frame-min|settings-care|home-ready|home-ready-changed|home|home-quiet|home-first|home-morning|home-running|home-paused|home-stopped|home-due|home-due-failed|history|history-meaning|recalled|find|settings-you|settings-tiles|settings-keys|settings-privacy|settings-usage|settings-conn|settings-help|settings-folders|card-files|card-files-write|card-folder-pick|settings-best|settings-best-local|settings-feedback|settings-find|settings-retention|settings-backup|settings-restore|settings-broken|settings-recording|connections|connections-add|connections-mcp|connections-off|connection-writes|card-event|card-move|card-draft|card-draft-unusual|connect-card|calendar|calendar-list|calendar-empty|calendar-edit|calendar-note|calendar-loading|calendar-loading-list|pouch|pouch-list|pouch-empty|pouch-card|pouch-search|pouch-kinds|pouch-filter|pouch-refresh|plans|plans-empty|plans-compact|goal|goal-behind|recipe|recipe-paused|card-recipe|card-goal|home-goals (D-110)logbook-why|memory-why|rewind-day|rewind-done|confirm-read|confirm-always|confirm-open|confirm-search|confirm-reminder|confirm-event|confirm-unusual|receipts|rewind|noted|thinking|stopped|failed-key|failed-long|near|files|work-running|work-deep|report-checked|answer-mismatch|work-waiting|work-done|work-strip|work-strip-waiting|doc-card|doc|doc-changes|doc-compact|doc-ask|doc-empty|doc-versions|doc-made|deck|deck-compact|deck-changes|deck-ask|deck-narrow|sheet|sheet-compact|sheet-formula|sheet-changes|sheet-errors|sheet-ask|feature-card|feature|feature-compact|feature-broken|features-settings|home-feature (D-123: teach-card|teach-review|routine; say&scene=teach-watching; bubble&scene=pool-watching) (D-113: steps-snip, a step found on the question’s picture; steps-knowhow, where the steps came from; steps-kept, a kept checklist’s card; point&scene=steps-numbers)picture-made|picture-making|picture-setup|poster|poster-story|settings-pictures (pickup: reading|nowords|failed; viewer: picture|slides|doc|deck-present; say: say|say-unusual|say-several|say-line|say-pick|say-why|say-care)  ?home=none  &w=&h= (D-64, the window's size)  &state=roomy (D-65)  &time=dawn|day|golden|night (D-74, the cove's painting)
//   ?view=bubble&scene=pool|pool-working|pool-waiting|pool-answer|pool-paused|pool-night (Spec 13, the pool);
//   pool-happy: an answer lands every 4 s, so the rig plays heart-heart (D-95)

const q = new URLSearchParams(location.search)
const scene = q.get('scene') ?? 'chat'
const view = q.get('view') ?? 'panel'
// D-127: the first run keeps its step in the window, so a scene starts it there (`onboarding-done` is practice, answered).
if (scene.startsWith('onboarding')) localStorage.setItem('otty.firstRun', scene.split('-')[1] === 'done' ? 'practice' : (scene.split('-')[1] ?? 'hello'))
// D-129: Show me around keeps its place in the window too: a tour scene starts from its own, every other from nothing.
const TOURS: Record<string, { seen: string[]; at?: string }> = {
  'tour-part': { seen: ['ask', 'home', 'chat'], at: 'log-views' },
  'tour-stop': { seen: ['ask'], at: 'cal-view' },
  'tour-menu': { seen: ['ask'], at: 'home-go' },
  'tour-away': { seen: ['ask'], at: 'home-words' },
  'tour-end': { seen: ['ask', 'home', 'chat', 'log', 'note', 'cal', 'pouch', 'plans', 'den'], at: 'set-pause' }
}
if (TOURS[scene]) localStorage.setItem('otty.tour', JSON.stringify(TOURS[scene]))
else localStorage.removeItem('otty.tour')
const clicked = new Set<string>()
/** Clicks the first element matching `sel` once it has rendered (the Calendar draws after its first read). */
const clickWhenThere = (sel: string, tries = 40, again = false): void => {
  // Once each: a screen that listens twice (StrictMode) would otherwise press twice, and fold what it had opened.
  if (!again && clicked.has(sel)) return
  const el = document.querySelector<HTMLElement>(sel)
  if (el) {
    clicked.add(sel)
    el.click()
  } else if (tries) setTimeout(() => clickWhenThere(sel, tries - 1, again), 50)
}
/** Runs once `ready` gives something, however long a busy Mac takes. */
const whenThere = <T>(ready: () => T | null | undefined | false, run: (it: T) => void): void => {
  const it = ready()
  if (it) run(it)
  else setTimeout(() => whenThere(ready, run), 50)
}

// D-74: `&time=dawn|day|golden|night` pins the cove's painting (and Home's greeting) by moving the clock to that hour.
const HOURS: Record<string, number> = { dawn: 6, day: 14, golden: 17, night: 21 }
// Spec 13: the pool's scenes are at day, and pool-night at night, unless `&time=` says otherwise.
const pinned = HOURS[q.get('time') ?? (scene === 'pool-night' || scene === 'den-night' ? 'night' : scene.startsWith('pool') ? 'day' : '')]
if (pinned !== undefined) {
  const Real = Date
  const at = new Real()
  at.setHours(pinned, 30, 0, 0)
  const offset = at.getTime() - Real.now()
  globalThis.Date = class extends Real {
    constructor(...args: [] | [string | number | Date]) {
      if (args.length) super(...args)
      else super(Real.now() + offset)
    }
    static now() {
      return Real.now() + offset
    }
  } as DateConstructor
}

// D-64: `&w=` and `&h=` size the window, so every band of the frame can be drawn (Spec 05).
const root = document.getElementById('root')
/** The frame scenes' own sizes: each band at a test width (Spec 05). */
const FRAME_SIZES: Record<string, [number, number]> = {
  'frame-rail': [680, 600],
  'frame-medium': [760, 600],
  'frame-wide': [1280, 720],
  'frame-min': [360, 420],
  calendar: [900, 720],
  'calendar-list': [420, 720],
  'calendar-loading': [900, 720],
  'calendar-loading-list': [420, 720],
  'calendar-empty': [900, 720],
  'calendar-edit': [900, 720],
  'calendar-note': [900, 720],
  doc: [900, 720],
  'doc-changes': [900, 720],
  'doc-compact': [420, 720],
  'doc-ask': [1280, 720],
  'doc-empty': [900, 720],
  'doc-versions': [900, 720],
  deck: [1340, 720],
  'deck-changes': [1340, 720],
  'deck-compact': [720, 720],
  'deck-ask': [1340, 720],
  'deck-narrow': [420, 720],
  sheet: [900, 720],
  'sheet-compact': [420, 720],
  'sheet-formula': [900, 720],
  'sheet-changes': [900, 720],
  'sheet-errors': [900, 720],
  'sheet-ask': [1280, 720],
  pouch: [900, 720],
  'pouch-list': [420, 720],
  'pouch-empty': [900, 720],
  'pouch-card': [900, 720],
  'pouch-search': [900, 720],
  'pouch-kinds': [900, 720],
  'pouch-filter': [900, 720],
  'pouch-refresh': [900, 720],
  'phrasebook-compact': [360, 600],
  plans: [900, 720],
  'plans-compact': [420, 720],
  'teach-review': [900, 720],
  'plans-empty': [900, 720],
  goal: [900, 720],
  'goal-behind': [420, 720],
  recipe: [900, 720],
  'recipe-paused': [420, 720],
  den: [900, 720],
  'den-night': [900, 720],
  'den-story': [900, 720],
  'den-new': [900, 720],
  'den-promises': [900, 720],
  'den-compact': [420, 720],
  'den-roomy': [1280, 800],
  feature: [900, 720],
  'feature-compact': [420, 720],
  'feature-broken': [900, 720],
  'feature-card': [420, 720],
  'features-settings': [420, 720],
  'home-feature': [900, 720],
  'tour-stop': [1280, 720],
  'tour-menu': [420, 720]
}
const size: [number, number] | undefined = FRAME_SIZES[scene]
if (root && (q.get('w') || size)) root.style.width = `${Number(q.get('w') ?? size?.[0])}px`
if (root && (q.get('h') || size)) root.style.height = `${Number(q.get('h') ?? size?.[1])}px`

/** A small table and a paragraph, drawn as a picture, with the boxes the helper would report. */
const pickupSample = (() => {
  const [w, h] = [640, 300]
  const cells = [
    ['Item', 40, 50],
    ['價格', 260, 50],
    ['Note', 440, 50],
    ['Apples', 40, 100],
    ['3.50', 260, 100],
    ['fresh', 440, 100],
    ['Pears', 40, 150],
    ['12.00', 260, 150],
    ['繁體中文', 440, 150],
    ['Otters hold hands while they sleep.', 40, 240]
  ] as const
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="white"/>${cells
    .map(([t, x, y]) => `<text x="${x}" y="${y}" font-family="Helvetica, PingFang HK" font-size="22">${t}</text>`)
    .join('')}</svg>`
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = '22px Helvetica, PingFang HK'
  return {
    picture: { dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, width: w, height: h },
    lines: cells.map(([text, x, y]) => ({ text, box: { x: x / w, y: (y - 20) / h, w: measure.measureText(text).width / w, h: 27 / h } }))
  }
})()

// D-124: Otty's den. `den-new` is a den with nothing in it yet.
const DEN_NEW = scene === 'den-new'
let denSnacks = DEN_NEW ? 0 : 3
let denPromises: DenPage['promises'] = DEN_NEW
  ? []
  : [
      { id: '1', text: 'A walk by the water', everyDay: true, kept: scene === 'den-promises' },
      { id: '2', text: '飲一大杯水', everyDay: false, kept: false },
      ...(scene === 'den-promises' ? [{ id: '3', text: 'Twenty pages of the book about river otters', everyDay: false, kept: false }] : [])
    ]
const denAt = (days: number) => Date.now() - days * 864e5
const denPage = (): DenPage => ({
  keepsakes: DEN_NEW ? [] : (['question', 'highlight', 'snip', 'file', 'lookup', 'goal', 'word', 'keep', 'promise'] as const).map((id, i) => ({ id, at: denAt(400 - i * 30), fresh: id === 'promise' })),
  snacks: denSnacks,
  promises: denPromises,
  story: DEN_NEW
    ? []
    : [
        { kind: 'keepsake', id: 'promise', at: denAt(2) },
        { kind: 'year', years: 1, at: denAt(35) },
        { kind: 'goal', title: 'Hand in the thesis draft', at: denAt(60) },
        { kind: 'month', at: denAt(370) },
        { kind: 'keepsake', id: 'question', at: denAt(400) }
      ],
  stats: DEN_NEW ? { words: 0, kept: 0, lookups: 0, promises: 0 } : { words: 12, kept: 4, lookups: 1, promises: 9 }
})

// ROADMAP 5.5: `&ui=zh` draws any scene in Traditional Chinese.
const uiShown = q.get('ui') === 'zh' ? 'zh-Hant' : 'en'
setUiLanguage(uiShown)

const settings: PublicSettings = {
  hasApiKey: scene !== 'settings-broken',
  needsKey: true,
  savedKeys: scene.startsWith('onboarding') ? [] : ['deepseek'],
  keychain: true,
  readsPages: scene !== 'settings-best-local',
  apiFormat: 'auto',
  baseUrl: scene === 'settings-best-local' ? 'http://localhost:11434/v1' : 'https://api.deepseek.com',
  model: scene === 'settings-best-local' ? 'qwen3' : 'deepseek-flash',
  thinking: false,
  // D-25: `settings-best` has one chosen, `settings-best-local` a model on this Mac.
  picturesService: scene === 'settings-pictures' || scene.startsWith('picture-m') ? 'gemini' : 'off',
  picturesModel: '',
  picturesAddress: '',
  picturesReady: scene === 'settings-pictures' || scene.startsWith('picture-m'),
  bestModel: scene === 'settings-best' ? { baseUrl: 'https://api.anthropic.com', apiFormat: 'auto', model: 'claude-opus-5-5' } : null,
  showBubble: true,
  petMode: 'roam',
  petCaretPeek: false,
  den: q.get('den') !== 'off',
  askHotkey: 'Alt+Space',
  snapHotkey: 'Alt+Shift+Space',
  screenHotkey: 'Command+Alt+Shift+Space',
  talkHotkey: 'Control+Alt+T',
  talkLanguage: 'en',
  textSize: 1,
  uiLanguage: uiShown === 'zh-Hant' ? 'zh-Hant' : 'auto',
  uiShown,
  grants: scene === 'settings-privacy' ? [{ tool: 'read_page', host: 'www.nus.edu.sg', at: Date.now() }] : [],
  databaseFailed: false,
  notSaving: false,
  brainStopped: scene === 'home-stopped',
  dataLocked: true,
  takenHotkeys: q.get('taken') || scene === 'settings-keys' ? ['Command+Alt+Shift+Space'] : [],
  onboarded: !scene.startsWith('onboarding'),
  shareAppContext: true,
  pointPicture: false,
  rememberChats: true,
  keepChats: '1y',
  homeLanguage: q.get('home') === 'none' ? null : 'zh-HK',
  learn: true,
  workPaused: scene === 'paused',
  workPausedUntil: null,
  notifyDone: false,
  openAtLogin: false,
  canOpenAtLogin: true,
  // D-56: two tiles of the user's own, in Settings and under a highlight.
  myTiles:
    scene === 'settings-tiles' || scene === 'compose'
      ? [
          { id: 't1', name: 'Make flashcards', icon: 'layers', prompt: 'Turn this into five flashcards.', when: 'text' },
          { id: 't2', name: 'Reply politely', icon: 'envelope', prompt: 'Draft a short, polite reply to this.', when: 'any' }
        ]
      : [],
  monthlyCap: scene.startsWith('settings') || scene === 'cap' || scene === 'near' ? { unit: 'questions', limit: 300 } : null,
  capNoticed: null,
  homeUsed: q.get('home') !== 'unused',
  screenAsked: true,
  speaks: true,
  morningNote: null,
  deadlineNudge: scene === 'settings-you' ? 3 : null,
  lookAfterMe: scene === 'settings-care' ? { wellbeing: true, day: true, pushback: false, often: 'day' } : null,
  quieted: scene === 'settings-you' ? { deadline: 1 } : {},
  keepAwake: false,
  languageSwitch: null,
  homeWidgets: q.has('phrases') ? ['phrases'] : scene === 'home-feature' ? ['calendar', 'due', 'today', 'after', 'tiles', 'feature:pom'] : ['calendar', 'due', 'today', 'goals', 'after', 'tiles']
}

const app = { name: 'Safari', title: 'Pricing — Acme Cloud', url: 'https://acme.cloud/pricing' }
const highlighted = { kind: 'text' as const, text: 'Requests beyond your plan are subject to rate limiting and may return HTTP 429.' }
const terminal = { name: 'Terminal', title: 'deploy — zsh' }
const snipUrl =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="90"><rect width="360" height="90" fill="#1f1c1d"/><text x="12" y="30" font-family="monospace" font-size="13" fill="#e6e3dc">$ acme deploy</text><text x="12" y="56" font-family="monospace" font-size="13" fill="#e08a7a">Error: 429 Too Many Requests</text></svg>'
  )
const snip = { kind: 'image' as const, dataUrl: snipUrl, width: 360, height: 90 }

const draft = 'I has two cat and they is very friendly. Yesterday we goes to the park.'
const proofreadSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'Check my writing', captures: [{ id: 'c1', context: { kind: 'text', text: draft }, app: null }], app: null },
  {
    id: 'a1',
    role: 'assistant',
    language: 'en',
    tools: [],
    text: '```fixed\nI have two cats and they are very friendly. Yesterday we went to the park.\n```\n\n- **has → have:** “I” takes “have”.\n- **cat → cats:** two of them, so it’s plural.\n- **is → are:** “they” takes “are”.\n- **goes → went:** “yesterday” needs the past tense.'
  }
]

// ROADMAP 4.11: a rewrite with its reasons.
const toneDraft = 'Hi Sam, I was wondering if maybe you could possibly send me the report when you get a chance. No worries if not!'
const toneSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'Firmer', captures: [{ id: 'c1', context: { kind: 'text', text: toneDraft }, app: null }], app: null },
  {
    id: 'a1',
    role: 'assistant',
    language: 'en',
    tools: [],
    text: '```fixed\nHi Sam, please send me the report by Friday. Thank you!\n```\n\n```why\n“I was wondering if maybe you could possibly send” → “please send”: asks straight, still politely\n“when you get a chance” → “by Friday”: a date gets it done\n“No worries if not” → “Thank you”: doesn’t offer a way out\n```'
  }
]

// ROADMAP 5.6: the phrasebook and the fixes that keep coming back.
let phrases: Phrase[] = scene.startsWith('phrasebook') || scene === 'notebook-writing' || q.has('phrases')
  ? [
      ['ubiquitous', 'Found everywhere you look.', 'Phones are ubiquitous these days.'],
      ['rate limiting', 'A cap on how often you may ask a service for something.', 'Requests beyond your plan are subject to rate limiting.'],
      ['thermoregulation through dense underfur', 'Keeping warm with very thick fur under the outer coat, which traps a layer of air.', 'Sea otters rely on thermoregulation through dense underfur rather than blubber.']
    ].map(([term, meaning, example], i) => ({ id: `p${i}`, term, lang: 'en' as const, meaning, example, source: 'Safari', dueAt: i === 2 ? Date.now() + 3e8 : Date.now() - 1000 + i, days: i * 2, ease: 2.5, seen: i, knew: i, createdAt: Date.now() - i }))
  : []
let slips: Slip[] = scene === 'notebook-writing' ? [['informations', 'information', 5], ['has went', 'went', 3], ['在', '再', 2]].map(([was, now, count], id) => ({ id, lang: 'en', was: String(was), now: String(now), kind: '', count: Number(count) })) : []

const FLOW = `flowchart LR
  A["Idea"] --> B["Bill drafted"]
  B --> C{"Vote passes?"}
  C -- "Yes" --> D["Signed into law"]
  C -- "No" --> E["Back to the drawing board"]`
const DECK = `# How otters stay together
A five-minute talk

---

# Why they hold hands
- So they don't drift apart while they sleep
- **Kelp** works as an anchor too
Note: Ask the class if they've seen this.

---

# 90%
of a sea otter's day is eating, grooming or resting

---

# The raft
~~~mermaid
flowchart LR
  M["Mothers"] --- P["Pups"]
  P --- R["Raft"]
~~~`
const CHART = `xychart-beta
  title "Total Sales by Month"
  x-axis ["Jan 2026", "Feb 2026", "Mar 2026", "Apr 2026", "May 2026", "Jun 2026"]
  y-axis "Sales" 0 --> 17600
  bar [12400, 9800, 14100, 16000, 11250, 13900]`
const chartSample: ChatMessage[] = [
  {
    id: 'u1',
    role: 'user',
    text: 'Chart sales by month',
    captures: [],
    app: null,
    files: [{ id: 'f1', name: 'Budget.csv', kind: 'text' }],
    hidden: 1
  },
  {
    id: 'a1',
    role: 'assistant',
    tools: [{ callId: 't1', label: 'Worked out the chart', icon: 'chart-histogram', status: 'done' }],
    text: 'April was the best month at **16,000**, and February the quietest at **9,800**. Over the six months, sales came to **77,450**.',
    charts: [
      {
        title: 'Total Sales by Month',
        code: CHART,
        table: '| Month | Sales |\n| --- | ---: |\n| Jan 2026 | 12,400 |\n| Feb 2026 | 9,800 |\n| Mar 2026 | 14,100 |\n| Apr 2026 | 16,000 |\n| May 2026 | 11,250 |\n| Jun 2026 | 13,900 |'
      }
    ]
  }
]

const workedSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'What did each region sell, month by month?', captures: [], app: null, files: [{ id: 'f1', name: 'sales.csv', kind: 'text' }] },
  {
    id: 'a1',
    role: 'assistant',
    tools: [{ callId: 't1', label: 'Worked it out from sales.csv', icon: 'calculator', status: 'done', copy: 'month,total' }],
    text: '**January** came to **1,050** and **February** to **30**. North made most of it.',
    worked: [
      {
        table: 'sales.csv',
        explain: 'Puts each sale in its month, then adds up the sales column for each region.',
        code: 'const rows = input.tables["sales.csv"].rows\nconst months = groupBy(rows, (r) => monthOf(r.Date))\nanswer(Object.entries(months).map(([month, list]) => ({ month, total: sum(list, "Sales") })))'
      }
    ]
  }
]

const drawingSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'Draw how a bill becomes a law', captures: [], app: null },
  { id: 'a1', role: 'assistant', tools: [], text: 'Here’s the path, from an idea to a law:\n\n```mermaid\n' + FLOW + '\n```' },
  { id: 'u2', role: 'user', text: 'Make 4 slides about otters for my class', captures: [], app: null },
  { id: 'a2', role: 'assistant', tools: [], text: 'Four slides, one idea each:\n\n```slides\n' + DECK + '\n```' },
  { id: 'u3', role: 'user', text: 'Draw a house with the sun', captures: [], app: null },
  {
    id: 'a3',
    role: 'assistant',
    tools: [],
    text: 'A little house under the sun:\n\n```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 140"><circle cx="160" cy="30" r="16" fill="#c7b58b"/><rect x="50" y="70" width="80" height="60" fill="#8c9b6a"/><path d="M40 72 L90 30 L140 72 Z" fill="#637c42"/><rect x="82" y="100" width="16" height="30" fill="#3a3132"/><script>alert(1)</script><image href="https://evil.example/t.png"/></svg>\n```'
  },
  { id: 'u4', role: 'user', text: 'And a timeline?', captures: [], app: null },
  { id: 'a4', role: 'assistant', tools: [], text: 'Here it is:\n\n```mermaid\nflowchart LR\n  A --> \n```' }
]

// D-120: a painted picture, one on its way, and the choice; a poster drawn as the hidden window would.
const painted = (): string => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 400 })
  const g = canvas.getContext('2d')!
  const dot = (colour: string, x: number, y: number, rx: number, ry: number) => {
    g.fillStyle = colour
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#bfe0de'
  g.fillRect(0, 0, 600, 400)
  dot('#ffd27a', 470, 90, 48, 48)
  g.fillStyle = '#3f7f86'
  g.fillRect(0, 270, 600, 130)
  dot('#7a5640', 290, 265, 90, 38)
  dot('#8d664c', 375, 240, 36, 36)
  return canvas.toDataURL()
}

const pictureSample = (state: 'ready' | 'making' | 'setup'): ChatMessage[] => [
  { id: 'u1', role: 'user', text: 'Paint an otter floating at sunset', captures: [], app: null },
  {
    id: 'a1',
    role: 'assistant',
    tools: [],
    text: state === 'setup' ? 'First, choose who makes pictures.' : state === 'making' ? 'Painting it now.' : 'Here’s your otter.',
    pictures: [{ id: 'pic1', shape: 'wide', caption: 'An otter floating on its back at sunset, soft watercolour', state, ...(state === 'ready' ? { by: 'Google Gemini · gemini-nano-banana-3' } : {}) }]
  }
]

const poster = (size: string, palette: string) =>
  `size=${size}\n<div class="poster ${palette} type-bold"><p class="kicker">This Friday</p><div class="stack"><h1>海邊電影之夜<br>Film night by the sea</h1><p class="lede">Bring a blanket and a friend.</p></div><p class="foot">7pm · The common room</p></div>`

const posterSample = (size: string, palette: string): ChatMessage[] => [
  { id: 'u1', role: 'user', text: 'Make a poster for film night', captures: [], app: null },
  { id: 'a1', role: 'assistant', tools: [], text: 'Here’s a poster for Friday.\n\n```page\n' + poster(size, palette) + '\n```' }
]

const codeSample: ChatMessage[] = [
  {
    id: 'u1',
    role: 'user',
    text: 'Find problems',
    captures: [],
    app: null,
    files: [
      { id: 'c1', name: 'average.py', kind: 'code', lang: 'Python', lines: 13 },
      { id: 'c2', name: 'rivers.ipynb', kind: 'notebook', lang: 'Python', cells: 18, hidden: 1 }
    ]
  },
  {
    id: 'a1',
    role: 'assistant',
    tools: [],
    text: `One real problem, on **line 10**: \`row["count"]\` is text when it comes from a CSV file, so adding it to a number fails with a [TypeError](#explain).

Turn it into a number first:

\`\`\`python
for row in rows:
    total += int(row["count"])
\`\`\`

In the notebook, **cell 4** fails because \`'cuont'\` is misspelt. It should be \`'count'\`:

\`\`\`
df['count'].mean()
\`\`\`

> 💡 **Good to know:** Otty hid one thing in the notebook that looked like a key, so it never left your Mac.`
  }
]

const mathSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: '17.5% of 2,340', captures: [], app: null },
  { id: 'a1', role: 'assistant', tools: [], text: '**409.5**', calc: { expression: '17.5% of 2,340', result: '409.5' } },
  { id: 'u2', role: 'user', text: 'Solve 3x + 7 = 25', captures: [], app: null },
  {
    id: 'a2',
    role: 'assistant',
    tools: [{ callId: 't1', label: 'Calculated (25 − 7) ÷ 3 = 6', icon: 'calculator', status: 'done', copy: '6' }],
    text: `1. Take 7 from both sides:

$$3x = 18$$

2. Divide both sides by 3, which is the same as $$x = \\frac{18}{3}$$ here.

**Answer: x = 6**

Check: $$3 \\times 6 + 7 = 25$$ ✓ That costs $5 and $10, which stay as plain text.

$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$`
  }
]

const memorySample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'I’m learning Spanish for a trip to Madrid. How do I say thank you?', captures: [], app: null },
  {
    id: 'a1',
    role: 'assistant',
    tools: [],
    text: 'It’s **gracias**. For “thank you very much”, say **muchas gracias**.',
    used: [{ memoryId: 3, text: 'Is learning Spanish' }],
    memories: [
      { memoryId: 1, text: 'Is learning Spanish', action: 'added' },
      { memoryId: 2, text: 'Mostly works in Excel and Safari', action: 'updated', before: 'Mostly works in Excel' }
    ]
  }
]

// D-110: Plans, drawn by the real words in `core/plans`.
const SAMPLE_WEEK = cleanDraft({ title: 'Monday prep', brief: 'Get me ready for the week, and check what nus.edu.sg says.', trigger: { kind: 'time', repeat: { every: 'week', day: 1 }, time: '08:00' }, needs: ['calendar', 'reminders', 'canvas'], sites: ['nus.edu.sg'], place: { kind: 'chat' } })!
function plansSample() {
  const now = Date.now()
  const day = 86_400_000
  const behind = scene === 'goal-behind'
  const goals: Goal[] = scene === 'plans-empty' ? [] : [
    { id: 'go1', title: 'Get my visa sorted', why: 'So the exchange term can happen.', state: 'active', dueAt: now + 40 * day, chatId: 'c1', createdAt: now - 9 * day, updatedAt: now - day, steps: [
      { id: 's1', title: 'Find out what documents you need', who: 'otty', dueAt: now - 6 * day, doneAt: now - 5 * day, note: '' },
      { id: 's2', title: 'Take a passport photo', who: 'user', dueAt: now + (behind ? -3 : 2) * day, note: '' },
      { id: 's3', title: 'Book the appointment at the consulate, and print the confirmation to bring along', who: 'user', dueAt: now + 9 * day, note: '' }
    ] },
    { id: 'go2', title: 'Run 5 km', why: '', state: 'paused', createdAt: now - 30 * day, updatedAt: now - 20 * day, steps: [{ id: 's4', title: 'Jog twice this week', who: 'user', note: '' }] }
  ]
  const recipe = (id: string, d: NonNullable<ReturnType<typeof cleanDraft>>, over: Partial<Recipe> = {}): Recipe => ({ id, title: d.title, brief: d.brief, trigger: d.trigger, steps: stepsFor(d)!, place: d.place, state: 'on', pausedWhy: '', misses: 0, memory: '{"chatId":"c1"}', lastAt: now, createdAt: now, updatedAt: now, ...over })
  const paused = scene === 'recipe-paused'
  const recipes = scene === 'plans-empty' ? [] : [
    recipe('r1', SAMPLE_WEEK, paused ? { state: 'paused', pausedWhy: 'It didn’t work three times, so Otty stopped it.' } : {}),
    recipe('r2', ready({ kind: 'watch', url: 'shop.example.com/tent', about: 'The price', time: '09:00' })!, { memory: '' })
  ]
  const runs = (id: string) => (id === 'r1' ? ['quiet', 'told', paused ? 'failed' : 'told'].map((detail, i) => ({ id: i, at: now - (3 - i) * 7 * day, kind: 'finished' as const, detail })) : [])
  return { now, goals, recipes, jobs: [], runs }
}

/** D-60: a card waiting under an answer, one per kind, and one unusual. */
function draftCard(to: string, unusual?: 'from-mail'): ConfirmCard {
  return {
    kind: 'write',
    icon: 'envelope-plus',
    title: t('Save this draft in {mail}?', { mail: 'Gmail' }),
    yes: t('Save the draft'),
    no: t('Not now'),
    verb: t('It’s in your Drafts'),
    item: 'Re: Invoice 1042',
    rows: [{ label: t('To'), value: to }, { label: t('Subject'), value: 'Re: Invoice 1042' }],
    body: 'Hi Mei,\n\nThanks for sending this over. I’ve checked the amounts against our order and they match.\n\nI’ll pay it on Friday, and send you the receipt once it has gone through.\n\nCould you also send the statement for November when you have a moment? We’re closing the books next week.\n\nThank you,\nSam',
    mail: 'gmail',
    ...(unusual ? { unusual } : {})
  }
}
const cards: Record<string, ConfirmCard> = {
  'teach-card': { kind: 'teach', title: t('Teach Otty this?'), yes: t('Start'), item: t('Otty will watch what you click, not what you type.') },
  'confirm-read': { kind: 'read', title: 'Read this page?', yes: 'Read it', host: 'jreast.co.jp', rest: '/en/timetable/tokyo-sendai?day=sat' },
  'confirm-always': { kind: 'read', title: 'Read this page?', yes: 'Read it', host: 'jreast.co.jp', rest: '/en/timetable/tokyo-sendai?day=sat', always: true },
  'confirm-open': { kind: 'open', title: 'Open this link?', yes: 'Open it', host: 'acme.cloud', rest: '/pricing#limits' },
  'confirm-search': { kind: 'search', title: 'Search the web for this?', yes: 'Search', query: 'Mei Ling Tan flat 4B Tai Hang Road rent increase notice', service: 'DeepSeek', unusual: 'private' },
  'confirm-reminder': { kind: 'reminder', title: 'Add this reminder?', yes: 'Add it', item: 'Essay deadline', when: 'Thu 20 Nov at 6:00 PM', list: 'In Reminders' },
  'confirm-unusual': { kind: 'read', title: 'Read this page?', yes: 'Read it', host: 'xn--pple-43d.com', readable: 'аpple.com', rest: '/account/verify', unusual: 'alphabet' },
  'confirm-event': { kind: 'event', title: 'Add this to your calendar?', yes: 'Add it', item: 'Essay', when: 'Thu 4 Dec, 14:00–16:00' },
  // D-107, D-108: changes through a connection.
  'card-event': {
    kind: 'write',
    icon: 'calendar-plus',
    title: t('Add this to {calendar}?', { calendar: 'Google Calendar' }),
    yes: t('Add it'),
    verb: t('Added to {calendar}', { calendar: 'Google Calendar' }),
    item: 'Dentist',
    rows: [{ label: t('Title'), value: 'Dentist' }, { label: t('When'), value: 'Tue 9 Dec, 10:00–11:00' }, { label: t('Place'), value: 'Room 402, Melbourne Plaza, 33 Queen’s Road Central' }],
    body: 'Bring the insurance card and last year’s X-rays.'
  },
  'card-move': {
    kind: 'write',
    icon: 'calendar-clock',
    title: t('Move this event?'),
    yes: t('Move it'),
    verb: t('Moved'),
    item: 'Essay writing',
    rows: [{ label: t('Event'), value: 'Essay writing' }, { label: t('Was'), value: 'Thu 4 Dec, 14:00–16:00' }, { label: t('Becomes'), value: 'Fri 5 Dec, 09:00–11:00' }, { label: t('Calendar'), value: 'Apple Calendar' }]
  },
  'card-draft': draftCard('mei.wong@studio.example'),
  'card-draft-unusual': draftCard('accounts@pay-studio.example', 'from-mail'),
  // D-109: a tidy with 17 changes, one file's words replaced, and picking a folder.
  'card-files': {
    kind: 'files',
    title: 'Change files in Downloads?',
    yes: 'Change them',
    item: 'Sort by what they are',
    summary: 'Move 12 · New folders 3 · Trash 2',
    files: [
      ...['invoice-march.pdf', 'invoice-april.pdf'].map((f) => ({ text: `Trash old/${f}`, warn: true })),
      ...Array.from({ length: 12 }, (_, i) => ({ text: `Move IMG_20${40 + i}.jpeg to Photos/2026 holiday in Taipei/IMG_20${40 + i}.jpeg` })),
      ...['Photos', 'Bills', 'School'].map((f) => ({ text: `New folder ${f}` }))
    ],
    unusual: 'files'
  },
  'card-files-write': {
    kind: 'files',
    title: 'Change files in Notes?',
    yes: 'Change them',
    item: 'Make the plan clearer',
    summary: 'Replace 1',
    files: [{ text: 'Replace week-1.md', warn: true, diff: [{ kind: 'same', text: '# Week 1\nRead chapter ' }, { kind: 'removed', text: 'two' }, { kind: 'added', text: '2 and 3' }, { kind: 'same', text: ' before Friday.\n' }, { kind: 'added', text: 'Bring questions.\n' }] }],
    unusual: 'files'
  },
  'card-folder-pick': { kind: 'folder', title: 'Which folder?', yes: 'Choose a folder…', item: 'Downloads' },
  'card-recipe': { kind: 'recipe', title: 'Set this up?', yes: 'Start it', item: 'Monday prep', plan: cardLines(SAMPLE_WEEK.trigger, stepsFor(SAMPLE_WEEK)!, SAMPLE_WEEK.place, SAMPLE_WEEK.brief), unusual: 'page' },
  'card-goal': { kind: 'goal', title: 'Plan this?', yes: 'Start', goal: {
    title: 'Get my visa sorted',
    why: '',
    steps: [
      { title: 'Find out what documents you need', who: 'otty', due: '2027-01-05' },
      { title: 'Take a passport photo', who: 'user', due: '2027-01-08' },
      { title: 'Book the appointment at the consulate', who: 'user' }
    ]
  } },
  'card-window': { kind: 'window', title: 'Read your Safari window?', yes: 'Read it', item: 'Re: Picnic on Saturday - amy@example.com - Example Mail' }
}
/** D-77: the Pouch's sample stones. Two shelves, some loose ones, and one whose chat is gone. */
const POUCH_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 140"><circle cx="160" cy="30" r="16" fill="#c7b58b"/><rect x="50" y="70" width="80" height="60" fill="#8c9b6a"/><path d="M40 72 L90 30 L140 72 Z" fill="#637c42"/></svg>'
const POUCH_SAMPLE: PouchItem[] = [
  { answerId: 'p1', index: 0, kind: 'chart', title: 'Rainfall by month', drawing: 'mermaid', code: 'pie title Rainfall\n  "Jan" : 30\n  "Feb" : 45\n  "Mar" : 25', shelf: 'Budget', chatId: 'c1', chatTitle: 'Trip budget', chatAt: Date.now() - 2 * 86_400_000, kept: Date.now() - 2 * 86_400_000 },
  { answerId: 'p2', index: 0, kind: 'chart', title: 'Spending by week', drawing: 'mermaid', code: 'xychart-beta\n  title "Spending"\n  x-axis [Wk1, Wk2, Wk3]\n  bar [120, 95, 140]', shelf: 'Budget', chatId: 'c1', chatTitle: 'Trip budget', chatAt: Date.now() - 2 * 86_400_000, kept: Date.now() - 86_400_000 },
  { answerId: 'p3', index: 0, kind: 'deck', title: 'How otters stay together', drawing: 'slides', code: DECK, shelf: 'Class', chatId: 'c2', chatTitle: 'Otters for class', chatAt: Date.now() - 5 * 86_400_000, kept: Date.now() - 5 * 86_400_000 },
  { answerId: 'p4', index: 0, kind: 'diagram', title: 'From idea to law', drawing: 'mermaid', code: FLOW, chatId: 'c3', chatTitle: 'Civics homework', chatAt: Date.now() - 9 * 86_400_000, kept: Date.now() - 3 * 86_400_000 },
  { answerId: 'p5', index: 0, kind: 'picture', title: 'A little house', drawing: 'svg', code: POUCH_SVG, chatAt: Date.now() - 20 * 86_400_000, kept: Date.now() - 4 * 86_400_000 }
]
let pouchStore: PouchItem[] = structuredClone(POUCH_SAMPLE)

// D-121: the kinds kept from answers, and a chart with a new version waiting.
if (scene === 'pouch-kinds' || scene === 'pouch-filter')
  pouchStore.unshift(
    { answerId: 't1', index: 0, kind: 'table', title: 'What the three phones cost', drawing: 'table', code: 'Phone,Price,Battery\nPixel 10,"$6,299",30 h\niPhone 17,"$6,899",27 h\nGalaxy S26,"$6,498",31 h', chatId: 'c1', chatTitle: 'New phone', chatAt: Date.now() - 86_400_000, kept: Date.now() },
    { answerId: 't2', index: 0, kind: 'note', title: 'How to descale a kettle', drawing: 'note', code: '## How to descale a kettle\n\nFill it halfway with equal parts water and white vinegar, boil it, and leave it for an hour before rinsing twice.', chatId: 'c2', chatTitle: 'Kitchen', chatAt: Date.now() - 86_400_000, kept: Date.now() },
    { answerId: 't3', index: 0, kind: 'checklist', title: 'Pack for the trip', drawing: 'checklist', code: JSON.stringify({ title: 'Pack for the trip', steps: [{ text: 'Passport' }, { text: 'Charger' }, { text: 'Rain jacket' }] }), chatAt: Date.now() - 86_400_000, kept: Date.now() }
  )
if (scene === 'pouch-refresh') pouchStore[0] = { ...pouchStore[0], refresh: { fresh: { code: 'pie title Rainfall\n  "Jan" : 20\n  "Feb" : 30\n  "Mar" : 50', at: Date.now() } } }
let lastDropped: PouchItem | null = null
const pouchView = (): PouchItem[] => structuredClone(pouchStore)

// D-113: a kept checklist, first in the Pouch for `steps-kept`.
if (scene === 'steps-kept')
  pouchStore.unshift({ answerId: 'k1', index: 0, kind: 'checklist', title: 'Export the budget as a PDF', drawing: 'checklist', state: [true, false, false], code: JSON.stringify({ title: 'Export the budget as a PDF', steps: [{ text: 'Open the File menu', target: { label: 'File' } }, { text: 'Choose Export To, then PDF' }, { text: 'Save it somewhere you’ll find it again, such as the Documents folder' }] }), chatId: 'c1', chatTitle: 'Trip budget', chatAt: Date.now() - 86_400_000, kept: Date.now() })

/** A stand-in for a snip of a spreadsheet, with one button to find on it. */
const SNIP = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#fff"/><rect width="640" height="56" fill="#eee"/><rect x="330" y="14" width="96" height="28" rx="6" fill="#ddd"/><text x="340" y="33" font-family="sans-serif" font-size="14">Wrap Text</text></svg>')}`

/** D-73: the Calendar screen's sample week, on this week's Monday, so the now line and today show whichever day it is. */
const CAL_MONDAY = (() => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
})()
const calAt = (day: number, h: number, m = 0): number => new Date(CAL_MONDAY.getFullYear(), CAL_MONDAY.getMonth(), CAL_MONDAY.getDate() + day, h, m).getTime()
const calDay = (day: number): number => calAt(day, 0)
const calTimed = (id: string, title: string, day: number, h: number, m: number, endH: number, endM: number, over: Partial<CalendarItem> = {}): CalendarItem => ({
  id,
  title,
  start: calAt(day, h, m),
  end: calAt(day, endH, endM),
  allDay: false,
  source: 'Otty',
  readOnly: false,
  ...over
})
const CAL_SAMPLE: CalendarItem[] = [
  calTimed('e1', 'Dentist', 0, 13, 0, 14, 0, { madeBy: 'you' }),
  calTimed('e2', 'Essay draft', 1, 14, 0, 16, 30, { madeBy: 'otty', notes: 'Introduction and two sources' }),
  calTimed('e3', 'Groceries', 3, 15, 0, 16, 0, { madeBy: 'you' }),
  calTimed('e4', 'Reading group', 3, 15, 30, 17, 0, { madeBy: 'otty' }),
  { id: 'e5', title: 'Standup', start: calAt(0, 9), end: calAt(0, 9, 30), allDay: false, source: 'Apple Calendar', calendar: 'Work', readOnly: true },
  { id: 'e6', title: 'Swim practice', start: calAt(2, 18), end: calAt(2, 19, 30), allDay: false, source: 'Apple Calendar', calendar: 'Home', readOnly: true },
  { id: 'e7', title: 'Otty trip', start: calDay(4), end: calDay(5), allDay: true, source: 'Otty', madeBy: 'you', readOnly: false }
]
const GOOGLE_NOTE = 'Google Calendar’s sign-in ran out. Sign in again in Settings › Connections.'
let calStore: CalendarItem[] = structuredClone(CAL_SAMPLE)
/** Spec 03's answer typography: a long question that clips, headings, a list, a wide table, code and a tip. */
const typographySample: ChatMessage[] = [
  {
    id: 'u1',
    role: 'user',
    text: Array.from({ length: 16 }, (_, i) => `Line ${i + 1} of a long question about otter habitats, pasted from my notes.`).join('\n'),
    captures: [],
    app: null
  },
  {
    id: 'a1',
    role: 'assistant',
    language: 'en',
    tools: [],
    text: `# Where otters live

Sea otters live along the **North Pacific** coast; river otters live inland.

## By species

1. Sea otter: kelp forests
2. Eurasian otter: rivers and lakes

| Species | Weight (kg) | Range (km²) | Where | Status |
| --- | --- | --- | --- | --- |
| Sea otter | 30 | 1,200 | North Pacific coast, from Japan to California | Endangered |
| Eurasian otter | 7.5 | 40 | Rivers and lakes across Europe and Asia | Near threatened |

\`\`\`python
habitats = {"sea": "kelp", "river": "banks"}
print(habitats["sea"])
\`\`\`

> 💡 Otters hold hands while they sleep so they don’t drift apart.`
  }
]

const askingSample: ChatMessage[] = [{ id: 'u1', role: 'user', text: 'When is the last train from Tokyo to Sendai on Saturday?', captures: [], app: null }]
function playCard(cb: (e: ChatEvent) => void, card: ConfirmCard) {
  cb({ type: 'load', messages: askingSample })
  cb({ type: 'start', id: 'a1', language: 'en' })
  cb({ type: 'tool', id: 'a1', callId: 't1', label: 'Searching the web', icon: 'search', status: 'done' })
  cb({ type: 'delta', id: 'a1', text: 'The timetable is on JR East’s site, so I’d like to read it.' })
  cb({ type: 'confirm', id: 'a1', confirmId: 'k1', card })
}

// D-54: Settings › Connections and the chat's connection card, in memory.
const PRIVACY = 'What Otty reads goes to DeepSeek with your question, and shows in What left your Mac.'
const BUILT: Record<Exclude<ConnectionKind, 'mcp'>, { label: string; reads: string }> = {
  gmail: { label: 'Gmail', reads: 'Reads your mail and writes drafts. It never sends.' },
  applemail: { label: 'Apple Mail', reads: 'Reads Mail’s inboxes on this Mac and writes drafts. It never sends.' },
  microsoft: { label: 'Microsoft 365', reads: 'Reads your Outlook calendar and mail. It never sends.' },
  slack: { label: 'Slack', reads: 'Reads and searches your Slack messages' },
  apple: { label: 'Apple Calendar', reads: 'Reads your calendars and reminders on this Mac' },
  google: { label: 'Google Calendar', reads: 'Reads your Google calendars' },
  canvas: { label: 'Canvas', reads: 'Reads what’s due and announcements at canvas.nus.edu.sg' },
  notion: { label: 'Notion', reads: 'Reads pages you’ve shared with Otty' }
}
const LINEAR_TOOLS: ConnectionToolView[] = [
  { name: 'create_issue', title: 'Create issue', description: 'Opens a new issue in a team you can see.', on: true, readOnly: false, changed: false },
  { name: 'list_issues', title: '', description: 'Lists the issues assigned to you, newest first.', on: true, readOnly: true, changed: false },
  { name: 'delete_issue', title: '', description: 'Deletes an issue for good.', on: false, readOnly: false, changed: true }
]
const CANVAS_VIEW: ConnectionView = { id: 'canvas', kind: 'canvas', label: 'Canvas', host: 'canvas.nus.edu.sg', status: 'on', reads: BUILT.canvas.reads, privacy: PRIVACY, tools: [] }
const LINEAR_VIEW: ConnectionView = {
  id: 'linear',
  kind: 'mcp',
  label: 'Linear',
  host: 'mcp.linear.app',
  status: 'changed',
  reads: `${LINEAR_TOOLS.filter((t) => t.on && !t.changed).length} of ${LINEAR_TOOLS.length} tools on · mcp.linear.app`,
  privacy: PRIVACY,
  tools: LINEAR_TOOLS
}
const offer = (kind: Exclude<ConnectionKind, 'mcp'>, available = true): ConnectionOffer => ({ kind, available, ...(available ? {} : { why: 'Off while Otty uses a model on this Mac.' }) })
function initialLinks(): ConnectionsState {
  if (scene === 'connections-off') return { connected: [], offers: [offer('apple'), offer('google', false), offer('canvas', false), offer('notion', false)], online: false }
  // D-107: Google Calendar and Apple connected, with their "add things" switches.
  if (scene === 'connection-writes') {
    const made = (kind: 'google' | 'applemail' | 'apple', writes?: boolean): ConnectionView => ({ id: kind, kind, label: BUILT[kind].label, host: kind === 'google' ? 'www.googleapis.com' : '', status: 'on', reads: BUILT[kind].reads, privacy: PRIVACY, tools: [], ...(writes === undefined ? {} : { writes }) })
    return { connected: [made('google', true), made('apple', false), made('applemail')], offers: [offer('gmail'), offer('microsoft'), offer('slack')], online: true }
  }
  return { connected: [CANVAS_VIEW, LINEAR_VIEW], offers: [offer('apple'), offer('google'), offer('gmail'), offer('applemail'), offer('microsoft'), offer('slack'), offer('notion')], online: true }
}
let links: ConnectionsState = initialLinks()

const receiptsSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'Check the last train to Sendai on Saturday and remind me to book on Thursday', captures: [], app: null },
  {
    id: 'a1',
    role: 'assistant',
    language: 'en',
    tools: [{ callId: 't1', label: 'Searching the web', icon: 'search', status: 'done' }],
    text: 'The last Hayabusa leaves Tokyo at **21:44** and reaches Sendai at 23:16. I’ve added the reminder for Thursday.',
    receipts: [
      { allowed: true, verb: 'Read', what: 'jreast.co.jp' },
      { allowed: false, verb: 'Skipped', what: 'eki-net.com' },
      { allowed: true, verb: 'Added', what: '“Book the Sendai train”', undo: { kind: 'reminder', ref: 'r1', label: 'Remove the reminder “Book the Sendai train”' } }
    ]
  },
  { id: 'u2', role: 'user', text: 'Also open the seat map', captures: [], app: null },
  { id: 'a2', role: 'assistant', language: 'en', tools: [], text: 'Sure, what would you like instead?', receipts: [{ allowed: false, verb: 'Skipped', what: 'jreast.co.jp', why: 'you asked something else' }] }
]

/** D-87, Spec 14: a look-up in the chat that started it. `work-*` scenes set its state; `doc-card` has its report. */
const DOC_REPORT =
  'The fastest is the **8:36 Hayabusa**, and the cheapest is the 9:12 Yamabiko.\n\n```doc\n# Trains from Tokyo to Sendai on Saturday\n\n## The short answer\nTake the **8:36 Hayabusa 5** if speed matters: it reaches Sendai at 10:07. The **9:12 Yamabiko 127** is ¥1,200 cheaper but takes 40 minutes longer.\n\n## All the morning trains\n\n| Train | Leaves | Arrives | Fare |\n|---|---|---|---|\n| Hayabusa 5 | 8:36 | 10:07 | ¥11,410 |\n| Yamabiko 127 | 9:12 | 11:20 | ¥10,210 |\n| Hayabusa 9 | 9:36 | 11:07 | ¥11,410 |\n\n## Worth knowing\n- Reserved seats on Saturday mornings sell out by Thursday.\n- A JR East Pass covers all three.\n\nSources: [JR East timetable](https://www.jreast.co.jp/en/timetable/), [Eki-net fares](https://www.eki-net.com/en/)\n```'
const DEEP_REPORT = `Take the **8:36 Hayabusa**: it is the fastest, and the fare can be held for a day.\n\n\`\`\`doc\n# Trains from Tokyo to Sendai\n\nTake the **8:36 Hayabusa 5** ([timetable](https://www.jreast.co.jp/en/timetable/)).\n\n## What I couldn’t find\nSeat availability for that Saturday.\n\n## Couldn’t confirm\n- A JR East Pass covers all three.\n\n## Sources\n- [JR East timetable](https://www.jreast.co.jp/en/timetable/) · jreast.co.jp · read 23 Dec 2026\n\`\`\``
const mismatchChat: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'What would two seats and a night there cost?', captures: [], app: null },
  { id: 'a1', role: 'assistant', language: 'en', tools: [{ callId: 't1', label: 'Reading jreast.co.jp', icon: 'book-open-reader', status: 'done' }], text: 'Two seats are ¥11,410 + ¥11,410 = ¥21,820 ([JR East](https://www.jreast.co.jp/en/)), and a night is about ¥9,000.', mismatch: 'One number didn’t add up: “¥11,410 + ¥11,410 = ¥21,820” should be ¥22,820.' }
]
const workChat = (report: boolean): ChatMessage[] => [
  { id: 'u1', role: 'user', text: 'Can you look into trains from Tokyo to Sendai on Saturday morning? Fastest and cheapest.', captures: [], app: null },
  { id: 'a1', role: 'assistant', language: 'en', tools: [], text: 'I’ll look into it in the background, so we can keep talking. Its card below shows how it’s going.', jobs: [{ id: 'w1', title: 'Trains to Sendai on Saturday' }] },
  ...(report ? [{ id: 'a2', role: 'assistant' as const, language: 'en', tools: [], text: scene === 'report-checked' ? DEEP_REPORT : DOC_REPORT, report: { jobId: 'w1' } }] : []),
  // The strip scenes keep talking past the card, so it scrolls out of view.
  ...(scene.startsWith('work-strip') ? sample.slice(0, 6).map((m) => ({ ...m, id: `more-${m.id}` })) : [])
]
const READ_CARD: ConfirmCard = { kind: 'read', title: 'Read this page?', yes: 'Read it', host: 'eki-net.com', rest: '/en/jreast-train-reservation/Top/Index' }
const workItem = (): ActivityItem | null => {
  const base: ActivityItem = { id: 'w1', kind: 'job', title: 'Trains to Sendai on Saturday', state: 'working', pages: 3, unseen: false, chatId: '1', work: { chatId: '1', line: 'Page 3 of about 6', done: 3, expected: 6, receipts: [{ allowed: true, verb: 'Read', what: 'jreast.co.jp' }] } }
  if (scene === 'work-running' || scene === 'work-strip') return base
  if (scene === 'work-deep') return { ...base, pages: 14, work: { ...base.work!, line: 'Reading 3 things at once · 14 pages', done: 14, expected: 40, receipts: [] } }
  if (scene === 'report-checked') return { ...base, state: 'done', pages: 14, work: { ...base.work!, receipts: [], done: 14, ended: { tone: 'done', line: 'Looked into it · 14 pages · the report is below', reportHere: true, checked: 'Checked' } } }
  if (scene === 'work-waiting' || scene === 'work-strip-waiting')
    return { ...base, state: 'waiting', waitUrl: 'https://eki-net.com/en/jreast-train-reservation/Top/Index', work: { ...base.work!, line: 'Needs your OK', asking: READ_CARD } }
  if (scene === 'work-done' || scene === 'doc-card')
    return { ...base, state: 'done', pages: 6, work: { ...base.work!, done: 6, ended: { tone: 'done', line: 'Looked into it · 6 pages · the report is below', reportHere: true } } }
  return null
}

const connectSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'Add Linear so you can see my issues', captures: [], app: null },
  {
    id: 'a1',
    role: 'assistant',
    language: 'en',
    tools: [],
    text: 'Here is the connection for Linear. Check the address, then press Check and add.\n\n```connection\n{"service":"mcp","name":"Linear","url":"https://mcp.linear.app/mcp","auth":"oauth"}\n```'
  }
]
const notedSample: ChatMessage[] = [
  memorySample[0],
  {
    ...(memorySample[1] as Extract<ChatMessage, { role: 'assistant' }>),
    memories: [
      { memoryId: 1, text: 'Is learning Japanese for a trip to Sendai in the spring, mostly to read menus and train signs', action: 'added' },
      { memoryId: 2, text: 'Mostly works in Excel and Safari', action: 'updated', before: 'Mostly works in Excel' },
      { memoryId: 4, text: 'Has a cat called Mochi', action: 'added', undone: true }
    ]
  }
]

const stepsSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'How do I export this as a PDF and add up column B?', captures: [], app: { name: 'Excel', title: 'Budget.xlsx' } },
  {
    id: 'a1',
    role: 'assistant',
    tools: [],
    text: 'Here’s how. Press a button and Otty does that step for you.',
    steps: {
      title: 'Add up and export',
      ...(scene === 'steps-knowhow' ? { from: { kind: 'knowhow' as const, app: 'Excel', version: '16.89', now: '16.92' } } : {}),
      app: { name: 'Excel', bundleId: 'com.microsoft.Excel' },
      steps: [
        { text: 'Click the empty cell under column B', done: true },
        // D-94: `steps-show` gives a step a target, so its card has Show me.
        // `steps-guide` has two, and Otty is guiding.
        ...(scene === 'steps-show' || scene === 'steps-guide' || scene === 'steps-snip' ? [{ text: 'Turn on Wrap Text', target: { label: 'Wrap Text', role: 'button' as const, near: 'Home tab' } }] : []),
        { text: 'Paste the formula', action: { kind: 'paste', text: '=SUM(B:B)', mode: 'replace' } },
        { text: 'Export the sheet', ...(scene === 'steps-guide' ? { target: { label: 'PDF…', menu: ['File', 'Export To', 'PDF…'] } } : {}), action: { kind: 'menu', path: ['File', 'Export To', 'PDF…'] } },
        { text: 'Take a screenshot of the result', action: { kind: 'keys', combo: '⌘⇧4' } },
        { text: 'Delete the old copy', risky: true, action: { kind: 'menu', path: ['File', 'Delete'] } },
        { text: 'Check the privacy settings', action: { kind: 'open', target: 'x-apple.systempreferences:com.apple.preference.security' }, manual: true, note: 'Otty couldn’t find that menu.' }
      ]
    }
  }
]

// D-123: a routine being played.
const routineSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: t('Do my routine: {title}', { title: 'Send this month’s invoice' }), captures: [], app: null },
  {
    id: 'a1',
    role: 'assistant',
    tools: [],
    text: t('Here are the steps you kept.'),
    steps: routineCard({
      id: 'r1',
      title: 'Send this month’s invoice',
      app: 'Pages',
      steps: [
        { text: t('Choose {path}', { path: 'File › Export To › PDF…' }), target: { label: 'PDF…', menu: ['File', 'Export To', 'PDF…'] } },
        { text: t('Type in “{name}”', { name: 'Save As' }), target: { label: 'Save As', role: 'field' }, you: true },
        { text: t('Click “{name}”', { name: 'Export' }), target: { label: 'Export', role: 'button' } }
      ]
    })
  }
]
routineSample[1] = { ...routineSample[1], steps: { ...(routineSample[1] as Extract<ChatMessage, { role: 'assistant' }>).steps!, steps: (routineSample[1] as Extract<ChatMessage, { role: 'assistant' }>).steps!.steps.map((s, i) => (i === 0 ? { ...s, done: true } : s)) } } as ChatMessage

// D-115: words that joined an answer under way, and a guide re-planned by one.
const joinedSample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'Plan me a day in Rome', captures: [], app: null },
  { id: 'u2', role: 'user', text: 'Actually make it Milan, and skip the museums', captures: [], app: null, joined: true },
  { id: 'a1', role: 'assistant', tools: [], text: 'Here’s a gentle day in Rome.\n\nSwitching to Milan: start at the Duomo roof, then walk through the Galleria.' }
]
const replannedSample: ChatMessage[] = [
  stepsSample[0],
  {
    ...stepsSample[1],
    ...(stepsSample[1].role === 'assistant' && stepsSample[1].steps
      ? { steps: { ...stepsSample[1].steps, steps: [stepsSample[1].steps.steps[0], { text: 'Switch to the second Excel window' }, { text: 'Export that sheet', action: { kind: 'menu' as const, path: ['File', 'Export To', 'PDF…'] } }] } }
      : {})
  },
  { id: 'u2', role: 'user', text: 'No, the other window', captures: [], app: null, joined: true },
  { id: 'a2', role: 'assistant', tools: [], text: 'Got it. I’ve changed the steps that are left.' }
]

const ago = (m: number) => Date.now() - m * 60_000
const job = (id: string, title: string, over: Partial<Job>): Job => ({ id, title, brief: '', status: 'done', seedUrls: [], denied: [], language: 'en', rounds: 3, lookups: 6, workedMs: 0, partial: false, createdAt: ago(240), updatedAt: ago(120), sourceThread: '1', ...over })
const jobSample: Job[] = [
  job('j1', 'Cheapest way from Hong Kong to Tokyo', { lookups: 12, partial: true, resultThread: '1', updatedAt: ago(95) }),
  job('j2', 'Compare three laptops', { status: 'waiting', lookups: 4, waitUrl: 'https://reviews.example/laptops?id=42', updatedAt: ago(6) }),
  job('j3', 'Best rail passes', { status: 'paused', lookups: 7, error: 'This has been sitting a while. Keep going?', updatedAt: ago(1500) }),
  job('j5', 'Hotels near Ueno', { status: 'queued', lookups: 0, updatedAt: ago(1) }),
  job('j6', 'Tokyo rail pass price', { status: 'scheduled', lookups: 0, dueAt: Date.now() + 14 * 3.6e6, createdAt: ago(300) }),
  job('j8', 'Rail pass price', { status: 'scheduled', lookups: 0, dueAt: Date.now() + 3 * 864e5, repeat: { every: 'week', day: 1 }, createdAt: ago(2900) }),
  job('j9', 'Ferry times to Lantau', { status: 'failed', lookups: 2, error: 'Otty lost its connection. It’ll carry on when you press Keep going.', updatedAt: ago(40) }),
  job('j7', 'Flight prices to Osaka', { ranLate: true, dueAt: ago(240), resultThread: '1', updatedAt: ago(4000) })
]
const running = job('j4', 'Visa rules for Japan', { status: 'working', lookups: 2, note: 'only official government sites' })

const changeSample: ActionRow[] = [
  { id: 4, at: ago(3), tool: 'create_reminder', summary: 'Reminder added: Call mum — 17 Nov 2026, 5:00 PM', status: 'done', undo: 'reminder', ref: 'R1', chatId: '1' },
  { id: 3, at: ago(20), tool: 'remember', summary: 'Noted: Is learning Spanish', status: 'done', undo: 'memory', ref: '1', undoneAt: ago(10), chatId: '2' },
  { id: 5, at: ago(25), tool: 'remember', summary: 'Noted: Prefers trains to planes', status: 'done', undo: 'memory', ref: '6', chatId: '2' },
  { id: 2, at: ago(55), tool: 'step:click', summary: 'Step: Click Table › Freeze Header Rows', status: 'done', undo: 'none', chatId: '1' },
  { id: 1, at: ago(90), tool: 'open_url', summary: 'Opened https://en.wikipedia.org/wiki/Otter', status: 'denied', undo: 'none', chatId: '3' }
]

const sentSample: SentItem[] = [
  { id: 9, at: ago(2), kind: 'question', service: 'DeepSeek', host: 'api.deepseek.com', local: false, chatId: '1', what: 'Budget.csv · 1 key hidden', count: 2 },
  { id: 8, at: ago(2), kind: 'search', service: 'DeepSeek', host: 'api.deepseek.com', local: false, chatId: '1', what: 'rail pass prices 2026', count: 1 },
  { id: 7, at: ago(3), kind: 'page', service: 'jrailpass.com', host: 'jrailpass.com', local: false, chatId: '1', what: 'https://jrailpass.com/prices', count: 1 },
  { id: 6, at: ago(4), kind: 'title', service: 'DeepSeek', host: 'api.deepseek.com', local: false, chatId: '1', what: '', count: 1 },
  { id: 5, at: ago(30), kind: 'explain', service: 'DeepSeek', host: 'api.deepseek.com', local: false, what: 'rate limiting', count: 1 },
  { id: 4, at: ago(90), kind: 'job', service: 'DeepSeek', host: 'api.deepseek.com', local: false, chatId: '2', group: 'j1', what: 'Cheapest way from Hong Kong to Tokyo', count: 9 },
  { id: 3, at: ago(200), kind: 'search', service: 'Wikipedia and DuckDuckGo', host: 'wikipedia.org', local: false, chatId: '2', what: 'sea otter', count: 1 },
  { id: 2, at: ago(1500), kind: 'question', service: 'the model on this Mac', host: 'localhost:11434', local: true, chatId: '3', what: '1 highlight', count: 1 },
  { id: 1, at: ago(3000), kind: 'check', service: 'DeepSeek', host: 'api.deepseek.com', local: false, what: 'a test message', count: 1 }
]

/** What main would read for the Logbook (D-63); the real `logbook()` words it, so the preview shows main's own words. */
function logSources(): LogSources {
  const empty = scene === 'logbook-empty' || scene === 'home-quiet' || scene === 'home-first'
  const live = scene === 'logbook-running' || scene === 'logbook-paused' || scene === 'home-running' || scene === 'home-paused'
  return {
    now: Date.now(),
    jobs: empty ? [] : live ? [...jobSample, running, { ...running, id: 'j10', title: 'Ryokan near Kyoto station', lookups: 5, note: undefined }] : jobSample,
    // D-100: a look-up split into parts.
    parts: [
      job('j2a', 'Battery life in reviews', { status: 'done', parentId: 'j2' }),
      job('j2b', 'Prices in Singapore this week', { status: 'waiting', parentId: 'j2' }),
      job('j2c', 'Repairability', { status: 'working', parentId: 'j2' })
    ],
    held: scene === 'logbook-paused' || scene === 'home-paused',
    pausedUntil: scene === 'logbook-paused' || scene === 'home-paused' ? Date.now() + 3 * 3.6e6 : null,
    overCap: false,
    sent: empty ? [] : sentSample,
    changes: empty ? [] : changeSample,
    chats: new Map(saved.map((t) => [t.id, t.title])),
    cards: empty ? [] : [{ threadId: '1', heading: 'Add this to Reminders?' }]
  }
}

let memories: Memory[] = [
  { id: 1, text: 'Is learning Spanish', kind: 'goal', origin: 'inferred', status: 'active', confidence: 0.8, sourceChatId: '1', createdAt: Date.now() - 3e8, updatedAt: Date.now() - 3e8 },
  { id: 2, text: 'Mostly works in Excel and Safari', kind: 'habit', origin: 'observed', status: 'active', confidence: 1, createdAt: Date.now(), updatedAt: Date.now() },
  { id: 3, text: 'Manager is Sam', kind: 'person', origin: 'told', status: 'active', confidence: 1, sourceChatId: '2', createdAt: Date.now() - 9e8, updatedAt: Date.now() - 9e8 },
  { id: 4, text: 'Prefers short answers', kind: 'preference', origin: 'observed', status: 'paused', confidence: 1, createdAt: Date.now(), updatedAt: Date.now() },
  { id: 5, text: 'Works as a nurse', kind: 'about', origin: 'settings', status: 'active', confidence: 1, createdAt: Date.now(), updatedAt: Date.now() }
]

const sample: ChatMessage[] = [
  { id: 'u1', role: 'user', text: 'Explain this simply', captures: [{ id: 'c1', context: highlighted, app }], app: null, language: 'en' },
  {
    id: 'a1',
    role: 'assistant',
    language: 'en',
    tools: [{ callId: 't1', label: 'Searched “HTTP 429”', icon: 'search', status: 'done' }],
    text: `This means the website will **slow you down** if you ask it for too much, too fast.

1. Your plan allows a certain number of requests each minute.
2. Go over that, and you hit [rate limiting](#explain): the site pauses you for a bit.
3. While paused, it answers with [HTTP 429](#explain), which just means "too many requests, try again soon".

> 💡 **Good to know:** waiting a minute and trying again usually fixes it.`
  },
  { id: 'u2', role: 'user', text: '點樣 upgrade 我嘅 plan？', captures: [], app: null, language: 'zh-HK' },
  {
    id: 'a2',
    role: 'assistant',
    language: 'zh-HK',
    tools: [],
    text: `你可以在網站上直接升級：

1. 按右上角的「Account」（帳戶）。
2. 選「Billing」（帳單）→「Change plan」（更改計劃）。
3. 揀一個較大的[計劃](#explain)，然後按「Confirm」（確認）。`
  }
]

// Saved chats for Recent chats; search runs the real in-memory search over them.
const thread = (id: string, title: string, app: string, age: number, messages: ChatMessage[]): Thread => ({
  id,
  title,
  app,
  createdAt: 0,
  updatedAt: Date.now() - age,
  messages,
  history: []
})
const saved = [
  thread('1', 'Explain this simply “Requests beyond your plan…”', 'Safari', 6e5, sample.slice(0, 2)),
  thread('2', '點樣 upgrade 我嘅 plan？', 'Safari', 864e5, sample.slice(2))
]

const recalledSample: ChatMessage[] = [
  { id: 'r1', role: 'user', text: 'What did I decide about the sofa?', captures: [], app: null },
  {
    id: 'r2',
    role: 'assistant',
    text: 'In “Sofa for the living room” on 12 March, you settled on the grey three-seat linen one, and meant to measure the door first.',
    tools: [
      { callId: 'a', label: 'Looked through your chats', icon: 'search', status: 'done' },
      { callId: 'a-0', label: 'Sofa for the living room · 12 Mar', icon: 'comment', status: 'done', open: { chatId: '1', messageId: 'x' } },
      { callId: 'a-1', label: 'Moving flat: what to buy, what to sell and who to tell before June · 2 May 2025', icon: 'comment', status: 'done', open: { chatId: '2', messageId: 'y' } }
    ]
  }
]

/** Every window part that listens, as the real preload has it: the chat and the health line both do (D-67 found one lost). */
const chatCbs = new Set<(e: ChatEvent) => void>()
const pressed = new Set<string>()
let openCb: ((p: PanelOpenPayload) => void) | null = null
const emit = (e: ChatEvent) => chatCbs.forEach((cb) => cb(e))

// The paperclip "picks" these: a PDF, a picture and one Otty turns away.
const thumb =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="#8c9b6a"/><circle cx="40" cy="20" r="8" fill="#f3dcc2"/></svg>')
const mockFiles: Record<string, AttachResult> = {
  f1: { ok: true, file: { id: 'f1', name: 'Tenancy agreement 2026.pdf', kind: 'pdf', pages: 12 } },
  f2: { ok: true, file: { id: 'f2', name: 'IMG_0042.HEIC', kind: 'image', thumb } },
  f3: { ok: false, message: 'Otty can’t read this kind of file yet. Try a PDF, a Word document, a picture, a text file or code.' },
  f4: { ok: true, file: { id: 'f4', name: 'average.py', kind: 'code', lang: 'Python', lines: 13 } },
  f5: { ok: true, file: { id: 'f5', name: '.env', kind: 'code', lang: 'Settings', lines: 4, hidden: 2 } },
  // D-117, the `files` scene: a workbook, a deck, a scan still being read (g3 never finishes) and a locked file.
  g1: { ok: true, file: { id: 'g1', name: 'Club budget 2026.xlsx', kind: 'xlsx', sheets: 3 } },
  g2: { ok: true, file: { id: 'g2', name: 'Sea otters, a very long talk title for the spring term.pptx', kind: 'pptx', slides: 24 } },
  g4: { ok: false, message: 'This workbook has a password, so Otty can’t open it.' }
}
const names: Record<string, string> = { f1: 'Tenancy agreement 2026.pdf', f2: 'IMG_0042.HEIC', f3: 'Budget.numbers', f4: 'average.py', f5: '.env' }

function fakeAnswer(text: string, captures: Capture[], language: AnswerLanguage = 'en', fileIds: string[] = []) {
  const id = String(Math.random())
  const files = fileIds.flatMap((f) => {
    const r = mockFiles[f]
    if (!r?.ok) return []
    const { thumb: _thumb, ...file } = r.file
    return [f === 'f1' ? { ...file, note: 'Otty read the first 40 of 120 pages.' } : r.file] as FileAttachment[]
  })
  emit({ type: 'user', id: id + 'u', text, captures, app: null, language, ...(files.length ? { files } : {}) })
  setTimeout(() => emit({ type: 'start', id, language }), 300)
  const words = (
    language === 'zh-HK'
      ? '當然！ 這是 一個 簡短 的 答案， 讓你 看看 串流 的 效果。'
      : 'Sure! Here is a short, friendly answer so you can see how streaming looks in the panel.'
  ).split(' ')
  words.forEach((w, i) => setTimeout(() => emit({ type: 'delta', id, text: (i ? ' ' : '') + w }), 600 + i * 60))
  setTimeout(() => emit({ type: 'done', id }), 700 + words.length * 60)
}

const noop = async () => {}
const trayed = { panel: false, quick: false }
// A scene's clicks happen once, however often a view subscribes (React's strict mode subscribes twice).
const once = { tone: false, menu: false, meaning: false }
// Main tells every window when settings change (`tellSettings`); the mock does the same so Pause shows its new state.
const settingsSeen = new Set<(s: typeof settings) => void>()
// D-118: documents, on the real store, so the page behaves as the app's does.
const docListeners = new Set<(e: { id: string }) => void>()
const docs = new DocStore(new MemoryDocs(), (id) => setTimeout(() => docListeners.forEach((cb) => cb({ id })), 0))
const BRIEF =
  '# Otter Week brief\n\n## The short of it\n\nWe are running a week of **talks and river walks** in March, to get more people who live nearby to care about the water. It needs three volunteers, a small budget and a room for two evenings.\n\n## Plan\n\n- [x] Book the community hall\n- [ ] Ask the school about posters\n- [ ] Print 200 leaflets\n\n| Day | What | Who |\n|---|---|---|\n| Mon | Opening talk | Mei |\n| Sat | River walk | Sam |\n\n> Bring boots. The bank is muddy until April.\n\n### Budget\n\nAbout $400, mostly printing. See the [last report](https://example.org/report).'
const briefId = scene.startsWith('doc') || scene === 'pouch' ? docs.create({ kind: 'doc', title: scene === 'doc-empty' ? '' : 'Otter Week brief', content: scene === 'doc-empty' ? '' : BRIEF, madeBy: 'otty', ...(scene === 'doc-ask' || scene === 'doc-made' ? { chatId: 'c1' } : {}) })!.id : ''
const SHORTER = BRIEF.replace('We are running a week of **talks and river walks** in March, to get more people who live nearby to care about the water. It needs three volunteers, a small budget and a room for two evenings.', 'A week of talks and river walks in March, so neighbours care about the water.')
  .replace('\n\n## Plan', '\n\nIt needs three volunteers and about $400.\n\n## Plan')
  .replace('\n\n> Bring boots. The bank is muddy until April.', '')
if (scene === 'doc-changes' || scene === 'doc-made') docs.propose(briefId, SHORTER, 'made the intro shorter')
if (scene === 'doc-versions') {
  docs.save(briefId, `${BRIEF}\n\nAsk Sam about tea.`, 1, true)
  docs.accept(briefId, docs.propose(briefId, SHORTER, 'made the intro shorter')!)
}
// D-118b: a deck, `deck*` scenes.
const EDIT_DECK = {
  theme: scene === 'deck-compact' ? 'water' : 'paper',
  slides: [
    { id: 's1', layout: 'title', title: 'Otter Week', sub: 'Talks and river walks in March' },
    { id: 's2', layout: 'bullets', title: 'What we need', body: ['**Three** volunteers', 'A room for two evenings', '  The community hall is free', 'About $400, mostly printing'], notes: 'Ask who can help.' },
    { id: 's3', layout: 'chart', title: 'Visitors by month', chart: { type: 'bar', labels: ['Jan', 'Feb', 'Mar', 'Apr'], series: [{ name: 'Visitors', values: [120, 180, 260, 210] }] } },
    { id: 's4', layout: 'table', title: 'The week', table: { columns: ['Day', 'What', 'Who'], rows: [['Mon', 'Opening talk', 'Mei'], ['Sat', 'River walk', 'Sam']] } },
    { id: 's5', layout: 'two', title: '帶甚麼', left: ['水靴', '雨衣'], right: ['水壺', '小吃'] },
    { id: 's6', layout: 'quote', title: '', body: ['Bring boots. The bank is muddy until April.'], sub: 'Sam' }
  ]
}
const deckId = scene.startsWith('deck') ? docs.create({ kind: 'slides', title: 'Otter Week', content: JSON.stringify(EDIT_DECK), madeBy: 'otty', ...(scene === 'deck-ask' ? { chatId: 'c1' } : {}) })!.id : ''
if (scene === 'deck-changes') {
  const [a, b, c, d, e] = EDIT_DECK.slides
  docs.propose(deckId, JSON.stringify({ ...EDIT_DECK, slides: [a, { ...b, body: ['**Four** volunteers', 'A room for two evenings', '  The community hall is free'] }, d, c, { id: 's7', layout: 'section', title: 'Thank you', sub: 'Questions welcome' }, e] }), 'added a closing slide')
}
// D-118c: a club's budget, with words in Chinese too; `sheet-errors` breaks it on purpose.
const budget = (rows: [string, unknown, unknown?][]) =>
  JSON.stringify({ sheets: [{ name: 'Budget', frozen: 1, widths: { A: 180 }, cells: Object.fromEntries(rows.flatMap((r, i) => r.map((v, c) => [`${'ABC'[c]}${i + 1}`, typeof v === 'string' && v.startsWith('=') ? { f: v, fmt: 'money' } : typeof v === 'number' ? { v, fmt: 'money' } : { v, ...(i ? {} : { b: true }) }]))) }, { name: 'Volunteers', cells: { A1: { v: 'Mei' } } }] })
const BUDGET: [string, unknown, unknown?][] = [['Item', 'Cost', 'With tax'], ['Hall, two evenings', 240, '=B2*1.1'], ['Leaflets 傳單', 85, '=B3*1.1'], ['Tea and biscuits', 42.5, '=B4*1.1'], ['River walk insurance', 60, '=B5*1.1'], ['Total', '=SUM(B2:B5)', '=SUM(C2:C5)']]
const SHEET = scene === 'sheet-errors' ? budget([['Item', 'Cost', 'Share'], ['Hall', 240, '=B2/0'], ['Leaflets', 'about 80', '=B3*2'], ['Tea', 40, '=VLOOKUP("x",A2:B3,2,FALSE)'], ['Total', '=SUM(B2:B9)+B5', '=CUBEVALUE("x")']]) : budget(BUDGET)
const sheetId = scene.startsWith('sheet') || scene === 'pouch' ? docs.create({ kind: 'sheet', title: 'Otter Week budget 預算', content: SHEET, madeBy: 'otty', ...(scene === 'sheet-ask' ? { chatId: 'c1' } : {}) })!.id : ''
if (scene === 'sheet-changes') {
  const next = JSON.parse(SHEET)
  Object.assign(next.sheets[0].cells, { B2: { v: 200, fmt: 'money' }, A7: { v: 'Posters' }, B7: { v: 4321, fmt: 'money', x: true }, C7: { f: '=B7*1.1', fmt: 'money' } })
  docs.propose(sheetId, JSON.stringify(next), 'added posters')
}
const docChatMessages = (): ChatMessage[] => [
  { id: 'q1', role: 'user', text: scene === 'doc-made' ? 'Make the intro shorter' : 'Is the intro too long?', captures: [], app: null },
  {
    id: 'a1',
    role: 'assistant',
    tools: [],
    text: scene === 'doc-made' ? 'I made it shorter. Keep what you like.' : 'A little. The first paragraph says the same thing twice. Want me to tighten it?',
    ...(scene === 'doc-made' ? { docs: [{ id: briefId, title: 'Otter Week brief', kind: 'doc' as const, proposal: docs.proposal(briefId)!.n }] } : {})
  }
]

/** D-55: two features, as main would list and draw them. */
const featureList: FeatureSummary[] = [
  { id: 'pom', name: 'Pomodoro', icon: 'stopwatch', about: 'Focus for 25 minutes, then rest.', uses: ['timer', 'notify', 'home'], version: 2, state: scene === 'feature-broken' ? 'broken' : scene === 'feature-card' ? 'draft' : 'on', versions: [{ n: 1, asked: 'Make me a pomodoro timer', at: Date.now() - 86_400_000 }, { n: 2, asked: 'Make it show how many I did', at: Date.now() - 3_600_000 }], notified: 4, asked: 0 },
  { id: 'hab', name: '每日習慣', icon: 'leaf', about: '每天打勾。', uses: ['storage'], version: 1, state: 'on', versions: [{ n: 1, asked: '幫我做一個習慣追蹤器', at: Date.now() - 172_800_000 }], notified: 0, asked: 0 }
]
function featureTree(id: string): FeaturePageView {
  if (id === 'hab')
    return {
      tree: {
        type: 'stack',
        children: [
          { type: 'list', items: [{ title: '閱讀', sub: '5 天', checked: true, event: 'tick', value: 0 }, { title: 'Stretch for ten minutes before bed, even on the long days', sub: '2 days', checked: false, event: 'tick', value: 1 }] },
          { type: 'field', label: 'New habit', value: '', event: 'add', kind: 'text' }
        ]
      }
    }
  return {
    tree: {
      type: 'stack',
      align: 'center',
      children: [
        { type: 'ring', value: 0.72, label: '18:00' },
        { type: 'row', align: 'center', children: [{ type: 'button', label: 'Start', event: 'start', tone: 'primary' }, { type: 'button', label: 'Reset', event: 'reset', tone: 'quiet' }] },
        { type: 'choice', label: 'Length', value: '25', event: 'len', options: [{ label: '15 min', value: '15' }, { label: '25 min', value: '25' }, { label: '50 min', value: '50' }] },
        { type: 'row', align: 'center', children: [{ type: 'number', value: '3', label: 'done today' }, { type: 'number', value: '12', label: 'this week' }] },
        { type: 'chart', chart: 'bar', title: 'This week', labels: ['Mon', 'Tue', 'Wed'], series: [4, 5, 3] }
      ]
    }
  }
}

const practised = new Set<() => void>()

const api: OttyApi = {
  features: async () => (scene.includes('feature') ? featureList : []),
  featureView: async (id) => featureTree(id),
  featureEvent: async (id) => featureTree(id),
  changeFeature: async () => featureList,
  featureWidgets: async () => (scene === 'home-feature' ? [{ id: 'pom', name: 'Pomodoro', icon: 'stopwatch', tree: { type: 'stack', children: [{ type: 'text', role: 'body', text: '3 done today' }] } }] : []),
  onFeaturesChanged: () => () => {},
  listDocs: async () => docs.list(),
  getDoc: async (id) => docs.get(id) ?? null,
  saveDoc: async (id, body, base, done) => docs.save(id, body, base, done) ?? null,
  decideDoc: async (id, n, ids, keep) => (ids.length || keep ? docs.decide(id, n, ids, keep) : docs.reject(id, n)),
  docVersions: async (id) => docs.versions(id),
  docVersion: async (id, n) => docs.version(id, n) ?? null,
  restoreDoc: async (id, n) => docs.restore(id, n),
  renameDoc: async (id, title) => docs.rename(id, title),
  createDoc: async (kind) => docs.create({ kind, title: '', content: kind === 'slides' ? emptyDeck() : '', madeBy: 'user' })!.id,
  sheetFromFile: async () => ({ id: sheetId || docs.create({ kind: 'sheet', title: 'budget', content: budget(BUDGET), madeBy: 'user' })!.id }),
  removeDoc: async (id) => docs.remove(id),
  undoRemoveDoc: async (id) => docs.undoRemove(id),
  exportDoc: async (_id, how) => (how === 'copy' ? 'copied' : 'saved'),
  revealExport: async () => {},
  docChat: async (_id, create) => (['doc-ask', 'deck-ask', 'sheet-ask'].includes(scene) || create ? 'c1' : null),
  onDocs: (cb) => {
    docListeners.add(cb)
    return () => docListeners.delete(cb)
  },
  getSettings: async () => settings,
  saveSettings: async (u) => {
    const now = { ...Object.assign(settings, u) }
    for (const cb of settingsSeen) cb(now)
    return now
  },
  setDraft: () => {},
  setSetting: async (key, value) => ({ ...Object.assign(settings, { [key]: value }) }),
  backUpData: async () => ({ id: 'saved', folder: 'Documents' }),
  pickBackup: async () => ({ id: 'picked', name: 'Otty backup 2026-11-12.ottybackup' }),
  lookAtBackup: async () => ({ made: new Date('2026-11-12T09:00:00+08:00').getTime(), chats: 214, notes: 36 }),
  restoreBackup: async () => null,
  exportData: async () => ({ id: 'saved', folder: 'Documents' }),
  revealData: async () => {},
  settingsCounts: async () => ({ chats: 142, olderThan: { '30d': 23, '1y': 4, forever: 0 }, notes: 18, pebbles: scene === 'pouch-empty' ? 0 : POUCH_SAMPLE.length }),
  testConnection: async () =>
    scene.startsWith('onboarding-key-error')
      ? { ok: false, message: t('That key doesn’t look right. Check that you copied all of it.') }
      : { ok: true, message: 'Connected to deepseek-flash. Otty is ready to help.' },
  copiedKey: async () => (/^onboarding-key-(found|error)/.test(scene) ? 'sk-0123456789abcdef0123456789abcdef' : null),
  getPermissions: async () => ({ platform: 'darwin', accessibility: !scene.startsWith('onboarding-permission'), screen: scene === 'near' || scene === 'cap' }),
  openPermissionSettings: noop,
  relaunch: noop,
  // D-79: the feedback text as it would be copied; the log's lines come after the diagnostics, only when ticked.
  feedbackPreview: async (note, withLog) => ({
    text: withLog ? `${note}\n\n— Diagnostics —\nOtty 0.5.0 · macOS 26.1 · arm64\n\n— Log, last 24 hours —\n2026-11-18T09:00:00.000Z info Otty 0.5.0 started` : note,
    email: null
  }),
  sendFeedback: async (note) => {
    ;(window as any).__copied = note
    return { mailed: false }
  },
  openLogFolder: noop,
  // D-80: a free shortcut for a taken one (the sample's taken key is Command+Alt+Shift+Space, so this is free).
  suggestHotkey: async () => 'Alt+Shift+A',
  getDiagnostics: async () =>
    'Otty 0.5.0 · macOS 26.1 · arm64\nInstalled app: yes · in Applications: yes\nService: DeepSeek · model deepseek-flash · web deepseek\nAccessibility: yes · Screen Recording: yes · paused: no\n\nLast 2 log lines:\n2026-11-18T09:00:00.000Z info Otty 0.5.0 started\n2026-11-18T09:12:04.120Z warn Refused chat:send: argument 2 doesn’t fit',
  folders: async () => [
    { id: 'f1', name: 'Downloads', where: '~', change: true },
    { id: 'f2', name: 'Semester 2 notes and past papers', where: '~/Documents/University/2026', change: false }
  ],
  pickFolder: async () => ({ message: undefined }),
  setFolderChange: async () => [],
  removeFolder: async () => [],
  connections: async () => structuredClone(links),
  connect: async (req: ConnectRequest): Promise<ConnectResult> => {
    if (req.kind === 'mcp') {
      const view: ConnectionView = {
        id: `own-${links.connected.length + 1}`,
        kind: 'mcp',
        label: req.name,
        host: new URL(req.url).host,
        status: 'on',
        reads: `0 of 1 tools on · ${new URL(req.url).host}`,
        privacy: PRIVACY,
        tools: [{ name: 'search_issues', title: '', description: 'Finds issues by words.', on: false, readOnly: true, changed: false }]
      }
      links = { ...links, connected: [...links.connected, view] }
      return { ok: true, message: 'Added. Turn on the tools you want Otty to use.', view }
    }
    const view: ConnectionView = { id: req.kind, kind: req.kind, label: BUILT[req.kind].label, host: req.kind === 'canvas' ? 'canvas.nus.edu.sg' : '', status: 'on', reads: BUILT[req.kind].reads, privacy: PRIVACY, tools: [] }
    links = { ...links, connected: [...links.connected, view], offers: links.offers.filter((o) => o.kind !== req.kind) }
    return { ok: true, message: `${view.label} is connected.`, view }
  },
  cancelConnect: async () => {},
  setConnectionTool: async (id, tool, on) => {
    links = { ...links, connected: links.connected.map((c) => (c.id !== id ? c : { ...c, tools: c.tools.map((t) => (t.name === tool ? { ...t, on, changed: false } : t)) })) }
    return { ok: true, message: '' }
  },
  recheckConnection: async () => ({ ok: true, message: 'Still connected.' }),
  signInAgain: async () => ({ ok: true, message: 'Signed in again.' }),
  setConnectionWrites: async (id, on) => {
    links = { ...links, connected: links.connected.map((c) => (c.id !== id ? c : { ...c, writes: on })) }
    return { ok: true, message: '' }
  },
  openReceipt: async () => true,
  removeConnection: async (id) => {
    const gone = links.connected.find((c) => c.id === id)
    const back = gone && gone.kind !== 'mcp' && !links.offers.some((o) => o.kind === gone.kind) ? [...links.offers, offer(gone.kind)] : links.offers
    links = { ...links, connected: links.connected.filter((c) => c.id !== id), offers: back }
    return structuredClone(links)
  },
  getUsage: async () => ({
    days: 30,
    questions: 142,
    tokens: 1_840_000,
    searches: 37,
    pages: 21,
    jobs: 4,
    month: { questions: scene === 'cap' ? 312 : scene === 'near' ? 250 : 96, tokens: 1_200_000 },
    service: 'DeepSeek',
    usageUrl: 'https://platform.deepseek.com/usage',
    ...(settings.monthlyCap ? { cap: { ...settings.monthlyCap, used: scene === 'cap' ? 312 : scene === 'near' ? 250 : 96, over: scene === 'cap' } } : {})
  }),
  sendMessage: async (text, captures, opts) => fakeAnswer(text, captures, opts?.language, opts?.files),
  stop: noop,
  resetChat: async () => emit({ type: 'reset' }),
  listChats: async () => saved.map(({ id, title, app, updatedAt }, i) => ({ id, title, app, updatedAt, ...(i === 1 && scene === 'history' ? { draft: 'and what about the weekend fares?' } : {}) })),
  openChat: async (id, focusMessageId) => {
    const t = saved.find((c) => c.id === id)
    if (t) emit({ type: 'load', messages: t.messages, focusMessageId })
  },
  searchChats: async (q) => searchThreads(saved, q),
  searchMeaning: async () =>
    scene === 'history-meaning'
      ? [
          { chatId: 'm1', title: 'Cheap flights to Japan', updatedAt: Date.now() - 90 * 864e5, snippet: { text: 'Budget airline tickets to Osaka are lowest if you fly midweek and book about two months ahead, outside Golden Week.', ranges: [] } },
          { chatId: 'm2', title: '沖繩行程：機票、酒店同租車，仲有每日要去邊度玩嘅詳細計劃', app: 'Safari', updatedAt: Date.now() - 400 * 864e5, snippet: { text: '平機票通常喺星期二、三出發最抵。', ranges: [] } }
        ]
      : [],
  deleteChat: noop,
  clearChats: noop,
  respondConfirm: noop,
  removeGrant: noop,
  runStep: async (answerId, index) => {
    const answer = stepsSample[1] as Extract<ChatMessage, { role: 'assistant' }>
    answer.steps!.steps[index].done = true
    emit({ type: 'steps', id: answerId, card: structuredClone(answer.steps!) })
  },
  tickStep: async (answerId, index, done) => {
    const answer = stepsSample[1] as Extract<ChatMessage, { role: 'assistant' }>
    answer.steps!.steps[index].done = done
    emit({ type: 'steps', id: answerId, card: structuredClone(answer.steps!) })
  },
  checkStep: noop,
  stuckOnStep: noop,
  listActivity: async () => { const w = workItem(); return w ? [w] : [] },
  stopActivity: noop,
  answerActivity: noop,
  resumeActivity: noop,
  retryActivity: noop,
  openActivity: noop,
  openWork: noop,
  seenActivity: noop,
  logbook: async (v, search) => logbook(logSources(), v, search),
  logbookEntry: async (id) => entryDetails(logSources(), id),
  why: async (kind) =>
    kind === 'memory'
      ? [
          { line: 'Noted “Is learning Spanish”', at: ago(3000), when: '12 Nov, 14:02' },
          { line: 'Otty read duolingo.com', at: ago(3000), when: '12 Nov, 14:02' },
          { line: 'You asked in “Planning a trip to Seville in the spring”', at: ago(3000), when: '12 Nov, 14:02', open: { chatId: '1', messageId: 'u1' } }
        ]
      : [
          { line: 'Added “Ferry to Naoshima” to the calendar', at: ago(3), when: '14:03', open: { entry: 'act:4' } },
          { line: 'You pressed Add it', at: ago(3), when: '14:03' },
          { line: 'Otty looked at your calendar', at: ago(3), when: '14:02' },
          { line: 'You asked in “Trip to Kyoto”', at: ago(3), when: '14:02', open: { chatId: '1', messageId: 'u1' } }
        ],
  planUndo: async (_kind, _id, keep) => ({
    title: 'Rewind today',
    cannot: [
      { id: 'act:2', label: 'Step: Click Table › Freeze Header Rows', at: ago(55) },
      { id: 'act:6', label: 'Copied text', at: ago(60) }
    ],
    undo: [
      { id: 'act:4', label: 'Reminder added: Call mum — 17 Nov 2026, 5:00 PM', at: ago(3) },
      { id: 'act:7', label: 'Added “Ferry to Naoshima” to the calendar: Saturday 21 November, 9:15 to 10:00', at: ago(30) }
    ],
    built: keep.includes('mem:6') ? [] : [{ id: 'act:8', label: 'Added “Book a rail pass” to the calendar', at: ago(20) }],
    learned: [
      { id: 'mem:6', label: '“Prefers trains to planes”', at: ago(25), memoryId: 6 },
      { id: 'mem:1', label: '“Is learning Spanish”', at: ago(40), memoryId: 1 }
    ],
    changed: [{ id: 'act:9', label: 'Added “Dinner with Mei” to the calendar', at: ago(80) }]
  }),
  runUndo: async () => ({ line: 'Undid 5 things.', failed: 'Couldn’t undo: Reminder added: Call mum' }),
  // D-73: the Calendar, in memory. `calendar-empty` has nothing in the week; `calendar-note` has a connection that couldn't be read;
  // `calendar-loading` (and `-list`) is still reading one, so the skeleton stays (D-89).
  calendarRange: async (from, to) => {
    if (scene.startsWith('calendar-loading')) return new Promise<never>(() => {})
    if (scene === 'calendar-empty') return { items: [] }
    const items = calStore.filter((i) => i.start < to && i.end > from).map((i) => structuredClone(i))
    return scene === 'calendar-note' ? { items, note: GOOGLE_NOTE } : { items }
  },
  saveEvent: async (f) => {
    const item: CalendarItem = { id: f.id ?? `n${calStore.length + 1}`, title: f.title, start: f.start, end: f.end, allDay: f.allDay, notes: f.notes, madeBy: 'you', source: 'Otty', readOnly: false }
    calStore = [...calStore.filter((i) => i.id !== item.id), item]
    return structuredClone(item)
  },
  removeEvent: async (id) => {
    calStore = calStore.filter((i) => i.id !== id)
    return true
  },
  // D-77: the Pouch, in memory. `pouch-empty` has nothing kept.
  pouch: async () => (scene === 'pouch-empty' ? [] : pouchView()),
  setShelf: async (answerId, index, shelf) => {
    pouchStore = pouchStore.map((i) => (i.answerId === answerId && i.index === index ? { ...i, shelf: shelf ?? undefined } : i))
    return pouchView()
  },
  putBack: async (answerId, index) => {
    lastDropped = pouchStore.find((i) => i.answerId === answerId && i.index === index) ?? null
    pouchStore = pouchStore.filter((i) => !(i.answerId === answerId && i.index === index))
    return true
  },
  undoPutBack: async () => {
    if (lastDropped) pouchStore = [...pouchStore, lastDropped]
    lastDropped = null
    return true
  },
  checkKept: async (answerId, index, step, on) => {
    pouchStore = pouchStore.map((i) => (i.answerId === answerId && i.index === index ? { ...i, state: step < 0 ? undefined : Array.from({ length: Math.max(step + 1, i.state?.length ?? 0) }, (_, k) => (k === step ? on : i.state?.[k] === true)) } : i))
    return pouchView()
  },
  doKept: async () => ({ chatId: 'c1', answerId: 'a1' }),
  searchPouch: async (query) => pouchStore.filter((i) => i.code.toLowerCase().includes(query.trim().toLowerCase())).map((i) => `${i.answerId}:${i.index}`),
  prepareKept: async () => true,
  dragKept: () => {},
  saveKept: async () => 'saved',
  askKept: async () => ({ id: 'kept', name: 'Rainfall by month' }),
  refreshKept: async () => ({ items: pouchView() }),
  takeFresh: async (answerId, index, use) => {
    pouchStore = pouchStore.map((i) => (i.answerId === answerId && i.index === index && i.refresh?.fresh ? { ...i, code: use ? i.refresh.fresh.code : i.code, refresh: {} } : i))
    return pouchView()
  },
  forgetPouch: async () => {
    pouchStore = []
  },
  // D-105: the next thing and what's due; `home-due-failed` has a source that couldn't be read.
  careLately: async () => [
    { id: 2, title: '“Dentist” and “Team lunch” are both at 1:00 PM tomorrow.', answer: 'You said yes', because: ['Two things on your calendar overlap tomorrow'] },
    { id: 1, title: 'A stretch? You’ve been at it since 2:00 PM.', answer: 'Not now', because: ['Three hours at your Mac without a ten minute break'] }
  ],
  careLess: async () => [],
  readyList: async () =>
    scene.startsWith('home-ready')
      ? [
          { id: 'brief:r3', kind: 'brief' as const, line: 'Brief for 10:30, Acme kick-off', action: 'Open' },
          { id: 'reply:m1', kind: 'reply' as const, line: 'Reply to Mei Chan, drafted', action: 'See it' },
          { id: 'clash:c1', kind: 'clash' as const, line: 'Two things at 15:00 on Thu', action: 'Sort it out' }
        ]
      : [],
  readyOpen: async (id: string) =>
    scene === 'home-ready-changed'
      ? { id, kind: 'brief' as const, changed: 'The meeting moved to 11:30 since. Update the brief?', refresh: 'Update the brief' }
      : id.startsWith('brief')
        ? { id, kind: 'brief' as const, chatId: 'c1', lines: [{ text: '10:30 · Room 2 · 3 other people', source: 'calendar' as const }, { text: 'Due: “Send the budget”', source: 'reminders' as const }, { text: 'Unread from Mei Chan: “Acme timeline”', source: 'mail' as const }, { text: 'Bring the revised timeline, and ask who signs off.', source: 'otty' as const }] }
        : { id, kind: 'reply' as const, card: { kind: 'write' as const, icon: 'envelope-plus', title: 'Save this draft in Gmail?', yes: 'Save the draft', no: 'Not now', verb: 'It’s in your Drafts', item: 'Re: Friday', rows: [{ label: 'To', value: 'mei@example.com' }, { label: 'Subject', value: 'Re: Friday' }], body: 'Hi Mei,\n\nFriday works for me. See you then.', mail: 'gmail' as const } },
  readyAct: async () => null,
  homeDay: async () =>
    scene.startsWith('home-due')
      ? {
          next: { title: 'Stand-up with the reading group', time: '10:30', at: Date.now() + 20 * 60_000 },
          due: [
            { title: 'Library books', when: 'late since Mon', source: 'reminders' },
            { title: 'Essay on kelp forests, final draft with sources and figures', when: 'today', source: 'canvas' },
            { title: 'Compare three laptops', when: 'today', source: 'otty' },
            ...(scene === 'home-due' ? [{ title: 'Problem set 4', when: 'Fri 23:59', source: 'canvas' as const }, { title: 'Call the bank', when: 'today', source: 'reminders' as const }] : [])
          ],
          more: scene === 'home-due' ? 3 : 0,
          failed: scene === 'home-due-failed' ? ['Couldn’t read Canvas just now'] : []
        }
      : { due: [], more: 0, failed: [] },
  plans: async () =>
    plansPage({
      ...plansSample(),
      routines: scene === 'plans-empty' ? [] : [{ id: 'r1', title: 'Send this month’s invoice', line: `Pages · ${t('{n} steps', { n: 4 })}` }],
      draft:
        scene === 'teach-review'
          ? {
              title: t('A routine in {app}', { app: 'Pages' }),
              app: 'Pages',
              steps: [
                { text: t('Choose {path}', { path: 'File › Export To › PDF…' }), you: false, locked: false },
                { text: t('Type in “{name}”', { name: 'Save As' }), you: true, locked: true },
                { text: t('Click “{name}”', { name: 'Export' }), you: false, locked: false }
              ]
            }
          : null
    }),
  teachStart: async () => true,
  teachSave: async () => true,
  teachDiscard: async () => {},
  playRoutine: async () => null,
  removeRoutine: async () => {},
  doNextStep: async () => null,
  onBubbleWatching: (cb) => {
    if (scene === 'pool-watching') setTimeout(() => cb(4), 50)
    return () => {}
  },
  newRecipe: async () => true,
  recipeAction: async () => plansPage(plansSample()),
  newGoal: async () => 'go1',
  goalAction: async () => plansPage(plansSample()),
  stepAction: async () => plansPage(plansSample()),
  editCard: async () => true,
  onPlans: () => () => {},
  // D-66: main's own Home words, from the same samples as the Logbook.
  home: async () => home({ ...logSources(), ...(scene === 'home-goals' ? { goals: plansSample().goals } : {}), events: [], remembered: true, webOff: false, service: 'DeepSeek', asked: scene !== 'home-first', ...(scene === 'home-morning' ? { morning: { chatId: 'c1', title: 'Morning note · Thu 3 Dec' } } : {}) }),
  undoChange: async () => true,
  noteJob: async () => true,
  hiddenLines: async () => ['OPENAI_API_KEY=sk-…3456', 'DB_PASSWORD="…"'],
  undoReceipt: async (answerId, at) => {
    const r = (receiptsSample.find((m) => m.id === answerId) as Extract<ChatMessage, { role: 'assistant' }> | undefined)?.receipts?.[at]
    if (r) emit({ type: 'receipt', id: answerId, at, receipt: { ...r, undone: true } })
    return Boolean(r)
  },
  rewindPlan: async () => ({
    undo: [
      { id: 'memory:a1:1', label: 'Forget “Is learning Spanish”' },
      { id: 'reminder:r1', label: 'Remove the reminder “Call mum”' },
      { id: 'job:j1', label: 'Stop looking into “Cheapest way from Hong Kong to Tokyo”' }
    ],
    lasting: ['Opened acme.cloud/pricing']
  }),
  rewind: async (_id, _undo, mode) => (mode === 'edit' ? { text: 'Explain this simply', captures: [{ id: 'c1', context: highlighted, app }], files: [] } : null),
  onActivity: () => () => {},
  onLogbook: () => () => {},
  onSettings: (cb) => (settingsSeen.add(cb), () => void settingsSeen.delete(cb)),
  setChatLearn: async (on) => emit({ type: 'learn', on }),
  listMemories: async () => memories,
  addMemory: async (text) => {
    memories = [{ id: Date.now(), text, kind: 'about', origin: 'settings', status: 'active', confidence: 1, createdAt: Date.now(), updatedAt: Date.now() }, ...memories]
    return memories
  },
  updateMemory: async (id, change) => {
    memories = memories.map((m) => (m.id === id ? { ...m, ...change } : m))
    return memories
  },
  removeMemory: async (id) => {
    memories = memories.filter((m) => m.id !== id)
    return memories
  },
  clearMemories: async () => {
    memories = []
  },
  undoMemory: async (answerId, memoryId) => {
    const note = (memorySample[1] as Extract<ChatMessage, { role: 'assistant' }>).memories!.find((n) => n.memoryId === memoryId)!
    emit({ type: 'memory', id: answerId, note: { ...note, undone: true } })
  },
  openMemories: async () => openCb?.({ context: null, notice: 'open-memory' }),
  explain: async (term, _around, language) =>
    new Promise((r) =>
      setTimeout(
        () =>
          r(
            language === 'zh-HK'
              ? `「${term}」就好像餐廳限制每位客人每分鐘只可以點幾多道菜。`
              : `中文：限速\n\n"${term}" is like a café that only takes so many orders a minute. Order too fast and they ask you to wait a moment.`
          ),
        500
      )
    ),
  pickFiles: async () => Object.entries(names).map(([id, name]) => ({ id, name })),
  dropFiles: async () => [],
  readFile: (id) => new Promise((r) => (id === 'g3' ? undefined : setTimeout(() => r(mockFiles[id]), id === 'f1' ? 1200 : 400))),
  discardFile: noop,
  onFileProgress: (cb) => {
    const timer = scene === 'files' ? setTimeout(() => cb({ id: 'g3', page: 12, total: 40 }), 300) : undefined
    return () => clearTimeout(timer)
  },
  captureSelection: async () => ({ context: highlighted, app }),
  captureScreenshot: async () => ({ context: snip, app: terminal }),
  closePanel: noop,
  openExternal: noop,
  copyText: async (text) => {
    ;(window as any).__copied = text
  },
  pickUpText: noop,
  pickupPicture: async () => pickupSample.picture,
  pickupRead: async () => (scene === 'reading' ? new Promise(() => {}) : scene === 'nowords' ? [] : scene === 'failed' ? null : pickupSample.lines),
  closePickup: noop,
  picture: async () => ({ src: painted(), by: 'Google Gemini · gemini-nano-banana-3', width: 1536, height: 1024 }),
  savePictureKey: async () => settings,
  // The real app's hidden window, imitated: the same document, shown as a picture.
  drawPage: async (html, size) => {
    const { w, h } = PAGE_SIZES[size]
    const doc = new DOMParser().parseFromString(pageDocument(html, size), 'text/html')
    const body = new XMLSerializer().serializeToString(doc.documentElement)
    return { dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${body}</foreignObject></svg>`)}`, width: w, height: h }
  },
  exportDrawing: async (_d, how) => (how === 'copy' ? 'copied' : 'saved'),
  showDrawing: async (v) => {
    ;(window as any).__shown = v
  },
  viewerContent: async (): Promise<DrawingView | null> => {
    if (scene === 'deck-present') {
      const deck = parseDeck(JSON.stringify(EDIT_DECK))
      return { kind: 'slides', pages: (await slidePages(deck)).map(pageHtml), notes: deck.slides.map((x) => (x.notes ? [x.notes] : [])), present: true }
    }
    if (scene === 'doc') return { kind: 'doc', title: 'Trains from Tokyo to Sendai on Saturday', text: DOC_REPORT.slice(DOC_REPORT.indexOf('```doc\n') + 7, -3) }
    const d = await draw(scene === 'picture' ? 'mermaid' : 'slides', scene === 'picture' ? FLOW : DECK)
    if (d.kind === 'picture') return { kind: 'picture', dataUrl: d.dataUrl, width: d.width, height: d.height }
    if (d.kind === 'slides') return { kind: 'slides', pages: d.pages, notes: d.deck.slides.map((s) => s.notes) }
    return null
  },
  closeViewer: noop,
  closeQuick: noop,
  expandQuick: noop,
  quickResize: () => {},
  quickState: () => {},
  bubbleMenu: () => {},
  bubbleDrag: () => {},
  chatReady: () => {},
  feedOtty: async () => {},
  feedOttyText: async () => {},
  keepPebble: async () => true,
  keptPebbles: async () => [],
  learnSlips: async () => {},
  listSlips: async () => slips,
  removeSlip: async (id) => (slips = slips.filter((s) => s.id !== id)),
  listPhrases: async () => phrases,
  savePhrase: async (term, lang) => (phrases = [{ id: term, term, lang, meaning: 'A meaning.', example: '', source: '', dueAt: Date.now(), days: 0, ease: 2.5, seen: 0, knew: 0, createdAt: Date.now() }, ...phrases]),
  removePhrase: async (id) => (phrases = phrases.filter((p) => p.id !== id)),
  answerPhrase: async (id) => (phrases = phrases.map((p) => (p.id === id ? { ...p, dueAt: Date.now() + 8.64e7 } : p))),
  onChatEvent: (cb) => {
    chatCbs.add(cb)
    if (scene === 'feature-card')
      setTimeout(
        () =>
          cb({
            type: 'load',
            messages: [
              { id: 'u1', role: 'user', text: 'Make me a pomodoro timer', captures: [], app: null },
              { id: 'a1', role: 'assistant', text: 'Here’s a pomodoro timer. Try it, then add it if it’s right.', tools: [], features: [{ card: 'k', id: 'pom', version: 2, name: 'Pomodoro', icon: 'stopwatch', about: 'Focus for 25 minutes, then rest.', uses: ['timer', 'notify', 'home'], state: 'ready' }] }
            ]
          }),
        50
      )
    if (scene === 'proofread') setTimeout(() => cb({ type: 'load', messages: proofreadSample }), 50)
    if (scene === 'tone' && !once.tone) {
      once.tone = true
      setTimeout(() => cb({ type: 'load', messages: toneSample }), 50)
      setTimeout(() => clickWhenThere('.fixed-card__why summary'), 200)
      setTimeout(() => clickWhenThere('.change__mark'), 400)
    }
    if (scene === 'tone-menu' && !once.menu) {
      once.menu = true
      setTimeout(() => clickWhenThere('.quick-actions .tone-menu button'), 500)
    }
    if (scene === 'history-meaning' && !once.meaning) {
      once.meaning = true
      setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true })), 120)
      setTimeout(() => {
        const box = document.querySelector<HTMLInputElement>(`input[placeholder="${t('Search your chats')}"]`)
        if (!box) return
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'plan')
        box.dispatchEvent(new Event('input', { bubbles: true }))
      }, 350)
    }
    if (scene === 'recalled') setTimeout(() => cb({ type: 'load', messages: recalledSample }), 50)
    if (scene === 'connect-card') setTimeout(() => cb({ type: 'load', messages: connectSample } as unknown as ChatEvent), 50)
    if (scene === 'routine') setTimeout(() => cb({ type: 'load', messages: routineSample }), 50)
    if (['steps', 'steps-show', 'steps-guide', 'steps-snip', 'steps-knowhow'].includes(scene)) setTimeout(() => cb({ type: 'load', messages: stepsSample, ...(scene === 'steps-guide' ? { guiding: stepsSample.at(-1)!.id } : {}) }), 50)
    if (scene === 'joined') setTimeout(() => cb({ type: 'load', messages: joinedSample, streaming: 'a1' }), 50)
    if (scene === 'steps-replanned') setTimeout(() => cb({ type: 'load', messages: replannedSample }), 50)
    if (scene === 'math') setTimeout(() => cb({ type: 'load', messages: mathSample }), 50)
    if (scene === 'code') setTimeout(() => cb({ type: 'load', messages: codeSample }), 50)
    if (scene.startsWith('picture-')) setTimeout(() => cb({ type: 'load', messages: pictureSample(scene === 'picture-made' ? 'ready' : scene === 'picture-making' ? 'making' : 'setup'), ...(scene === 'picture-making' ? { streaming: 'a1' } : {}) }), 50)
    if (scene === 'poster' || scene === 'poster-story') setTimeout(() => cb({ type: 'load', messages: scene === 'poster' ? posterSample('square', 'pal-sea') : posterSample('story', 'pal-night') }), 50)
    if (scene === 'drawing') setTimeout(() => cb({ type: 'load', messages: drawingSample }), 50)
    if (scene === 'chart' || scene === 'cap' || scene === 'near') setTimeout(() => cb({ type: 'load', messages: chartSample }), 50)
    if (scene === 'worked') {
      setTimeout(() => cb({ type: 'load', messages: workedSample }), 50)
      // Shown unfolded.
      setTimeout(() => document.querySelector<HTMLButtonElement>('.worked__line[aria-expanded="false"]')?.click(), 400)
    }
    if (scene === 'memory') setTimeout(() => cb({ type: 'load', messages: memorySample }), 50)
    if (scene === 'noted') setTimeout(() => cb({ type: 'load', messages: notedSample }), 50)
    if (scene === 'receipts') setTimeout(() => cb({ type: 'load', messages: receiptsSample }), 50)
    if (scene === 'answer-mismatch') setTimeout(() => cb({ type: 'load', messages: mismatchChat }), 50)
    if (scene.startsWith('work-') || scene === 'doc-card' || scene === 'report-checked') setTimeout(() => cb({ type: 'load', messages: workChat(scene === 'work-done' || scene === 'doc-card' || scene === 'report-checked') }), 50)
    if (cards[scene]) setTimeout(() => playCard(cb, cards[scene]), 50)
    // D-73: `calendar-edit` opens the card on Otty's first event once the week has loaded.
    if (scene === 'calendar-edit') setTimeout(() => clickWhenThere('.cal-block:not(.cal-block--ext)'), 400)
    // D-77: `pouch-card` opens the first stone; `pouch-search` searches "rain" and puts one back, so the Put back line shows.
    if (scene.startsWith('deck')) {
      setTimeout(() => clickWhenThere('.stone[title="Otter Week"]'), 300)
      if (scene === 'deck-compact' || scene === 'deck-narrow') setTimeout(() => clickWhenThere('.deck-thumb:nth-child(2) button'), 900)
    }
    if (scene === 'doc-made' || scene === 'doc-ask' || scene === 'deck-ask' || scene === 'sheet-ask') setTimeout(() => cb({ type: 'load', messages: docChatMessages() }), 50)
    if (scene.startsWith('sheet')) {
      setTimeout(() => clickWhenThere('.stone[title="Otter Week budget 預算"]'), 300)
      // Types a formula into C8, pointing at two ranges.
      if (scene === 'sheet-formula') {
        setTimeout(() => document.querySelector('[data-ref="B7"]')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })), 900)
        setTimeout(() => {
          const box = document.querySelector<HTMLTextAreaElement>('.sheet__input')!
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, '=SUM(B2:B5)/COUNT(C2:C5)')
          box.dispatchEvent(new Event('input', { bubbles: true }))
        }, 1000)
      }
    }
    if (scene.startsWith('doc') && scene !== 'doc-made' && scene !== 'doc-card') {
      setTimeout(() => clickWhenThere('.stone[title="' + (scene === 'doc-empty' ? 'Untitled' : 'Otter Week brief') + '"]'), 300)
      if (scene === 'doc-versions') setTimeout(() => clickWhenThere('button[aria-label="Versions"][aria-expanded="false"]', 0), 900)
    }
    if (scene === 'pouch-card') setTimeout(() => clickWhenThere('.stone'), 400)
    if (scene === 'pouch-refresh') setTimeout(() => clickWhenThere('.stone[title="Rainfall by month"]'), 400)
    if (scene === 'pouch-filter') setTimeout(() => clickWhenThere('.pouch-kind button[aria-expanded="false"]', 0), 900)
    if (scene === 'steps-kept') setTimeout(() => clickWhenThere('.stone[title="Export the budget as a PDF"]'), 400)
    if (scene === 'pouch-search') {
      setTimeout(() => {
        const input = document.querySelector<HTMLInputElement>('.pouch-find input')
        if (!input) return
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'rain')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }, 400)
      setTimeout(() => clickWhenThere('.stone'), 700)
      setTimeout(() => clickWhenThere('.pouch-card__put'), 1000)
    }
    // D-62: an answer on its way, stopped, or failed in a way its card can help with.
    if (scene === 'thinking')
      setTimeout(() => {
        cb({ type: 'load', messages: askingSample })
        cb({ type: 'user', id: 'u2', text: 'And on Sunday?', captures: [], app: null })
        cb({ type: 'start', id: 'a2', language: 'en' })
        cb({ type: 'tool', id: 'a2', callId: 't1', label: 'Looking up “Tokyo Sendai last train Sunday”', icon: 'search', status: 'running' })
      }, 50)
    const ended: Record<string, Partial<Extract<ChatMessage, { role: 'assistant' }>>> = {
      stopped: { text: 'The last Hayabusa on a Saturday leaves Tokyo at 21:44 and', stopped: true },
      'failed-key': { text: '', error: 'Otty’s key doesn’t look right. Check it in Settings.', errorKind: 'key' },
      'failed-long': { text: '', error: 'This chat has grown too long. Start a new one.', errorKind: 'too-long' }
    }
    if (ended[scene]) setTimeout(() => cb({ type: 'load', messages: [...askingSample, { id: 'a1', role: 'assistant', language: 'en', tools: [], text: '', ...ended[scene] }] }), 50)
    // The rewind card opens from Try again on the last answer.
    if (scene === 'rewind') {
      setTimeout(() => cb({ type: 'load', messages: memorySample }), 50)
      // Once the chat has finished gliding to its end, so where the card settles never depends on timing, then pinned
      // to the end, as a person would see it after pressing Try again on the latest answer.
      setTimeout(() => document.querySelector<HTMLButtonElement>('button[title^="Ask the same question"]')?.click(), 600)
      setTimeout(() => {
        const chat = document.querySelector('.chat')
        chat?.scrollTo({ top: chat.scrollHeight })
      }, 750)
    }
    if (scene === 'chat' || scene === 'compose' || scene === 'find' || scene === 'paused' || scene.startsWith('frame-')) setTimeout(() => cb({ type: 'load', messages: sample }), 50)
    if (scene === 'typography') setTimeout(() => cb({ type: 'load', messages: typographySample }), 50)
    return () => void chatCbs.delete(cb)
  },
  onPanelOpen: (cb) => {
    openCb = cb
    if (scene.startsWith('home-ready')) setTimeout(() => !document.querySelector('.ready__head [aria-expanded="true"]') && clickWhenThere('.ready__head .btn'), 300)
    if (scene === 'page') setTimeout(() => cb({ context: null, app }), 80)
    if (/^(plans|goal|recipe|teach-review)/.test(scene)) setTimeout(() => cb({ context: null, notice: `open-plans:${scene.startsWith('goal') ? 'go1' : ''}` }), 80)
    if (scene.startsWith('recipe')) setTimeout(() => clickWhenThere('.plan-recipe__main'), 200)
    const scan = { id: 'g3', name: 'Signed lease scan.pdf' }
    const officeFiles = ['g1', 'g2', 'g4'].map((id) => ({ id, name: mockFiles[id].ok ? mockFiles[id].file.name : 'Payroll.xlsx' }))
    if (scene === 'files' && !trayed.panel) setTimeout(() => cb({ context: null, files: [...officeFiles, scan] }), 80)
    if (scene === 'compose' || scene === 'empty-compose' || scene === 'tray') setTimeout(() => cb({ context: highlighted, app }), 80)
    // Once only: StrictMode subscribes twice, and a second snip would land in the tray.
    if (scene === 'tray' && !trayed.panel) setTimeout(() => cb({ context: snip, app: terminal, add: true }), 160)
    trayed.panel = true
    if (scene.startsWith('settings') || scene === 'provider' || scene.startsWith('connection') || scene.startsWith('tour')) setTimeout(() => cb({ context: null, notice: 'open-settings' }), 80)
    // D-61: `&section=you|keys|privacy|usage|conn|help` opens a section; the other settings scenes set one up.
    const titles: Record<string, string> = { you: 'You & Otty', care: 'Look after me', tiles: 'My tiles', keys: 'Shortcuts', privacy: 'Privacy', usage: 'Usage & limit', links: 'Connections', conn: 'Connection', help: 'Help', tour: 'Show me around' }
    const setUp: Record<string, string> = { 'settings-feedback': 'help', 'settings-retention': 'privacy', 'settings-backup': 'privacy', 'settings-restore': 'privacy', 'settings-recording': 'keys', 'settings-broken': 'conn', 'settings-pictures': 'conn', 'settings-best': 'conn', 'settings-best-local': 'conn', provider: 'conn', connections: 'links', 'settings-folders': 'links', 'connection-writes': 'links', 'connections-add': 'links', 'connections-mcp': 'links', 'connections-off': 'links', ...Object.fromEntries(['tour', ...Object.keys(TOURS)].map((s) => [s, 'tour'])) }
    const section = setUp[scene] ?? (titles[scene.replace('settings-', '')] ? scene.replace('settings-', '') : null)
    // React runs this twice in development, so each press happens once.
    // `exact` matches a section by its whole title: "Connection" is also the start of "Connections" (D-54).
    // Retries every 50 ms; a section waits up to 4 s, since CI's Mac can take more than a second to draw Settings.
    const press = (sel: string, text?: string, tries = 20, exact = false): void => {
      if (pressed.has(sel + text)) return
      const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => !text || (exact ? e.querySelector('.set-row__title')?.textContent === text : e.textContent?.includes(text)))
      if (!el) {
        if (tries) setTimeout(() => press(sel, text, tries - 1, exact), 50)
        return
      }
      pressed.add(sel + text)
      el.click()
    }
    if (section) setTimeout(() => press('.set-row--section', t(titles[section]), 80, true), 160)
    if (scene === 'settings-pictures') setTimeout(() => document.querySelector('.set-conn')?.scrollIntoView({ block: 'end' }), 600)
    if (scene === 'provider') setTimeout(() => press('.set-row', t('Change service or key')), 240)
    if (scene === 'settings-recording') setTimeout(() => press('.keys-btn'), 240)
    // D-54: the own connection's form with "A key or token" chosen, or Linear's detail open.
    if (scene === 'connections-add') setTimeout(() => (press('.set-row', t('Your own connection')), setTimeout(() => (() => { const s = document.querySelector<HTMLSelectElement>(`select[aria-label="${t('How it signs in')}"]`); if (s) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(s, 'token'); s.dispatchEvent(new Event('change', { bubbles: true })) } })(), 80)), 240)
    if (scene === 'connections-mcp') setTimeout(() => press('.set-row', 'Linear'), 240)
    if (scene === 'connection-writes') setTimeout(() => press('.set-row', 'Google Calendar'), 240)
    // D-79: the feedback sheet open, with the log ticked, so the preview shows.
    if (scene === 'settings-feedback') setTimeout(() => (press('.set-row', t('Send feedback')), setTimeout(() => document.querySelector<HTMLInputElement>('.set-conn input[type="checkbox"]')?.click(), 240)), 240)
    if (scene === 'settings-backup') setTimeout(() => press('.set-row .btn', t('Back up…')), 240)
    if (scene === 'settings-restore')
      setTimeout(() => {
        press('.set-row .btn', t('Restore…'))
        setTimeout(() => {
          const box = document.querySelector<HTMLInputElement>('.data-card input')
          if (!box) return
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'correct horse')
          box.dispatchEvent(new Event('input', { bubbles: true }))
          setTimeout(() => press('.data-card .btn', t('Look inside')), 80)
        }, 240)
      }, 240)
    if (scene === 'settings-retention')
      setTimeout(() => {
        const keep = document.querySelector<HTMLSelectElement>(`select[aria-label="${t('Keep chats for')}"]`)
        if (!keep) return
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(keep, '30d')
        keep.dispatchEvent(new Event('change', { bubbles: true }))
      }, 320)
    if (scene === 'settings-find')
      setTimeout(() => {
        const box = document.querySelector<HTMLInputElement>(`input[aria-label="${t('Find a setting')}"]`)
        if (!box) return
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'shortcut')
        box.dispatchEvent(new Event('input', { bubbles: true }))
      }, 160)
    // D-116: a memory's Why, and Rewind for a day, before and after holding.
    if (scene === 'memory-why') {
      setTimeout(() => cb({ context: null, notice: 'open-memory' }), 80)
      setTimeout(() => !document.querySelector('.memory [aria-expanded="true"]') && clickWhenThere('.memory [aria-expanded="false"]'), 250)
    }
    if (scene === 'logbook-why') setTimeout(() => press('.log-entry__open', 'Reminder added'), 260)
    if (scene.startsWith('rewind-')) {
      setTimeout(() => cb({ context: null, notice: 'open-activity' }), 80)
      setTimeout(() => clickWhenThere('.log-day__rewind'), 250)
      if (scene === 'rewind-done') whenThere(() => document.querySelector('.rewind-sheet .hold'), () => setTimeout(() => document.querySelector('.rewind-sheet .hold')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), 450))
    }
    if (scene === 'memories' || scene === 'notebook-writing') setTimeout(() => cb({ context: null, notice: 'open-memory' }), 80)
    if (scene.startsWith('phrasebook')) {
      setTimeout(() => cb({ context: null, notice: 'open-memory' }), 80)
      setTimeout(() => clickWhenThere('.notebook__tabs button:last-child'), 200)
      if (scene === 'phrasebook') setTimeout(() => clickWhenThere('.phrase__row'), 400)
      if (scene === 'phrasebook-practice' || scene === 'phrasebook-done') setTimeout(() => clickWhenThere('.phrasebook__top .btn'), 400)
      if (scene === 'phrasebook-practice') setTimeout(() => clickWhenThere('.practice .btn--primary'), 600)
      if (scene === 'phrasebook-done') for (const at of [600, 900]) setTimeout(() => (clickWhenThere('.practice .btn--primary', 40, true), setTimeout(() => clickWhenThere('.practice__answer:nth-child(2)', 40, true), 100)), at)
    }
    if (scene === 'tone-menu') setTimeout(() => cb({ context: { kind: 'text', text: toneDraft }, app }), 80)
    // D-63: the Logbook, on a view (`logbook-wait`…), with an entry open, or searched.
    if (scene.startsWith('logbook')) {
      setTimeout(() => cb({ context: null, notice: 'open-activity' }), 80)
      const names: Record<string, string> = { wait: 'Needs you', next: 'Coming up', sent: 'What left my Mac', changed: 'What Otty changed', noted: 'What Otty noted' }
      const v = names[scene.replace('logbook-', '')]
      if (v) setTimeout(() => (press('.log-head__menu'), setTimeout(() => press('.log-head__item', v), 60)), 200)
      if (scene === 'logbook-entry') setTimeout(() => press('.log-entry__open', 'Compare three laptops'), 260)
      const word = scene === 'logbook-search' ? 'rail' : scene === 'logbook-none' ? 'passport' : ''
      if (word)
        setTimeout(() => {
          const box = document.querySelector<HTMLInputElement>(`input[aria-label="${t('Search the Logbook')}"]`)
          if (!box) return
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, word)
          box.dispatchEvent(new Event('input', { bubbles: true }))
        }, 200)
    }
    // D-129: carry on from where the scene's tour was left, then do what reaches its state.
    if (TOURS[scene] && scene !== 'tour-part') {
      setTimeout(() => clickWhenThere('.tour-page__buttons .btn--primary'), 300)
      const placed = () => document.querySelector('.tour__box:not(.tour__box--unplaced)')
      if (scene === 'tour-menu') whenThere(placed, () => clickWhenThere('.screen-menu__btn'))
      if (scene === 'tour-away') whenThere(() => placed() && document.querySelector('.cove-hero__words'), () => setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: '3', metaKey: true })), 300))
      if (scene === 'tour-end') whenThere(() => placed() && document.querySelector('[data-tour="pause"]'), () => clickWhenThere('.tour__primary'))
    }
    if (scene === 'frame-menu') setTimeout(() => press('.screen-menu__btn'), 200)
    if (scene === 'frame-pushed') setTimeout(() => (press('.screen-menu__btn'), setTimeout(() => press('.screen-menu__item', t('Chats')), 60)), 200)
    if (scene === 'find') setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true })), 200)
    if (scene === 'history') setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true })), 120)
    return () => {}
  },
  onQuickOpen: (cb) => {
    const context = scene === 'page' ? null : q.get('ctx') === 'word' ? ({ kind: 'text', text: 'idempotent' } as const) : highlighted
    setTimeout(() => cb({ context, app }), 50)
    if (scene === 'tray' && !trayed.quick) setTimeout(() => cb({ context: snip, app: terminal, add: true }), 150)
    trayed.quick = true
    return () => {}
  },
  // D-87, Spec 14 Part 4: the pool's speech box. `say-unusual` asks about a look-alike address; `say-several` has three waiting.
  onSay: (cb) => {
    if (view !== 'say') return () => {}
    const card = scene === 'say-unusual' ? cards['confirm-unusual'] : { ...READ_CARD, title: 'Can I read this page?' }
    const items = [{ id: 'w1', title: 'Trains to Sendai on Saturday', card }]
    if (scene === 'say-several') items.push({ id: 'w2', title: 'Compare three laptops', card }, { id: 'w3', title: 'Hotels near Ueno', card })
    // D-91: `say-line` is a short line Otty says, with no question waiting.
    if (scene === 'say-line') setTimeout(() => cb({ items: [], line: 'Reminder set: “Call mum” at 5:00 PM', tailX: 150, below: false }), 50)
    // D-96: how a session beside the user went.
    else if (scene === 'teach-watching') setTimeout(() => cb({ items: [], ask: { title: t('Watching'), detail: t('{n} steps', { n: 4 }), answers: [t('Done'), t('Cancel')] }, tailX: 150, below: false }), 50)
    else if (scene === 'say-pick') setTimeout(() => cb({ items: [], ask: { title: 'How did it go?', detail: 'That’s 25 minutes of work.', answers: ['Went well', 'So-so', 'Got stuck'] }, tailX: 150, below: false }), 50)
    // D-105: something Otty brought up by itself, after “Why this?”.
    // D-105b: Look after me offering itself.
    else if (scene === 'say-care')
      setTimeout(() => cb({ items: [], ask: { title: 'Look after me', detail: 'Want me to look out for you now and then? I’d only suggest things.', answers: ['Yes, a little'], offered: true }, tailX: 150, below: false }), 50)
    else if (scene === 'say-why')
      setTimeout(() => cb({ items: [], ask: { title: 'Due tomorrow at 5:00 PM', detail: '“Essay on kelp forests”, Marine Biology. You’re free today at 3:00 PM.', answers: ['Save 3:00 PM for it', 'I’m on it'], offered: true, why: ['“Essay on kelp forests” is due tomorrow at 5:00 PM', 'You have time from 3:00 PM', 'You asked for 2 days’ notice'] }, tailX: 150, below: false }), 50)
    else setTimeout(() => cb({ items, tailX: 150, below: false }), 50)
    return () => {}
  },
  // D-94: the paw over a control. `point` swims from the pool; `point-risky` rings one that can't be taken back;
  // `point-menu` hops from File to Export… with its shortcut; `point-leave` lets go after a moment. `&replay` repeats.
  onPoint: (cb) => {
    if (view !== 'point') return () => {}
    const timers: ReturnType<typeof setTimeout>[] = []
    const later = (f: () => void, ms: number) => timers.push(setTimeout(f, ms))
    const play = () => {
      // `point-edge`: a control at the screen's right edge, where the speech box is held by its own right edge.
      // D-113: `steps-numbers`, the paw on the first of three numbered controls.
      if (scene === 'steps-numbers') {
        const at = { x: 220, y: 200, width: 90, height: 30, words: 'Open the Format menu', from: { x: 900, y: 600 } }
        cb({ ...at, marks: [{ n: 1, x: 220, y: 200, w: 90, h: 30 }, { n: 2, x: 420, y: 200, w: 80, h: 30 }, { n: 3, x: 600, y: 320, w: 120, h: 30 }] })
      } else if (scene === 'point-edge') cb({ x: innerWidth - 74, y: 300, width: 60, height: 26, words: 'Click Share to send it to someone', from: { x: 200, y: 700 } })
      else if (scene === 'point-risky') cb({ x: 520, y: 300, width: 120, height: 28, words: 'Choose Finder › Empty Trash…', risky: true, from: { x: 1100, y: 700 } })
      else if (scene === 'point-menu') {
        cb({ x: 140, y: 4, width: 36, height: 22, words: 'Open File', from: { x: 1100, y: 700 } })
        later(() => cb({ x: 140, y: 120, width: 220, height: 22, words: 'Choose File › Export…', shortcut: '⌘E' }), 1600)
      } else cb({ x: 420, y: 260, width: 90, height: 30, words: 'Click Wrap Text on the Home tab', from: { x: 1100, y: 700 } })
      if (scene === 'point-leave') later(() => cb(null), 2400)
    }
    later(play, 50)
    const again = q.has('replay') ? setInterval(play, 4000) : null
    return () => {
      timers.forEach(clearTimeout)
      if (again) clearInterval(again)
    }
  },
  showStep: async () => 'press',
  lookStep: async () => null,
  stepSpots: async () => (scene === 'steps-snip' ? [{ index: 1, src: SNIP, width: 640, height: 360, box: { x: 330, y: 14, width: 96, height: 28 } }] : []),
  pressStep: async () => {},
  stopShowing: async () => {},
  sayDecide: noop,
  sayDismiss: noop,
  sayAnswer: noop,
  sayMenu: noop,
  sayOpen: noop,
  sayHeight: () => {},
  setPracticing: async () => {},
  practiceAsk: async () => {},
  onPracticeKey: (cb) => {
    practised.add(cb)
    return () => practised.delete(cb)
  },
  onBubbleState: (cb: (state: BubbleState) => void) => {
    if (scene !== 'pool-happy') return () => {}
    const t = setInterval(() => (cb('happy'), setTimeout(() => cb('idle'), 2500)), 4000)
    return () => clearInterval(t)
  },
  // Spec 13, Part 5: the pool's scenes set its mood or badge once it has rendered.
  onBubbleMood: (cb: (mood: BubbleMood) => void) => {
    const mood: BubbleMood = scene === 'pool-working' ? 'working' : scene === 'pool-waiting' ? 'waiting' : scene === 'pool-paused' ? 'paused' : null
    if (mood) setTimeout(() => cb(mood), 50)
    return () => {}
  },
  onBubbleBadge: (cb: (on: boolean) => void) => {
    if (scene === 'pool-answer') setTimeout(() => cb(true), 50)
    return () => {}
  },
  // The preview's page hears the pointer itself, so there is no screen-wide one to send (D-95).
  onBubbleLook: () => () => {},
  petInteract: () => {},
  petRecall: noop,
  den: async () => denPage(),
  feedDen: async () => ((denSnacks = Math.max(0, denSnacks - 1)), denPage()),
  addPromise: async (words, everyDay) => (denPromises.push({ id: String(denPromises.length + 9), text: words, everyDay, kept: false }), denPage()),
  tickPromise: async (id, on) => ((denPromises = denPromises.map((p) => (p.id === id ? { ...p, kept: on } : p))), denPage()),
  dropPromise: async (id) => ((denPromises = denPromises.filter((p) => p.id !== id)), denPage()),
  resetDen: async () => denPage(),
  onOttyMood: (cb) => {
    const base = {
      mood: scene === 'pool-working' ? 'working' : scene === 'pool-waiting' ? 'waiting' : scene === 'pool-paused' ? 'sleepy' : 'idle',
      paused: scene === 'pool-paused',
      asleep: false,
      startled: false,
      feeding: false,
      munching: false,
      carried: false,
      safetyLocked: scene === 'pool-waiting' || scene === 'pool-paused',
      emote: null
    } as const
    setTimeout(() => cb({ ...base }), 50)
    if (scene !== 'pool-happy') return () => {}
    let id = 0
    const t = setInterval(() => {
      cb({ ...base, mood: 'happy', emote: { id: ++id, name: 'heart' } })
      setTimeout(() => cb({ ...base, mood: 'idle', emote: null }), 2500)
    }, 4000)
    return () => clearInterval(t)
  },
  onPetState: (cb) => {
    setTimeout(() => cb({ ...DEFAULT_PET_STATE }), 50)
    return () => {}
  },
  onWindowVisible: () => () => {},
  onWindowBeside: () => () => {},
  // D-65: `&state=roomy` draws the roomy window's header and traffic-light row.
  onWindowGlide: () => () => {},
  windowGlideReady: () => {},
  windowBroke: () => {},
  onWindowState: (cb) => {
    if (q.get('state') === 'roomy') setTimeout(() => cb('roomy'), 0)
    return () => {}
  },
  onFrameCommand: (cb) => {
    if (scene === 'home-feature') setTimeout(() => cb('home'), 120)
    if (scene === 'feature' || scene === 'feature-compact' || scene === 'feature-broken') setTimeout(() => openCb?.({ context: null, notice: 'open-feature:pom' }), 200)
    if (scene === 'features-settings') {
      setTimeout(() => openCb?.({ context: null, notice: 'open-settings' }), 200)
      setTimeout(() => clickWhenThere('.set-row--section:last-of-type'), 500)
    }
    if (scene.startsWith('home')) setTimeout(() => cb('home'), 120)
    if (scene.startsWith('calendar')) setTimeout(() => cb('calendar'), 120)
    if (scene.startsWith('den')) setTimeout(() => cb('den'), 120)
    if (scene === 'den-story') setTimeout(() => clickWhenThere('.den__story-btn'), 300)
    if (scene.startsWith('pouch') || scene.startsWith('deck') || scene.startsWith('sheet') || (scene.startsWith('doc') && scene !== 'doc-made' && scene !== 'doc-card') || scene === 'steps-kept') setTimeout(() => cb('pouch'), 120)
    return () => {}
  },
  setWindowState: noop
}

;(window as any).otty = api
;(window as any).__otty = { emit, open: (p: PanelOpenPayload) => openCb?.(p) }

// Load the real renderer only once the mock is in place.
void import('../../src/renderer/src/main.tsx')

// D-127: a copied key is looked for on the way back to the window: again until the step is listening, which takes longer
// on a busy Mac. `onboarding-key-error` then presses its button, with a key that fails.
if (/^onboarding-key-(found|error)/.test(scene)) {
  const back = setInterval(() => {
    const paste = document.querySelector<HTMLElement>('.onboarding__page .btn--primary:not(:disabled)')
    if (!paste) return void dispatchEvent(new Event('focus'))
    clearInterval(back)
    if (scene === 'onboarding-key-error') paste.click()
  }, 200)
}
// D-127: the practice as a person does it.
if (scene.startsWith('onboarding-done'))
  whenThere(
    () => practised.size > 0 && document.querySelector('.practice'),
    (words) => {
      getSelection()?.selectAllChildren(words)
      for (const cb of practised) cb()
      for (const cb of chatCbs) cb({ type: 'done', id: 'p1' })
    }
  )
