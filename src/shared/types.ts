import type { TeachSave } from './routines'
import type { Lately, LookAfterMe, ReadyDetail, ReadyItem } from './care'
import type { PebbleKind, PebbleSource } from './pebbles'
import type { GoalDraft, NewRecipe, PlansPage, RecipeCardLines } from './plans'
import type { Json as FeatureJson, Node as FeatureNode, Use } from './features/kit'
import type { PageSize } from './page'
import type { MadePicture, PictureData, PictureService } from './pictures'
import type { UiLanguage, UiLanguageSetting } from './i18n'
import type { ServiceId } from './services'
import type { HotkeySetting } from './hotkeys'
import type { MyTile } from './tiles'
import type { HomeWidget } from './homeWidgets'
import type { DenPage } from './den'
import type { OttyMoodSnapshot, PetInteraction } from './ottyMood'
import type { PetMode, PetStateSnapshot } from './ottyPet'

// Types shared by main, preload and renderer. Type-only: no runtime code here.

import type { Change } from './docs/blocks'

export type ScreenContext =
  | { kind: 'text'; text: string }
  /** `dataUrl` is empty for snips in saved chats: pictures are never written to disk. */
  | { kind: 'image'; dataUrl: string; width: number; height: number; wholeScreen?: boolean }

/** One highlight or snip, and the app it came from. A question can carry up to `MAX_CAPTURES`. */
export interface Capture {
  id: string
  context: ScreenContext
  app: AppInfo | null
}

/** `doc` is `.doc`, `.rtf` and `.odt` (read by macOS `textutil`); `code` has a language and line numbers. */
export type FileKind = 'pdf' | 'docx' | 'doc' | 'image' | 'text' | 'code' | 'notebook' | 'xlsx' | 'pptx' | 'pages' | 'numbers' | 'keynote'

/** A drawing on its way out of the chat (D-30): an SVG picture, or a deck's whole HTML. */
export type DrawingExport =
  | { kind: 'picture'; svg: string; width: number; height: number; background: string; name: string }
  | { kind: 'slides'; html: string; name: string }
  /** A look-up's report (D-87): HTML React made from its Markdown, printed by main with no scripts. */
  | { kind: 'doc'; html: string; name: string }
  /** A poster or one-pager (D-120): the cleaned HTML, drawn by the hidden window at its page's size. */
  | { kind: 'page'; html: string; size: PageSize; name: string }
  /** A picture a service made (D-120): the bytes as a data address, and who made it, written into the file. */
  | { kind: 'image'; src: string; by: string; name: string }

export type DrawingResult = 'copied' | 'saved' | 'cancelled' | 'failed'

/** What the bigger view shows: a picture, or one HTML page per slide with its speaker notes. */
export type DrawingView =
  | { kind: 'picture'; dataUrl: string; width: number; height: number; screenshot?: boolean; made?: boolean }
  | { kind: 'slides'; pages: string[]; notes: string[][]; present?: boolean }
  /** A doc (D-87), shown as Markdown in a reading column. */
  | { kind: 'doc'; title: string; text: string }

/** A file the user added, before main has read it. Paths stay in main; the renderer gets an id. */
export interface PendingFile {
  id: string
  name: string
}

/** A file attached to a question. Main keeps what's inside; the renderer only sees this. */
export interface FileAttachment {
  id: string
  name: string
  kind: FileKind
  /** PDFs only. */
  pages?: number
  /** Code and notebooks: "Python". */
  lang?: string
  /** Code only. */
  lines?: number
  /** Notebooks only. */
  cells?: number
  /** How many things that looked like keys or passwords were hidden before sending. */
  hidden?: number
  /** Set once sent, when only part of it fitted: "Otty read the first 40 of 120 pages." */
  note?: string
  /** A small preview for pictures. Never saved. */
  thumb?: string
  slides?: number
  sheets?: number
}

/** How far reading a file's scanned pages has got. */
export interface FileProgress {
  id: string
  page: number
  total: number
}

export type AttachResult = { ok: true; file: FileAttachment } | { ok: false; message: string }

/** The app the user was working in when they asked. `url` has its query and fragment stripped. */
export interface AppInfo {
  name: string
  title?: string
  url?: string
  /** The address lost a query that matters, so `url` may not be the page the user sees. */
  trimmed?: boolean
  /** Where a step card acts. Never sent to the model. */
  bundleId?: string
  pid?: number
  /** The app's version ("14.2"), so steps fit the one in front. */
  version?: string
}

/** What a step's button does. These are the general verbs of using a Mac, not app integrations. */
export type StepAction =
  | { kind: 'paste'; text: string; mode?: 'replace' | 'insert' }
  | { kind: 'open'; target: string }
  | { kind: 'menu'; path: string[] }
  | { kind: 'keys'; combo: string }
  | { kind: 'copy'; text: string }

/** D-94: what a step's control is called, so Otty can find it on screen. Words only, never coordinates. */
export interface StepTarget {
  /** The words on the control, as the user sees them. */
  label: string
  role?: 'button' | 'menu item' | 'field' | 'tab' | 'checkbox' | 'switch' | 'list row' | 'icon'
  /** A menu path, from the menu bar: ["File", "Export…"]. The paw walks it one menu at a time. */
  menu?: string[]
  /** Words near the control, to tell two of the same name apart. */
  near?: string
  /** The app it's in, by name, when that isn't the app the question came from ("System Settings"). */
  app?: string
}

/** Where Show me found a target, in screen points (top-left origin, as Electron's `screen`). */
export interface FoundTarget {
  x: number
  y: number
  width: number
  height: number
  /** How it was found: the app's Accessibility tree, its menu bar, or its words read off its window. */
  how: 'ax' | 'menu' | 'words' | 'picture'
  /** What the control calls itself, which may be more than the label asked for ("Delete all photos"). */
  name?: string
  /** The app it's in and its kind, so Press it for me presses this very control or nothing. */
  pid?: number
  role?: string
  /** It can be pressed for the user: enabled, with a press of its own, and no password field. */
  press?: boolean
  /** The menu item's own shortcut, such as ⌘E, when the target is one. */
  shortcut?: string
  /** For a menu path: which level is showing and pointed at. Short of the last, the paw points at a menu to open. */
  level?: number
}

/** After Show me: Otty can press that control (`ask`: only after a "Sure?"), or null when it's the user's to press. */
export type PressOffer = 'press' | 'ask' | { look: ConfirmCard } | null

/** A step's control found on a picture the question carried (D-113), in that picture's pixels. */
export interface StepSpot {
  index: number
  src: string
  width: number
  height: number
  box: { x: number; y: number; width: number; height: number }
}

/** D-105: Home's next event and what's due, read from the connections after Home has drawn. */
export interface DayPage {
  next?: { title: string; time: string; at: number }
  due: { title: string; when: string; source: 'reminders' | 'canvas' | 'otty' }[]
  /** How many more are due than are listed. */
  more: number
  /** A line for each source that couldn't be read. */
  failed: string[]
}

/** What the pointing window shows (D-94): where, in the window's own points, and what Otty says beside it. */
/** A small numbered mark on a control of a later step (D-113). */
export interface PointMark {
  n: number
  x: number
  y: number
  w: number
  h: number
}

export interface PointPage {
  marks?: PointMark[]
  /** Only a line at the bottom of the screen, no paw: what the box being drawn does (D-114). */
  hint?: string
  x: number
  y: number
  width: number
  height: number
  words: string
  shortcut?: string
  risky?: boolean
  /** Where the paw swims from: the pool, in the window's points, when it's on this display. Without it, the paw
   * hops from where it last pointed, or surfaces in place. */
  from?: { x: number; y: number }
}

export interface Step {
  text: string
  action?: StepAction
  /** D-94: the control this step is about, for Show me. */
  target?: StepTarget
  done?: boolean
  /** Says what went wrong, or what happened. */
  note?: string
  /** The button can't work here, so this is a step to do by hand. */
  manual?: boolean
  /** Asks "Sure?" first. Set by Otty, never the model. */
  risky?: boolean
  /** D-123: the user's to do, so Otty never presses it. */
  you?: true
}

/** The app a step card acts in. */
export type StepApp = Pick<AppInfo, 'name' | 'bundleId' | 'pid' | 'version'>

/** Where a card's steps came from, when it isn't just what the model knows (D-113). */
export type StepSource = { kind: 'knowhow'; app: string; version: string; now?: string } | { kind: 'page'; url: string }

export interface StepCard {
  title: string
  steps: Step[]
  app?: StepApp
  from?: StepSource
  /**
   * Tiny first step (D-92): the card helps the user get started, and its first step takes `minutes`. Start the first
   * one puts it on Otty's calendar from now; `eventId` and `until` say it's there.
   */
  start?: { minutes: number; eventId?: string; until?: number }
  /** D-123: a routine being played, so a step can be watched again. */
  routine?: { id: string }
}

/** The language an answer is written in. Keyed by language (not "Chinese") so zh-TW can slot in later. */
export type AnswerLanguage = 'en' | 'zh-HK'

/** A home language the user can pick under "My other language". */
export type HomeLanguage = Exclude<AnswerLanguage, 'en'>

/** Quick actions are ids: main turns each one into its prompt (and, for some, its language). */
export type QuickAction =
  | 'explain'
  | 'summarize'
  | 'translate'
  | 'next-step'
  | 'what-is'
  | 'read-text'
  | 'read-page'
  | 'proofread'
  /** Change how writing sounds. */
  | 'tone-shorter'
  | 'tone-warmer'
  | 'tone-firmer'
  | 'tone-formal'
  | 'tone-plain'
  /** "Explain the working" on an instant answer. */
  | 'working'
  | 'explain-home'
  | 'define'
  /** For attached documents. */
  | 'key-points'
  /** For code and notebooks, attached or highlighted. */
  | 'explain-code'
  | 'find-problems'
  | 'add-comments'
  /** "Answer again in the other language": pair it with `language`. */
  | 'again'
  /** For several captures (or captures plus files). */
  | 'compare'
  | 'summarize-all'
  | 'explain-each'

export interface SendOptions {
  /** The app the user was in, for a question without captures (each capture carries its own). */
  app?: AppInfo | null
  /** Start a new conversation first (used by the quick view); the old one stays in Recent chats. */
  fresh?: boolean
  /** The pill's choice for this message only. Absent = Auto. */
  language?: AnswerLanguage
  action?: QuickAction
  /** Ids of files read with `readFile`, sent with this message. */
  files?: string[]
}

/** How long saved chats are kept, counted from their last message. */
export type KeepChats = '30d' | '1y' | 'forever'

/** Which API shape the server speaks. `auto` goes by the address, and OpenAI's is the default for an unknown one. */
export type ApiFormat = 'auto' | 'openai' | 'anthropic'

export interface BestModel {
  baseUrl: string
  apiFormat: ApiFormat
  model: string
}

export interface PublicSettings {
  hasApiKey: boolean
  /** False for a service that works with no key, such as a local model. */
  needsKey: boolean
  /** Services with a key saved. Never the keys themselves. */
  savedKeys: ServiceId[]
  /** False when the Mac's Keychain can't be reached, so a new key can't be kept safely and isn't saved (D-51). */
  keychain: boolean
  /** False when nothing may leave the Mac. */
  readsPages: boolean
  apiFormat: ApiFormat
  baseUrl: string
  model: string
  thinking: boolean
  /** D-120: who makes pictures, the model ('' for the service's usual one), and their own address. */
  picturesService: PictureService
  picturesModel: string
  picturesAddress: string
  /** Whether a picture could be asked for right now. */
  picturesReady: boolean
  /** For harder work (D-25). Null: everything goes to the usual model. */
  bestModel: BestModel | null
  showBubble: boolean
  /** Desktop-pet roaming behavior (`roam`, `pool`, or `quiet`). */
  petMode?: PetMode
  /** Whether Otty peeks out near the text caret while typing. */
  petCaretPeek?: boolean
  /** Otty’s den (D-124). */
  den: boolean
  askHotkey: string
  snapHotkey: string
  screenHotkey: string
  /** D-98: held while talking to Otty. */
  talkHotkey: string
  /** Sites the user said "Always" to. A window can only take one back (`removeGrant`). */
  grants: Grant[]
  /** How large Otty's words are, as a share of the usual size. */
  textSize: number
  /** The app's own words: the Mac's language, English or Traditional Chinese (ROADMAP 5.5). */
  uiLanguage: UiLanguageSetting
  /** What `uiLanguage` came to. Main works it out. */
  uiShown: UiLanguage
  /** The language Otty listens for: English, or Cantonese. */
  talkLanguage: 'en' | 'yue'
  /** Shortcuts another app already owns, so they do nothing. */
  takenHotkeys: string[]
  /** True when `otty.db` couldn't be opened, so nothing new is kept after a quit. */
  databaseFailed: boolean | 'locked'
  /** True while a chat couldn't be saved, such as on a full disk. */
  notSaving: boolean
  /** D-101: `otty.db` is encrypted with a key in the Keychain. */
  dataLocked: boolean
  /** D-90: Otty's brain kept stopping, and wasn't started again. */
  brainStopped?: boolean
  onboarded: boolean
  /** Send the frontmost app's name, window title and page address with each question. */
  shareAppContext: boolean
  /** "Let Otty look at a window to find a button": one picture of that window may go to the model. */
  pointPicture: boolean
  /** Save chats (text only) to disk so they show under Recent chats. */
  rememberChats: boolean
  keepChats: KeepChats
  /** "My other language". null = none, and Otty behaves as English-only. */
  homeLanguage: HomeLanguage | null
  /** "Let Otty learn about me". Off, nothing is learned or sent, and the list is kept. */
  learn: boolean
  /** The user paused everything Otty does in the background. Stays on across restarts. */
  workPaused: boolean
  /** When a pause ends by itself (ms since epoch), or null for "until I say" (D-39). */
  workPausedUntil: number | null
  /** A macOS notification when something Otty did on its own is ready or needs an OK. Off until chosen. */
  notifyDone: boolean
  /** Otty opens when the user logs in. macOS keeps this, not Otty's settings file. */
  openAtLogin: boolean
  /** A limit for the month (D-33). Past it, anything Otty would start by itself asks first. Null = no limit. */
  monthlyCap: MonthlyCap | null
  /** The month ("2026-11") the 80% heads-up was seen in, so it shows once a month (D-57). */
  capNoticed: string | null
  /** An answer has been asked for in the home language once, so the message box offers the language button (UX_REVIEW #7). */
  homeUsed: boolean
  /** Otty says short lines from the pool, like “Copied!”, when no window shows the chat (D-91). */
  speaks: boolean
  /** D-93: a morning note at this time ("07:30"), or null for none. Off until chosen. */
  morningNote: string | null
  /** D-97: a nudge this many days before something's due on Canvas, or null for none. Off until chosen. */
  deadlineNudge: number | null
  /** D-105b: Look after me, or null until it was chosen. */
  lookAfterMe: LookAfterMe | null
  /** D-105: how often "Less of this" was said, by kind. A window can only reset it. */
  quieted: Record<string, number>
  /** D-126: keep the Mac awake while a look-up runs, on power only. */
  keepAwake: boolean
  /** Otty has asked for Screen Recording, at the first snip (FIRST_RUN). Until then the health banner doesn't mention it. */
  screenAsked: boolean
  /** The message box's language switch: shown or hidden by the user's choice, or null to show it once `homeUsed`. */
  languageSwitch: boolean | null
  /** Only the installed app can be a login item; a development build can't. */
  canOpenAtLogin: boolean
  /** The user's own tiles (D-56), after the built-in ones. */
  myTiles: MyTile[]
  /** D-86: the widgets Home shows, in Home's order. */
  homeWidgets: HomeWidget[]
}

/** Questions or tokens, never money: a price needs a dated table to be true. */
export interface MonthlyCap {
  unit: 'questions' | 'tokens'
  limit: number
}

/** Where this calendar month stands against the cap. */
export interface CapStatus extends MonthlyCap {
  used: number
  over: boolean
}

/** The usage meter, for Settings. Counts only, from this Mac. */
export interface UsageReport {
  days: number
  questions: number
  tokens: number
  searches: number
  pages: number
  jobs: number
  /** The service's name, and where it shows what this cost. */
  service: string
  usageUrl?: string
  /** This calendar month so far, which the monthly limit is measured against. */
  month: { questions: number; tokens: number }
  /** This calendar month against the cap, when there is one. */
  cap?: CapStatus
}

/** Why something left the Mac (D-31). */
export type SentKind = 'question' | 'job' | 'title' | 'explain' | 'check' | 'search' | 'page' | 'connection' | 'morning' | 'picture' | 'feature'

/** One row of "What Otty changed" (D-46): a change Otty made, in plain words. */
/** One row of "What left your Mac". Built in code from what was sent, never the text itself. */
export interface SentItem {
  id: number
  at: number
  kind: SentKind
  /** The service's name, such as DeepSeek, or Wikipedia for a lookup. */
  service: string
  host: string
  /** A model on this Mac: nothing left. */
  local: boolean
  chatId?: string
  /** What went, in a few words: file names, counts, a search, an address. */
  what: string
  /** Requests folded into this row: one question's rounds, or a job's. */
  count: number
  /** The job or answer it was part of. */
  group?: string
}

export interface SettingsUpdate extends Partial<Omit<PublicSettings, 'hasApiKey' | 'needsKey' | 'savedKeys' | 'readsPages' | 'takenHotkeys' | 'databaseFailed' | 'notSaving' | 'dataLocked' | 'brainStopped' | 'canOpenAtLogin' | 'keychain' | 'picturesReady'>> {
  /** A key for the Best model's service, saved with it. */
  bestApiKey?: string
  /** Plaintext key from the settings form; main encrypts it. Empty string clears it. */
  apiKey?: string
}

/** The counts Settings names before anything is forgotten (D-61), worked out in main. */
export interface SettingsCounts {
  chats: number
  /** How many chats each "Keep chats for" choice would forget now. */
  olderThan: Record<KeepChats, number>
  notes: number
  /** D-77: Pebbles in the Pouch. */
  pebbles: number
  /** Words in the phrasebook. */
  phrases: number
}

/** A setting Settings saves on its own as it changes (`SETTABLE` in main checks each). */
export type SettableKey =
  | 'showBubble'
  | 'speaks'
  | 'morningNote'
  | 'deadlineNudge'
  | 'lookAfterMe'
  | 'quieted'
  | 'keepAwake'
  | 'notifyDone'
  | 'openAtLogin'
  | 'thinking'
  | 'bestModel'
  | 'picturesService'
  | 'picturesModel'
  | 'picturesAddress'
  | 'shareAppContext'
  | 'pointPicture'
  | 'rememberChats'
  | 'learn'
  | 'keepChats'
  | 'homeLanguage'
  | 'languageSwitch'
  | HotkeySetting
  | 'talkLanguage'
  | 'textSize'
  | 'uiLanguage'
  | 'monthlyCap'
  | 'capNoticed'
  | 'myTiles'
  | 'homeWidgets'
  | 'petMode'
  | 'petCaretPeek'
  | 'den'

export interface Permissions {
  platform: string
  accessibility: boolean
  screen: boolean
}

export type PermissionKind = 'accessibility' | 'screen' | 'calendars' | 'automation' | 'microphone' | 'speech' | 'dictation'

/** Main's say in the otter's face: `happy` when an answer lands, `oops` (a head tilt) when one fails (D-38). */
export type BubbleState = 'idle' | 'thinking' | 'happy' | 'oops'

/** What the otter shows about work it's doing on its own: busy, waiting for an OK, or paused by the user. */
export type BubbleMood = 'working' | 'waiting' | 'paused' | null

export interface ToolChipInfo {
  callId: string
  label: string
  /** UIcon name (rounded set). Optional so chats saved before icons existed still load. */
  icon?: string
  status: 'running' | 'done' | 'denied' | 'error'
  /** What tapping the chip copies. */
  copy?: string
  /** An earlier chat the answer drew on: tapping the chip opens it at that message (D-112). */
  open?: { chatId: string; messageId: string }
}

/** D-101: how a backup or an export went. `null` is the user closing the Mac's panel. Only ids cross, never paths. */
export type DataSaved = { id: string; folder: string } | { error: string } | null
export type RestoreLook = { made: number; chats: number; notes: number } | { error: string }

/** A finished message as the UI shows it. Saved chats store these, so reopening one needs no model call. */
export type ChatMessage =
  | {
      id: string
      role: 'user'
      text: string
      /** In the order they were added. Pictures are emptied in saved chats. */
      captures: Capture[]
      /** The app the user was in, when there are no captures. */
      app: AppInfo | null
      language?: AnswerLanguage
      files?: FileAttachment[]
      /** When it was sent (ms since epoch). Absent in chats saved before 0.4. */
      at?: number
      /** A proofread, the only kind of answer whose fixes count as mistakes. */
      action?: 'proofread'
      /** Keys or passwords in the typed words or highlighted text, hidden before anything was sent or saved (D-32). */
      hidden?: number
      /** Sent while an answer or a guide was under way, so it joined it (D-115). */
      joined?: true
    }
  | {
      id: string
      role: 'assistant'
      text: string
      tools: ToolChipInfo[]
      /** Its fixes are already counted, so copying twice doesn't count them twice. */
      learned?: boolean
      error?: string
      /** What kind of failure, so its card offers the one button that helps (D-62). */
      errorKind?: ErrorKind
      /** The user pressed Stop before it finished. */
      stopped?: boolean
      language?: AnswerLanguage
      /** When the answer started (ms since epoch). Absent in chats saved before 0.4. */
      at?: number
      memories?: MemoryNote[]
      /** Memories that matched the question or the app, so the answer may lean on them (D-24). At most two. */
      used?: UsedMemory[]
      /** An instant answer: worked out on the Mac, with no model call. */
      calc?: { expression: string; result: string }
      steps?: StepCard
      /** Charts drawn from the user's own data, with every number worked out by Otty (D-35). */
      charts?: ChartCard[]
      /** Pictures a service made for this answer (D-120). */
      pictures?: MadePicture[]
      /** D-55: features this answer built, each a card with a preview. */
      features?: FeatureCard[]
      /** Code run over the user's tables to work numbers out (D-119), for "How this was worked out". */
      worked?: Worked[]
      /** Looks this answer started or scheduled, so Try again can offer to stop them (D-36). */
      jobs?: { id: string; title: string }[]
      /** Documents it made or suggested changes to (D-118), drawn as cards. */
      docs?: DocRef[]
      /** A sum in it that code worked out differently (ROADMAP 1.8), in words. */
      mismatch?: string
      /** A look-up's report, added by Otty at the end of the chat that asked for it (D-87). It has no question to try again. */
      report?: { jobId: string }
      /** What it did that can't be taken back, in words: a reminder added, a link opened (D-36). */
      lasting?: string[]
      /** D-121: what it looked up: only the web, or something of the user's too. */
      looked?: 'web' | 'private'
      /** What each confirm card was answered with, in order, so the decision stays in the chat (D-60). */
      receipts?: Receipt[]
    }

/** Why an answer failed, as far as its card's button is concerned: try again, fix the key, or start a new chat. */
export type ErrorKind = 'network' | 'key' | 'too-long' | 'other'

/** Why a card looks different, decided in main from the tool's arguments, never by the model (D-60). */
export type Unusual = 'alphabet' | 'http' | 'private' | 'cap' | 'from-mail' | 'files' | 'page'

/**
 * A confirm card, already split into its parts by main, so the renderer never parses an address and the host shown
 * is the host the tool will use (D-60).
 */
/** "Always for this site": reading or opening pages there no longer asks. Added by the user on a card, taken back in Settings. */
export interface Grant {
  tool: 'read_page' | 'open_url'
  host: string
  at: number
}

export interface ConfirmCard {
  /** `use`: a tool of a connection of the user's own (D-54). */
  /** `write`: a change through a connection (D-107), laid out by `rows` and `body`. */
  kind: 'read' | 'open' | 'search' | 'reminder' | 'job' | 'use' | 'event' | 'write' | 'files' | 'folder' | 'recipe' | 'goal' | 'goal-change' | 'teach' | 'window'
  /** write: its icon, each field with its name, any longer text, the other button, and the receipt's first words. */
  icon?: string
  rows?: { label: string; value: string }[]
  body?: string
  no?: string
  verb?: string
  /** write: where "Open Mail" goes once it's done. */
  mail?: MailApp
  /** files (D-109): the changes counted by kind, and each one. */
  summary?: string
  files?: FileLine[]
  /** folder: set when the question is about allowing changes in one already picked. */
  folderId?: string
  title: string
  /** The primary button's words; the other is Skip, or Not now for a window. */
  yes: string
  /** read, open: the host as the tool will reach it (`xn--` form for another alphabet), and the rest of the address, cut short. */
  host?: string
  /** The host in letters people read, when it uses another alphabet. */
  readable?: string
  rest?: string
  /** search: the words as the model will send them, and where they go. use: the arguments, and the connection's name. */
  query?: string
  service?: string
  /** reminder and job: what it's called. use: the tool's title. event: the event's title. */
  item?: string
  /** reminder and event: when, in words. reminder: where it goes. */
  when?: string
  list?: string
  /** job: the card's longer words. */
  detail?: string
  unusual?: Unusual
  /** recipe: its lines, the time editable. goal: the draft, editable. goal-change: old → new, one line each (D-110). */
  plan?: RecipeCardLines
  goal?: GoalDraft
  changes?: string[]
  /** Offers "Always for this site" beside the yes. Main decides, and only counts it for a card that offered it. */
  always?: true
}

/** One change on a files card. `diff` is for a file whose words are replaced. */
export interface FileLine {
  text: string
  warn?: boolean
  diff?: { kind: 'same' | 'removed' | 'added'; text: string }[]
}

/** D-109: a folder the user picked, as a window sees it. `where` is its parent, with the home folder as `~`. */
export interface FolderView {
  id: string
  name: string
  where: string
  change: boolean
}

/** What picking a folder came to. No `folder` and no `message`: the panel was closed. */
export interface FolderPicked {
  folder?: FolderView
  message?: string
}

/** A confirm card once answered: one line that stays in the chat (D-60). The words come from main. */
export interface Receipt {
  allowed: boolean
  /** "Read", "Added", "Skipped". */
  verb: string
  /** The host, query or title, shown stronger. */
  what: string
  /** Why it was skipped, when it wasn't the user's Skip ("you asked something else"), or "always from now on". */
  why?: string
  /** How to take it back, when Otty can (a reminder, a look). The renderer only sends the receipt's place. */
  undo?: { kind: 'reminder' | 'job' | 'event' | 'link' | 'files' | 'recipe' | 'goal'; ref: string; label: string }
  undone?: boolean
  /** A draft was saved: the receipt offers to open where it is. */
  open?: MailApp
}

export type MailApp = 'gmail' | 'outlook' | 'applemail'

/** Try again with a twist (D-58). */
export type Twist = 'shorter' | 'simpler' | 'detail'

/** What Try again or Edit would take back, shown before the answer goes (D-36). Each undo is ticked by default. */
export interface RewindPlan {
  undo: { id: string; label: string }[]
  /** Things already done for good, said plainly. */
  lasting: string[]
}

/** Edit: the question back in the box. Files can't come back, so their names are listed to attach again. */
export interface EditDraft {
  text: string
  captures: Capture[]
  files: string[]
}

/** One run over the user's tables: which, why in a sentence, and the code. */
export interface Worked {
  table: string
  explain: string
  code: string
}

/** A chart under an answer. `code` is Mermaid that Otty wrote from the numbers, never the model. */
export interface ChartCard {
  title: string
  code: string
  /** The numbers, as a Markdown table, for See the text and copying. */
  table: string
}

export type MemoryKind = 'about' | 'preference' | 'habit' | 'person' | 'goal'

/** How Otty learned it: said to remember, worked out from a chat, counted on the Mac, or typed in Settings. */
export type MemoryOrigin = 'told' | 'inferred' | 'observed' | 'settings'

/** Something Otty knows about the user. `text` is one plain sentence, written to be shown back to them. */
export interface Memory {
  id: number
  text: string
  kind: MemoryKind
  origin: MemoryOrigin
  /** Paused memories are kept but never sent. */
  status: 'active' | 'paused'
  confidence: number
  sourceChatId?: string
  createdAt: number
  updatedAt: number
  expiresAt?: number
}

/** A memory shown under an answer as "Used". The words are kept with the answer, so the line stays true if the memory changes later. */
export interface UsedMemory {
  memoryId: number
  text: string
}

/** The "Noted" line under an answer. It stays in the saved chat, so where a memory came from is never a mystery. */
export interface MemoryNote {
  memoryId: number
  text: string
  action: 'added' | 'updated' | 'forgotten'
  /** What Undo puts back: the old words, or the kind of a forgotten memory. */
  before?: string
  kind?: MemoryKind
  undone?: boolean
}

/** The Otty window's two states (D-65, Spec 06): floating beside your work, or a normal roomy Mac window. */
export type WindowState = 'floating' | 'roomy'
/**
 * A step of the move between states (Spec 06), in the window's own pixels: with `from` and `to`, the window covers both
 * places and the page grows its clip from one to the other; without them, the move has landed at this size.
 */
export interface WindowGlide {
  width: number
  height: number
  from?: { x: number; y: number; width: number; height: number }
  to?: { x: number; y: number; width: number; height: number }
  /** Draw nothing for now (the next step shows the panel again): sent before a jump that moves the window's corner. */
  blank?: boolean
}

/** What the app menu asks the Otty window to do on its own screen (D-65); navigation lives in the renderer (D-64). */
export type FrameCommand = 'home' | 'chat' | 'chats' | 'logbook' | 'notebook' | 'calendar' | 'pouch' | 'den' | 'settings' | 'new' | 'sidebar' | 'find' | 'attach' | 'help'

/** The Logbook's views (D-63, Spec 04). The last three are the "Looking for…" ones. */
export type LogView = 'wait' | 'next' | 'all' | 'sent' | 'changed' | 'noted'

/** What one press on an entry or in its details does. The renderer maps each to a channel, with the entry's id. */
export type LogControlKind = 'allow' | 'deny' | 'resume' | 'retry' | 'stop' | 'open' | 'carry-on' | 'undo' | 'decide' | 'open-work' | 'remove'

export interface LogControl {
  kind: LogControlKind
  label: string
  primary?: boolean
}

/** One line of the Logbook, every word chosen by main (`logbook/words.ts`). */
export interface LogEntry {
  /** `job:…`, `sent:…`, `act:…` or `card:…`: main looks up what it is. */
  id: string
  at: number
  /** "3:44", or for Coming up "Thu", "in 2 h", "daily". */
  time: string
  glyph: string
  tone?: 'wait' | 'fail'
  first: string
  /** The thing acted on, shown in 700 where it appears in `first`. */
  strong?: string
  second: string
  /** At most one: Undo, Decide, Skip, Stop. Done and undone entries have none. */
  action?: LogControl
  undone?: boolean
  /** What a screen reader says for the entry. */
  label: string
}

export interface LogDay {
  /** The local day, "2026-11-19". */
  date: string
  title: string
  count: string
  entries: LogEntry[]
  /** Everything folds days older than yesterday to their header and a "Show N entries" row. */
  folded?: boolean
}

/** A look-up under way, for the Now card. */
export interface LogNow {
  id: string
  title: string
  /** "Page 3 of about 6", "Paused", or the runner's note while it tries again. */
  line: string
  done: number
  expected: number
  paused: boolean
  /** The user's latest steering note, in their words. */
  note?: string
}

export interface LogPage {
  view: LogView
  title: string
  subtitle: string
  views: { view: LogView; name: string; count: number; description?: string }[]
  now: LogNow[]
  days: LogDay[]
  /** Shown when `days` is empty. */
  empty: string
  /** "Otty is paused until 3pm. Nothing runs on its own.", while paused. */
  paused?: string
}

/** D-116: what Why can be asked about. A run is a look-up. */
export type WhyKind = 'action' | 'memory' | 'run'

/** One step back from a change towards what the user did. */
export interface WhyStep {
  line: string
  at: number
  /** `at`, worded by main. */
  when?: string
  open?: { chatId: string; messageId: string } | { entry: string }
}

/** D-116: what Rewind can be asked for. `from` is an answer in the chat on show. */
export type RewindKind = 'action' | 'run' | 'day' | 'from' | 'memory'

export interface RewindItem {
  id: string
  label: string
  at: number
  rowId?: number
  memoryId?: number
}

export interface RewindSheetPlan {
  title: string
  undo: RewindItem[]
  cannot: RewindItem[]
  /** Memories that would go or be put back, each with a tick. */
  learned: RewindItem[]
  /** Changes that rest on one of those memories. */
  built: RewindItem[]
  /** Changed by the user since, so left. */
  changed: RewindItem[]
}

export interface RewindDone {
  line: string
  /** Empty when everything was undone. */
  failed: string
}

export interface LogDetails {
  id: string
  title: string
  time: string
  why: string
  sent: string[]
  changes: { line: string; note: string; action?: LogControl }[]
  /** A split look-up's parts (D-100): each one's title and how far it got. */
  parts?: { title: string; state: string }[]
  partOf?: { label: string; chatId: string }
  controls: LogControl[]
  /** A look-up's waiting question: the address it wants to read. */
  waitUrl?: string
}

/** Words with some parts in bold, so main can choose the words and the renderer only sets them (D-66). */
export type Words = { text: string; strong?: boolean }[]

/** One decision waiting on Home: the Logbook's Needs you item, with the card's own words for its buttons (Spec 06). */
export interface HomeNeed {
  /** The Logbook entry's id: Home and the Logbook act on the same thing. */
  id: string
  glyph: string
  question: string
  subject: string
  /** "since 3:52". */
  since: string
  actions: LogControl[]
  chatId?: string
}

/** A tick on Today's river. */
export interface HomeTick {
  id: string
  time: string
  state: 'done' | 'now' | 'next' | 'failed'
  title: string
  /** The line, with the title in it: "Train times to Sendai, looked into". */
  text: Words
  sub?: string
}

export interface HomeAfter {
  id: string
  title: string
  when: string
  repeat: boolean
}

/** Everything Home shows (D-66, Spec 06), worded by main. A block with nothing in it is left out. */
/** D-110: a goal's card on Home. */
export interface HomeGoal {
  id: string
  title: string
  next: string
  done: number
  total: number
  behind: boolean
}
export interface HomePage {
  goals?: HomeGoal[]
  /** The date over the greeting on the cove, "Tuesday 18 November" (Spec 07). */
  date: string
  greeting: string
  status: string
  now: { id: string; text: Words; paused: boolean }[]
  needs: { items: HomeNeed[]; total: number }
  today: { date: string; ticks: HomeTick[]; folded: number }
  after: { items: HomeAfter[]; total: number }
  left: Words
  firstRun: boolean
  /** D-93: today's morning note, once it's written and kept. */
  morning?: { chatId: string; title: string }
}

/** A row in Activity: background work, or an answer still running in another chat. */
export interface ActivityItem {
  id: string
  kind: 'job' | 'answer'
  title: string
  state: 'scheduled' | 'queued' | 'working' | 'waiting' | 'done' | 'paused' | 'failed'
  /** When a scheduled job is due (ms since epoch). */
  dueAt?: number
  /** A repeating look, in words: "every Monday at 9:00 AM" (D-34). Cancel ends the series. */
  repeat?: string
  /** Paused because the user paused everything, not by itself. Keep going is for them to press in the menu. */
  held?: boolean
  /** Waiting because this month's limit was reached (D-33): its button says Run it anyway. */
  overCap?: boolean
  /** Pages read and searches made. */
  pages: number
  /** The address it wants to read, when waiting. */
  waitUrl?: string
  note?: string
  /** The chat to open. */
  chatId?: string
  /** Only part of the answer, because it ran out of room. */
  partial?: boolean
  /** "Try again" can carry on from the last saved step. */
  retry?: boolean
  unseen: boolean
  /** A look-up started on a card in a chat, drawn there as its work card (D-87, Spec 14). Every word from main. */
  work?: WorkCard
}

/** A question the pool's speech box asks (D-87, Spec 14 Part 4): the look-up's id, its title and the card's parts. */
export interface SayItem {
  id: string
  title: string
  card: ConfirmCard
}

/** What the speech box shows: the oldest question first, and where its tail points. */
export interface SayPage {
  items: SayItem[]
  /** A question with a few answers to pick from (D-96), shown only while no look-up's question is waiting. */
  ask?: {
    title: string
    detail: string
    answers: string[]
    /** D-105: Otty brought this up by itself, so it has a menu. */
    offered?: boolean
    /** The reasons, once “Why this?” was chosen. */
    why?: string[]
  }
  /** A short line Otty says on its own (D-91), shown only while no question is waiting. */
  line?: string
  /** The tail's tip, in px from the box's left edge, over Otty's head. */
  tailX: number
  /** Below the pool, tail up, when there's no room above. */
  below: boolean
}

/** A look-up's card in the chat that started it (D-87). Drawn from the same job as the Logbook's line, never parsed. */
export interface WorkCard {
  chatId: string
  /** "Page 3 of about 6", "Needs your OK", "Paused", or the runner's own note. */
  line: string
  done: number
  expected: number
  /** The question it's waiting on, split into a card's parts by main (`cards.ts`). */
  asking?: ConfirmCard
  /** What the user said to each page it asked about, oldest first, whichever window answered. */
  receipts: Receipt[]
  /** Folded to one line: what it did, and where the report is. */
  ended?: { tone: 'done' | 'failed' | 'stopped'; line: string; reportHere: boolean; checked?: string }
}

export interface ChatSummary {
  id: string
  title: string
  app?: string
  updatedAt: number
  /** Words left in its message box, kept in main's memory only (D-62). */
  draft?: string
}

/** A chat found by a search. Backends return plain text; the renderer marks `ranges` itself. */
export interface ChatSearchHit {
  chatId: string
  title: string
  app?: string
  updatedAt: number
  /** The best-matching message, to scroll to. Absent when only the title matched. */
  messageId?: string
  /** About 120 characters around the match. `ranges` are [start, end) offsets into `text`. */
  snippet: { text: string; ranges: [number, number][] }
}

/** Events streamed from main to the panel and quick view. Both windows render the conversation from these. */
export type ChatEvent =
  | { type: 'reset' }
  /** A saved chat was reopened: replace everything shown with these messages. */
  | { type: 'load'; messages: ChatMessage[]; focusMessageId?: string; learn?: false; streaming?: string; draft?: string; guiding?: string }
  /** The words waiting in the message box for the chat on show, typed in another window (D-62). */
  | { type: 'draft'; text: string; from?: string }
  | ({ type: 'user' } & Omit<Extract<ChatMessage, { role: 'user' }>, 'role'>)
  | { type: 'start'; id: string; language?: AnswerLanguage }
  | { type: 'delta'; id: string; text: string }
  /** An instant answer, in place of any deltas. */
  | { type: 'calc'; id: string; expression: string; result: string }
  | ({ type: 'tool'; id: string } & ToolChipInfo)
  | { type: 'confirm'; id: string; confirmId: string; card: ConfirmCard }
  /** A card was answered, or its Undo pressed: the receipt at `at` in the answer's list. */
  | { type: 'receipt'; id: string; at: number; receipt: Receipt }
  | { type: 'done'; id: string; stopped?: true }
  | { type: 'error'; id: string; message: string; kind?: ErrorKind }
  /** Otty saved, changed or forgot a memory, or Undo was pressed on one (`note.undone`). */
  | { type: 'memory'; id: string; note: MemoryNote }
  /** Which memories matched this question. Sent once, as the answer starts. */
  | { type: 'memory-used'; id: string; used: UsedMemory[] }
  /** A step card appeared or changed. */
  | { type: 'steps'; id: string; card: StepCard }
  /** Guide me started or ended on a step card (D-94). */
  | { type: 'guide'; id: string; on: boolean }
  /** The answer started a look-up, now drawn as its work card (D-87). */
  | { type: 'job'; id: string; job: { id: string; title: string } }
  /** The answer made a document, or suggested changes to one (D-118). */
  | { type: 'doc'; id: string; doc: DocRef }
  /** A chart of the user's data, worked out by Otty (D-35). */
  | { type: 'chart'; id: string; chart: ChartCard }
  /** A picture was asked for, made, or couldn't be (D-120). Replaces the one with the same id. */
  | { type: 'picture'; id: string; picture: MadePicture }
  | { type: 'feature'; id: string; feature: FeatureCard }
  /** Code was run over the user's tables (D-119). */
  | { type: 'worked'; id: string; worked: Worked }
  | { type: 'mismatch'; id: string; note: string }
  /** "Don't learn from this chat" changed. */
  | { type: 'learn'; on: boolean }
  /** A whole message added at the end, such as a look-up's report arriving in the chat that asked for it (D-87). */
  | { type: 'append'; message: ChatMessage }

/** Pushed to the panel when it is opened via hotkey/bubble with fresh context. */
export interface PanelOpenPayload {
  context: ScreenContext | null
  /** Set (possibly to null) whenever Otty looked at the frontmost app; absent when it didn't. */
  app?: AppInfo | null
  notice?: string
  /** Add this capture to the tray instead of starting a new one: the window was already open. */
  add?: boolean
  /** Files dropped on the otter (D-37): start a new chat with them in the tray. */
  files?: PendingFile[]
}

/** What the quick view tells main, so main knows whether a hotkey should add to it and whether a blur hides it. */
export interface QuickState {
  /** Captures shown, no question asked yet. */
  collecting: boolean
  /** "＋ Add more" was pressed: stay open while the user clicks into other apps. */
  pinned: boolean
  /** A step card is being worked through, so the user will be in other apps. */
  working?: boolean
}

/** A line of text found in a picture. `box` runs from 0 to 1 across the picture, from its top left. */
export interface OcrLine {
  text: string
  box: { x: number; y: number; w: number; h: number }
}

/** The picture in the Pick up text window, and the size to show it at. */
export interface PickupPicture {
  dataUrl: string
  width: number
  height: number
}

/** D-54: the kinds of connection. `mcp` is one of the user's own, by its MCP address. */
export type ConnectionKind = 'apple' | 'google' | 'gmail' | 'applemail' | 'microsoft' | 'slack' | 'canvas' | 'notion' | 'mcp'

/** How one of the user's own connections signs in. */
export type McpAuth = 'none' | 'token' | 'oauth'

/** One tool of a connection of the user's own, as Settings shows it. Its words are the server's: outside text. */
export interface ConnectionToolView {
  name: string
  title: string
  description: string
  on: boolean
  /** False when the server says it can change something: it always asks first. */
  readOnly: boolean
  /** Turned itself off because the server changed it since it was turned on. */
  changed: boolean
}

/** A connection as a window sees it. Never a token. Built by main (`connections/index.ts`). */
export interface ConnectionView {
  id: string
  kind: ConnectionKind
  label: string
  /** The host it reaches ('' for Apple). */
  host: string
  /** `needs-sign-in`: a sign-in ran out; `changed`: a tool turned itself off; `off`: the web is off. */
  status: 'on' | 'needs-sign-in' | 'changed' | 'off'
  /** One line on what Otty can read. */
  reads: string
  /** One line on where what it reads goes. */
  privacy: string
  tools: ConnectionToolView[]
  /** "Let Otty add things" (D-107). Absent where there's no such switch. */
  writes?: boolean
}

/** A built-in connection that can be added, and whether this build and setup allow it. */
export interface ConnectionOffer {
  kind: Exclude<ConnectionKind, 'mcp'>
  /** False with no Google client in this build, or an online one while the web is off. */
  available: boolean
  /** Why not, in plain words, when it isn't available. */
  why?: string
}

export interface ConnectionsState {
  connected: ConnectionView[]
  /** Built-ins not yet connected, in Settings' order. */
  offers: ConnectionOffer[]
  /** False while a model on this Mac keeps everything on it: no own connection can be added. */
  online: boolean
}

/** What a form sends to connect. Checked by `connections:connect`'s guard and again in main. */
export type ConnectRequest =
  | { kind: 'apple' }
  | { kind: 'google' | 'gmail' | 'applemail' | 'microsoft' | 'slack' }
  | { kind: 'canvas'; url: string; token: string }
  | { kind: 'notion'; token: string }
  | { kind: 'mcp'; name: string; url: string; auth: McpAuth; token?: string }

export interface ConnectResult {
  ok: boolean
  /** Friendly words for the form: what went wrong, or what to do next. */
  message: string
  view?: ConnectionView
}

/** A ```connection block from the model, once `connectionDraft` has checked it. Never holds a key. */
export type ConnectionDraft = { kind: Exclude<ConnectionKind, 'mcp'> } | { kind: 'mcp'; name: string; url: string; auth: McpAuth }

/** D-73: one event on the Calendar screen, from Otty's own calendar or a connected one (read-only). */
export interface CalendarItem {
  id: string
  title: string
  /** Epoch ms. An all-day event runs from local midnight to the next local midnight. */
  start: number
  end: number
  allDay: boolean
  notes?: string
  /** Otty's own events only: who added it. */
  madeBy?: 'you' | 'otty'
  /** 'Otty' for Otty's own; otherwise the connection, such as 'Apple Calendar'. */
  source: 'Otty' | 'Apple Calendar' | 'Google Calendar' | 'Outlook Calendar'
  /** The connected calendar's own name, such as "Home". */
  calendar?: string
  /** How many other people are on it, from a connected calendar. */
  others?: number
  /** True for anything not Otty's own: it can't be changed here. */
  readOnly: boolean
}

/** What the event card sends to save. `id` only for one of Otty's own events. Main checks every field. */
export interface EventFields {
  id?: string
  title: string
  start: number
  end: number
  allDay: boolean
  notes?: string
}

export interface CalendarRange {
  items: CalendarItem[]
  /** A connected calendar that couldn't be read, in plain words. */
  note?: string
}

/** D-77: one kept Pebble in the Pouch. Keyed by its answer and its place in that answer's Pebbles. */
export interface PouchItem {
  /** A checklist's ticks, by step. */
  state?: boolean[]
  answerId: string
  index: number
  kind: PebbleKind
  title: string
  /** The fence language and source, drawn by Otty's own renderer. */
  drawing: PebbleSource
  code: string
  /** Absent when no shelf. */
  shelf?: string
  /** Absent once the chat was deleted. */
  chatId?: string
  chatTitle: string
  /** When the chat was last updated, as the keep saw it. Epoch ms. */
  chatAt: number
  kept: number
  /** D-121: present when its question was a look-up, so it can be asked again. */
  refresh?: { checking?: true; fresh?: { code: string; at: number } }
}

/** A kept thing's place: its answer and number, or a document's id with -1. */
export interface PouchExtras {
  /** What only the window can draw, for the file a stone becomes. */
  drawing?: DrawingExport
  /** The stone's picture on the page, for the drag's ghost. */
  rect?: { x: number; y: number; width: number; height: number }
}

export interface OttyApi {
  features(): Promise<FeatureSummary[]>
  /** `version` asks for the card's preview of that version, which saves nothing. */
  featureView(id: string, version: number | null): Promise<FeaturePageView>
  featureEvent(id: string, version: number | null, event: string, value: FeatureJson): Promise<FeaturePageView>
  changeFeature(id: string, action: FeatureAction, version: number): Promise<FeatureSummary[]>
  featureWidgets(): Promise<FeatureWidget[]>
  onFeaturesChanged(cb: () => void): () => void
  /** D-105b: what Otty brought up lately, newest first, and fewer like one of them. */
  careLately(): Promise<Lately[]>
  careLess(offerId: number): Promise<Lately[]>
  /** D-105b: what's prepared and waiting. Opening reads its facts again; `what` is `yes`, `no`, `refresh` or a choice. */
  readyList(): Promise<ReadyItem[]>
  readyOpen(id: string): Promise<ReadyDetail | null>
  readyAct(id: string, what: string): Promise<ReadyDetail | null>
  /** D-118: documents. Windows send ids; main looks each one up. */
  listDocs(): Promise<DocSummary[]>
  getDoc(id: string): Promise<DocView | null>
  /** The user's own edit, measured from version `base`. `done`: they're leaving the page. Resolves to the version now on show. */
  saveDoc(id: string, body: string, base: number, done?: boolean): Promise<number | null>
  /** Keeps or leaves some of the changes of proposal `n`. */
  decideDoc(id: string, n: number, changeIds: string[], keep: boolean): Promise<boolean>
  docVersions(id: string): Promise<DocVersionInfo[]>
  docVersion(id: string, n: number): Promise<DocVersion | null>
  restoreDoc(id: string, n: number): Promise<boolean>
  renameDoc(id: string, title: string): Promise<boolean>
  /** A new empty one, or one made from the report that is Pebble `index` of an answer. Resolves to its id. */
  createDoc(kind: DocKind, answerId?: string, index?: number): Promise<string | null>
  removeDoc(id: string): Promise<boolean>
  undoRemoveDoc(id: string): Promise<boolean>
  exportDoc(id: string, how: DocExportKind, extras?: DocExtras): Promise<DrawingResult>
  /** Shows the file last saved from a document in the Finder. */
  revealExport(): Promise<void>
  /** Shows the document's own chat. `create` starts one. Resolves to its id, or null when there's none yet. */
  docChat(id: string, create: boolean, focus?: string): Promise<string | null>
  onDocs(cb: (e: { id: string }) => void): () => void
  /** Makes a sheet of a spreadsheet attached to a chat (D-118c). Resolves to its id, or to a line saying why not. */
  sheetFromFile(fileId: string): Promise<{ id: string } | { error: string }>
  getSettings(): Promise<PublicSettings>
  saveSettings(update: SettingsUpdate): Promise<PublicSettings>
  /** Saves one setting as it changes (D-61). Null when main refused it. */
  setSetting<K extends SettableKey>(key: K, value: PublicSettings[K]): Promise<PublicSettings | null>
  backUpData(passphrase: string): Promise<DataSaved>
  pickBackup(): Promise<{ id: string; name: string } | null>
  lookAtBackup(id: string, passphrase: string): Promise<RestoreLook>
  /** Restarts Otty on success. */
  restoreBackup(id: string, passphrase: string): Promise<{ error: string } | null>
  exportData(): Promise<DataSaved>
  revealData(id: string): Promise<void>
  settingsCounts(): Promise<SettingsCounts>
  /** Onboarding's key step only: the clipboard's text when it's shaped like this service's key, else null. */
  copiedKey(service: 'deepseek' | 'claude' | 'openai'): Promise<string | null>
  testConnection(): Promise<{ ok: boolean; message: string }>
  getPermissions(): Promise<Permissions>
  openPermissionSettings(kind: PermissionKind): Promise<void>
  /** Quits and reopens Otty, which macOS needs before a new Screen Recording permission takes effect. */
  relaunch(): Promise<void>
  getUsage(): Promise<UsageReport>
  /** D-50: facts about the Mac and Otty, and the log's last lines, to show and then copy. */
  getDiagnostics(): Promise<string>
  /** D-79: the feedback text as it would be copied, and the build's address (null when there isn't one). Sends nothing. */
  feedbackPreview(note: string, withLog: boolean): Promise<{ text: string; email: string | null }>
  /** D-79: copies the text and opens a pre-filled email when there's an address. */
  sendFeedback(note: string, withLog: boolean): Promise<{ mailed: boolean }>
  openLogFolder(): Promise<void>
  /** D-80: a shortcut that works, to offer in place of one another app uses; null when none does. */
  suggestHotkey(key: HotkeySetting): Promise<string | null>
  /** D-54: Settings › Connections and the chat's connection card. */
  connections(): Promise<ConnectionsState>
  /** Resolves when it's connected or has failed; a browser sign-in waits for the browser. */
  connect(request: ConnectRequest): Promise<ConnectResult>
  /** Stops waiting for a browser sign-in. */
  cancelConnect(): Promise<void>
  setConnectionTool(id: string, tool: string, on: boolean): Promise<ConnectResult>
  recheckConnection(id: string): Promise<ConnectResult>
  signInAgain(id: string): Promise<ConnectResult>
  /** "Let Otty add things" for one connection (D-107). Google and Microsoft sign in again to turn it on. */
  setConnectionWrites(id: string, on: boolean): Promise<ConnectResult>
  /** Open Mail on a draft's receipt. */
  openReceipt(answerId: string, at: number): Promise<boolean>
  removeConnection(id: string): Promise<ConnectionsState>
  /** D-73: the Calendar screen. `from` and `to` are epoch ms, at most 42 days apart. */
  calendarRange(from: number, to: number): Promise<CalendarRange>
  /** Null when main refused it. */
  saveEvent(fields: EventFields): Promise<CalendarItem | null>
  removeEvent(id: string): Promise<boolean>
  /** D-77: the Pouch, newest first. */
  pouch(): Promise<PouchItem[]>
  /** `shelf` null takes it off its shelf. Resolves to the Pouch as it is now. */
  setShelf(answerId: string, index: number, shelf: string | null): Promise<PouchItem[]>
  /** Put back: out of the Pouch, with 30 s to undo. */
  putBack(answerId: string, index: number): Promise<boolean>
  undoPutBack(answerId: string, index: number): Promise<boolean>
  forgetPouch(): Promise<void>
  /** D-121: the kept things and documents whose words match, as `answerId:index` and `doc:id`. */
  searchPouch(query: string): Promise<string[]>
  /** Makes the file a stone would be dragged out as. False when there's none for this kind. */
  prepareKept(id: string, index: number, extras: PouchExtras): Promise<boolean>
  dragKept(id: string, index: number): void
  saveKept(id: string, index: number, extras: PouchExtras): Promise<DrawingResult>
  /** Starts a new chat and hands back the kept thing as a file for its box. */
  askKept(answerId: string, index: number): Promise<PendingFile | null>
  /** Looks its question up again. Resolves to the Pouch and, if it couldn't start, a line saying why. */
  refreshKept(answerId: string, index: number): Promise<{ items: PouchItem[]; problem?: string }>
  /** Takes the new version, or keeps the old one. */
  takeFresh(answerId: string, index: number, use: boolean): Promise<PouchItem[]>

  sendMessage(text: string, captures: Capture[], opts?: SendOptions): Promise<void>
  stop(): Promise<void>
  resetChat(): Promise<void>
  listChats(): Promise<ChatSummary[]>
  /** Reopens a chat; `focusMessageId` scrolls to (and briefly highlights) that message. */
  openChat(id: string, focusMessageId?: string): Promise<void>
  /** Chats close in meaning to the words, for under History's word results (D-112). */
  searchMeaning(query: string): Promise<ChatSearchHit[]>
  searchChats(q: string): Promise<ChatSearchHit[]>
  deleteChat(id: string): Promise<void>
  clearChats(): Promise<void>
  /** This window is listening for chat events. */
  chatReady(): void
  respondConfirm(confirmId: string, allow: boolean, always?: boolean): Promise<void>
  /** Takes back "Always for this site". */
  removeGrant(tool: Grant['tool'], host: string): Promise<void>
  /** The message box's words for the chat on show, kept in main so another window or chat switch doesn't lose them. */
  setDraft(text: string): void
  /** Undo on a receipt: takes back the reminder or look it records. False when it couldn't. */
  undoReceipt(answerId: string, at: number): Promise<boolean>
  /** Presses a step's button. `sure` is the second click on a risky step. */
  runStep(answerId: string, index: number, sure?: boolean): Promise<void>
  tickStep(answerId: string, index: number, done: boolean): Promise<void>
  /** Start the first one (D-92): the card's first step on Otty's calendar from now, or off it again. */
  startFirstStep(answerId: string, on: boolean): Promise<void>
  /** D-94: Otty's paw points at this step's control on screen. */
  showStep(answerId: string, index: number): Promise<PressOffer>
  /** D-94: presses the one control Show me just found. Nothing when the paw isn't on it any more. */
  pressStep(answerId: string, index: number, sure?: boolean): Promise<void>
  /** Yes or no to one picture of the window, after Show me couldn't find the step's control. */
  lookStep(answerId: string, index: number, yes: boolean): Promise<PressOffer>
  stepSpots(answerId: string): Promise<StepSpot[]>
  /** Ticks a step of a kept checklist; step -1 clears them all. */
  checkKept(answerId: string, index: number, step: number, on: boolean): Promise<PouchItem[]>
  /** A new chat with the kept steps as a step card. */
  doKept(answerId: string, index: number): Promise<{ chatId: string; answerId: string } | null>
  stopShowing(): Promise<void>
  /** Guide me (D-94): the paw goes from step to step as you do them. `stopShowing` ends it. */
  guideMe(answerId: string): Promise<void>
  /** "I've done this step": ticks it, looks at the screen and has Otty check it worked. */
  checkStep(answerId: string, index: number): Promise<void>
  /** "I'm stuck on this step": looks at the screen and asks. */
  stuckOnStep(answerId: string, index: number): Promise<void>
  listActivity(): Promise<ActivityItem[]>
  stopActivity(id: string): Promise<void>
  /** Allow or Don't Allow, for an address a job came across. */
  answerActivity(id: string, allow: boolean): Promise<void>
  /** Keep going. */
  resumeActivity(id: string): Promise<void>
  /** Try again, from the last saved step. */
  retryActivity(id: string): Promise<void>
  openActivity(id: string): Promise<void>
  /** Opens the chat a look-up started in, scrolled to its card (D-87). */
  openWork(id: string): Promise<void>
  /** Activity is on show, so finished work has been seen. */
  seenActivity(): Promise<void>
  /** What left the Mac, newest first. */
  /** What Otty changed, newest first (D-46). */
  logbook(view: LogView, search: string): Promise<LogPage>
  logbookEntry(id: string): Promise<LogDetails | null>
  /** Undo a change from the Logbook, by its entry id. False when it can't be undone. */
  undoChange(id: string): Promise<boolean>
  /** D-109: the picked folders. Picking opens the Mac's panel; windows name a folder by id. */
  folders(): Promise<FolderView[]>
  pickFolder(): Promise<FolderPicked>
  setFolderChange(id: string, change: boolean): Promise<FolderView[]>
  removeFolder(id: string): Promise<FolderView[]>
  /** A steering note on a look-up that hasn't finished (D-63). */
  noteJob(id: string, text: string): Promise<boolean>
  /** D-116: why a change was made or a memory kept, newest first. */
  why(kind: WhyKind, id: string): Promise<WhyStep[]>
  /** What a Rewind would do. `keep` are memories left unticked. Null when there's nothing by that id. */
  planUndo(kind: RewindKind, id: string, keep: string[]): Promise<RewindSheetPlan | null>
  runUndo(kind: RewindKind, id: string, keep: string[]): Promise<RewindDone | null>
  /** Home's page, every word from main (D-66). */
  home(): Promise<HomePage>
  /** The fixed text of a proofread was copied; `kept` are the changes left as they were. */
  learnSlips(answerId: string, kept: number[]): Promise<void>
  /** Fixes made more than once. */
  listSlips(): Promise<Slip[]>
  removeSlip(id: number): Promise<Slip[]>
  listPhrases(): Promise<Phrase[]>
  /** Main takes the meaning and example from what it showed, never from the window. */
  savePhrase(term: string, lang: AnswerLanguage): Promise<Phrase[]>
  removePhrase(id: string): Promise<Phrase[]>
  answerPhrase(id: string, answer: PracticeAnswer): Promise<Phrase[]>
  /** D-105: the next event and what's due. `fresh` reads the sources again. */
  homeDay(fresh: boolean): Promise<DayPage>
  /** What Try again or Edit on the latest turn would undo (D-36). Null when it isn't the latest turn. */
  rewindPlan(messageId: string): Promise<RewindPlan | null>
  /** Takes the latest turn back, undoing the ticked items. `retry` asks again; `edit` returns the question. */
  /** `twist` asks for the same answer in another shape: shorter, simpler or in more detail (D-58). */
  rewind(messageId: string, undo: string[], mode: 'retry' | 'edit', twist?: Twist): Promise<EditDraft | null>
  onActivity(cb: (items: ActivityItem[]) => void): () => void
  onLogbook(cb: () => void): () => void
  /** Settings changed in main (the menu bar, another window), so every view shows the same. */
  onSettings(cb: (settings: PublicSettings) => void): () => void
  /** "Don't learn from this chat", for the open chat. */
  setChatLearn(on: boolean): Promise<void>
  listMemories(): Promise<Memory[]>
  addMemory(text: string): Promise<Memory[]>
  updateMemory(id: number, change: { text?: string; status?: Memory['status'] }): Promise<Memory[]>
  removeMemory(id: number): Promise<Memory[]>
  clearMemories(): Promise<void>
  /** Undo on the Noted line under an answer. */
  undoMemory(answerId: string, memoryId: number): Promise<void>
  /** Edit on the Noted line: Settings, at the list of what Otty knows. */
  openMemories(): Promise<void>
  /** Resolves to the explanation; with a home language it starts with a `中文：…` line. */
  explain(term: string, around: string, language?: AnswerLanguage): Promise<string>

  /** The native open dialog. */
  pickFiles(): Promise<PendingFile[]>
  /** Files dropped or pasted onto a window. */
  dropFiles(files: File[]): Promise<PendingFile[]>
  /** Reads a picked or dropped file. Resolves with a friendly message when it can't. */
  readFile(id: string): Promise<AttachResult>
  /** Forgets a file that won't be sent. */
  discardFile(id: string): Promise<void>
  onFileProgress(cb: (p: FileProgress) => void): () => void
  /** The lines where Otty hid something in a message or file, each value cut to a hint; null once Otty restarted (D-40). */
  hiddenLines(id: string): Promise<string[] | null>

  captureSelection(): Promise<PanelOpenPayload>
  captureScreenshot(): Promise<PanelOpenPayload>
  closePanel(): Promise<void>
  /** Expand to the roomy window, or shrink back to floating (D-65). */
  setWindowState(to: 'expand' | 'shrink'): Promise<void>
  openExternal(url: string): Promise<void>
  copyText(text: string): Promise<void>

  // D-110: Plans. Windows send ids and form fields; main checks them.
  /** D-123: starts watching what the user clicks, or one step of a routine again. */
  teachStart(routineId?: string, index?: number): Promise<boolean>
  teachSave(form: TeachSave): Promise<boolean>
  teachDiscard(): Promise<void>
  playRoutine(id: string): Promise<{ chatId: string; answerId: string } | null>
  removeRoutine(id: string): Promise<void>
  /** "Do the next step": presses one control. 'ask' when it wants a second press first. */
  doNextStep(answerId: string, sure?: boolean): Promise<'ask' | null>
  onBubbleWatching(cb: (count: number | null) => void): () => void
  plans(): Promise<PlansPage>
  newRecipe(form: NewRecipe): Promise<boolean>
  recipeAction(id: string, action: 'on' | 'off' | 'run' | 'remove' | 'time', time?: string): Promise<PlansPage>
  newGoal(draft: GoalDraft): Promise<string | null>
  goalAction(id: string, action: 'pause' | 'resume' | 'done' | 'drop' | 'add', step?: { title: string; due?: string }): Promise<PlansPage>
  stepAction(id: string, action: 'tick' | 'untick' | 'remove' | 'date' | 'otty', date?: string): Promise<PlansPage>
  /** The edits made on a recipe or goal card before its yes. */
  editCard(confirmId: string, edit: { time?: string; goal?: GoalDraft }): Promise<boolean>
  onPlans(cb: () => void): () => void

  /** Opens the Pick up text window for a picture. */
  pickUpText(dataUrl: string): Promise<void>
  pickupPicture(): Promise<PickupPicture | null>
  /** The words in the picture. Null if reading it failed. */
  pickupRead(): Promise<OcrLine[] | null>
  closePickup(): Promise<void>

  /** Copy a drawing as a picture, or save it as PNG or PDF (through the Mac's save dialog). */
  exportDrawing(d: DrawingExport, how: 'copy' | 'png' | 'pdf'): Promise<DrawingResult>
  /** A made picture in the chat on show (D-120), or null when it's gone. */
  picture(answerId: string, pictureId: string): Promise<PictureData | null>
  /** Saves the key for whoever makes pictures. */
  savePictureKey(key: string): Promise<PublicSettings>
  /** A page drawn in the hidden window, as a PNG, or null when it couldn't be (D-120). */
  drawPage(html: string, size: PageSize): Promise<{ dataUrl: string; width: number; height: number } | null>
  /** Opens the bigger view: a picture, or slides (full screen when `present`). */
  showDrawing(v: DrawingView): Promise<void>
  /** Keep (or put back) a chart or drawing from an answer in the chat on show, by its place (Pebbles, step 1). */
  keepPebble(answerId: string, index: number, keep: boolean): Promise<boolean>
  /** Which of an answer's Pebbles are kept. */
  keptPebbles(answerId: string): Promise<number[]>
  /** What the bigger view shows. */
  viewerContent(): Promise<DrawingView | null>
  closeViewer(): Promise<void>

  closeQuick(): Promise<void>
  /** Hide the quick view and continue the same conversation in the full panel. */
  expandQuick(): Promise<void>
  /** Quick view reports its content height so main can size (and first reveal) the window. */
  quickResize(height: number): void
  quickState(s: QuickState): void

  bubbleMenu(): void
  /** mousedown → 'start', mouseup → 'end'. Main treats an 'end' with no movement as a click. */
  bubbleDrag(phase: 'start' | 'end'): void
  /** Files the bubble registered with `dropFiles`, by id: opens a new chat with them (D-37). */
  feedOtty(ids: string[]): Promise<void>
  /** Text dragged onto the otter: a new chat with it as a highlight from the app it came from (D-37 step 2). */
  feedOttyText(text: string): Promise<void>
  /** Playful or feeding interaction with Otty (pat, tickle, poke, drag, carry). */
  petInteract(action: PetInteraction): void
  /** Recalls Otty back to its pool and resets roaming. */
  petRecall(): Promise<void>
  /** Current mood, safety lock, and any newly triggered emote from main's mood arbiter. */
  onOttyMood(cb: (snapshot: OttyMoodSnapshot) => void): () => void
  /** Current desktop-pet posture, facing, swim parameters, and roaming state. */
  onPetState(cb: (state: PetStateSnapshot) => void): () => void

  onChatEvent(cb: (e: ChatEvent) => void): () => void
  onPanelOpen(cb: (p: PanelOpenPayload) => void): () => void
  onQuickOpen(cb: (p: PanelOpenPayload) => void): () => void
  onBubbleState(cb: (s: BubbleState) => void): () => void
  /** True while Otty is working on something in the background. */
  onBubbleMood(cb: (mood: BubbleMood) => void): () => void
  /** True while an answer is waiting that the user hasn't seen. */
  onBubbleBadge(cb: (on: boolean) => void): () => void
  /** Where the pointer is on the screen, in the pool's own page coordinates, while the pool shows (D-95). */
  onBubbleLook(cb: (at: { x: number; y: number }) => void): () => void
  /** Whether this window is on screen. */
  onWindowVisible(cb: (visible: boolean) => void): () => void
  /** The pool: the panel, with its own Otty, has the user's eyes. */
  onWindowBeside(cb: (beside: boolean) => void): () => void
  /** Which state the Otty window is in: on load and after every Expand or Shrink. */
  onWindowState(cb: (state: WindowState) => void): () => void
  onWindowGlide(cb: (glide: WindowGlide) => void): () => void
  /** The page has drawn the latest glide step at the window's size. */
  windowGlideReady(): void
  /** A page threw while drawing: main writes it down and opens the window again. */
  windowBroke(message: string, stack: string): void
  /** The app menu asking the window to go somewhere or do something on its screen. */
  onFrameCommand(cb: (command: FrameCommand) => void): () => void
  /** Onboarding's practice card is on show (FIRST_RUN): the hotkey in Otty's own window is the practice. */
  setPracticing(on: boolean): Promise<void>
  /** The practice sentence was highlighted and the hotkey pressed: main opens the quick view with it. */
  practiceAsk(): Promise<void>
  /** The hotkey was pressed while the practice card is on show. */
  onPracticeKey(cb: () => void): () => void
  /** The pool's speech box (D-87): its questions from main, and what the user said. Only the `say` view may use these. */
  onSay(cb: (page: SayPage) => void): () => void
  /** D-94: where the paw points, for the point view. */
  /** A page to point at, or null: the paw lets go (it ebbs away before main hides the window). */
  onPoint(cb: (page: PointPage | null) => void): () => void
  /** Read it or Skip, by the look-up's id. Main acts only if it's still waiting on the question the box was shown. */
  sayDecide(id: string, allow: boolean): Promise<void>
  /** Not now: not asked from the pool again. */
  sayDismiss(id: string): Promise<void>
  /** Opens the chat with the card. */
  sayOpen(id: string): Promise<void>
  /** The answer picked, by its place in `SayPage.ask`, or null for Not now. */
  /** D-105: opens the menu of something Otty brought up: Why this?, Less of this, Not now. */
  sayMenu(): Promise<void>
  sayAnswer(index: number | null): Promise<void>
  /** The box's height, so the window fits its words. */
  sayHeight(height: number): void
  // D-124: Otty's den. Null while it's switched off.
  den(): Promise<DenPage | null>
  feedDen(): Promise<DenPage | null>
  addPromise(words: string, everyDay: boolean): Promise<DenPage | null>
  tickPromise(id: string, on: boolean): Promise<DenPage | null>
  dropPromise(id: string): Promise<DenPage | null>
  resetDen(): Promise<DenPage | null>
}

/** A word or phrase saved to practise. */
export interface Phrase {
  id: string
  term: string
  lang: AnswerLanguage
  meaning: string
  example: string
  /** The app it came from, '' when unknown. */
  source: string
  dueAt: number
  /** Days until the next practice after the last answer; 0 before the first. */
  days: number
  ease: number
  seen: number
  knew: number
  createdAt: number
}

export type PracticeAnswer = 'again' | 'good' | 'easy'

/** A fix made to the user's writing more than once: the words only, never the sentence. */
export interface Slip {
  id: number
  lang: string
  was: string
  now: string
  kind: string
  count: number
}

// D-118: Otty docs (and later slides and sheets).

export type DocKind = 'doc' | 'slides' | 'sheet'

export interface OttyDoc {
  id: string
  kind: DocKind
  title: string
  chatId?: string
  /** The version on show: the last one the user made or accepted. */
  current: number
  createdAt: number
  updatedAt: number
}

export interface DocVersionInfo {
  n: number
  madeBy: 'user' | 'otty'
  status: 'current' | 'proposed' | 'accepted' | 'rejected'
  note: string
  at: number
}

export interface DocVersion extends DocVersionInfo {
  docId: string
  base: number
  /** The document's text. */
  body: string
}

export interface DocSummary extends OttyDoc {
  /** A deck's first slide, for its stone. */
  face?: string
  /** Its first words, without Markdown marks. */
  preview: string
  /** How many of Otty's changes wait to be looked at. */
  waiting: number
}

/** Changes Otty suggests, worked out against what's on show. `stale`: the document moved too far to place them. */
export interface DocProposal {
  n: number
  note: string
  changes: Change[]
  stale: boolean
}

export interface DocView {
  doc: OttyDoc
  /** The text on show. */
  body: string
  proposal?: DocProposal
}

/** An answer made a document, or suggested changes to one. */
export interface DocRef {
  id: string
  title: string
  kind: DocKind
  /** The proposed version; absent for a document it made. */
  proposal?: number
}

export type DocExportKind = 'docx' | 'pdf' | 'md' | 'copy' | 'pptx' | 'xlsx' | 'csv'

/** What only the window can make: the page as HTML for the PDF, and drawn blocks as pictures for Word. */
export interface DocExtras {
  html?: string
  pictures?: (DrawingExport | null)[]
  /** The sheet on show, for CSV and Copy. */
  sheet?: number
}

/** D-55: the card under an answer that built a feature. Whether it's been added is read from the features list. */
export interface FeatureCard {
  /** This card, from "building" to "ready". */
  card: string
  id: string
  version: number
  name: string
  icon: string
  about?: string
  uses: Use[]
  state: 'building' | 'ready' | 'failed'
  /** A new version of one already made. */
  update?: boolean
  /** The chat had read outside text, so only the user's words went to the builder. */
  outside?: boolean
}

export interface FeatureSummary {
  id: string
  name: string
  icon: string
  about: string
  uses: Use[]
  version: number
  state: 'draft' | 'on' | 'off' | 'broken'
  versions: { n: number; asked: string; at: number }[]
  notified: number
  asked: number
}

/** A feature's page as drawn, or why it can't be. */
export type FeaturePageView = { tree: FeatureNode } | { broken: string }

export interface FeatureWidget {
  id: string
  name: string
  icon: string
  tree: FeatureNode
}

export type FeatureAction = 'add' | 'dismiss' | 'on' | 'off' | 'remove'
