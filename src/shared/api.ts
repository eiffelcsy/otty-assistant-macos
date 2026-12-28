import type { OttyApi, SettableKey, SettingsUpdate } from './types'
import { MAX_PAGE_HTML, PAGE_SIZES } from './page'
import { PICTURE_SERVICES } from './pictures'
import { PROMISE_CHARS } from './den'
import { validLookAfterMe } from './care'
import { validTiles } from './tiles'
import { validWidgets } from './homeWidgets'
import { cleanShelf } from './pebbles'
import { isMorningTime } from './morning'
import { heldKeys, HOTKEYS } from './hotkeys'
import { TEXT_SIZES } from './textSize'
import { UI_LANGUAGES } from './i18n'

// D-90 stage 3: the one table of what a window may ask of main. Each channel names its method on `window.otty`, the
// views that may use it and a guard per argument; each event names its method too. Main checks against it
// (`ipc/check.ts`), the preload is built from it, and `OttyApi` must match it method for method (below), so the
// same table can be served over a socket later. Everything that crosses is plain JSON (`plain`).

export type View = 'bubble' | 'panel' | 'quick' | 'pickup' | 'viewer' | 'say' | 'point'
export type Guard = (x: unknown) => boolean

export const id: Guard = (x) => typeof x === 'string' && x.length > 0 && x.length <= 200
export const text =
  (max: number): Guard =>
  (x) =>
    typeof x === 'string' && x.length <= max
export const bool: Guard = (x) => typeof x === 'boolean'
export const num =
  (min: number, max: number): Guard =>
  (x) =>
    typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max
export const int =
  (min: number, max: number): Guard =>
  (x) =>
    Number.isInteger(x) && num(min, max)(x)
export const oneOf =
  (...values: unknown[]): Guard =>
  (x) =>
    values.includes(x)
export const optional =
  (g: Guard): Guard =>
  (x) =>
    x === undefined || x === null || g(x)
export const record: Guard = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)
export const list =
  (g: Guard, max: number): Guard =>
  (x) =>
    Array.isArray(x) && x.length <= max && x.every(g)
/** For an argument main checks properly further on (`cleanCap`, `validExport`, `registerFiles`). */
export const checkedLater: Guard = () => true

/** An Electron accelerator as the shortcut recorder writes it: "Alt+Shift+Space". */
const hotkey: Guard = (x) => typeof x === 'string' && /^[A-Za-z0-9+]{1,60}$/.test(x)

const bestModel: Guard = (x) => {
  if (!record(x)) return false
  const { baseUrl, apiFormat, model, ...rest } = x as Record<string, unknown>
  const filled = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
  return !Object.keys(rest).length && filled(baseUrl, 2000) && filled(model, 200) && oneOf('auto', 'openai', 'anthropic')(apiFormat)
}

/**
 * What Settings may change one at a time (D-61), each with its check. The connection isn't here: it goes through
 * `settings:save`, which tests it. `monthlyCap` is cleaned by `cleanCap` as it's saved.
 */
export const SETTABLE = {
  showBubble: bool,
  speaks: bool,
  morningNote: (x) => x === null || isMorningTime(x),
  deadlineNudge: oneOf(null, 1, 2, 3),
  lookAfterMe: validLookAfterMe,
  // A window can only reset it: main does the counting.
  quieted: (x) => typeof x === 'object' && x !== null && !Array.isArray(x) && Object.keys(x).length === 0,
  keepAwake: bool,
  notifyDone: bool,
  openAtLogin: bool,
  thinking: bool,
  picturesService: oneOf(...PICTURE_SERVICES),
  picturesModel: text(100),
  picturesAddress: text(2000),
  bestModel: (x) => x === null || bestModel(x),
  shareAppContext: bool,
  pointPicture: bool,
  rememberChats: bool,
  learn: bool,
  keepChats: oneOf('30d', '1y', 'forever'),
  homeLanguage: oneOf(null, 'zh-HK'),
  languageSwitch: oneOf(null, true, false),
  askHotkey: hotkey,
  snapHotkey: hotkey,
  screenHotkey: hotkey,
  // Held while talking (D-98), so it needs a key that can be.
  talkHotkey: (x) => hotkey(x) && heldKeys(x as string).length > 0,
  talkLanguage: oneOf('en', 'yue'),
  textSize: oneOf(...TEXT_SIZES),
  uiLanguage: oneOf(...UI_LANGUAGES),
  monthlyCap: checkedLater,
  capNoticed: (x) => typeof x === 'string' && /^\d{4}-\d{2}$/.test(x),
  myTiles: validTiles,
  homeWidgets: validWidgets,
  petMode: oneOf('roam', 'pool', 'quiet'),
  petCaretPeek: bool,
  den: bool
} as const satisfies Record<SettableKey, Guard>

/**
 * What `settings:save` may change: the SETTABLE keys, the connection (main tests it), onboarding and Pause. Any other
 * key is refused, so a window can't write main's own fields (`apiKeys`, `windowBounds`).
 */
const SAVABLE: Partial<Record<keyof SettingsUpdate, Guard>> = {
  ...SETTABLE,
  apiFormat: oneOf('auto', 'openai', 'anthropic'),
  baseUrl: text(2000),
  model: text(200),
  apiKey: text(2000),
  bestApiKey: text(2000),
  onboarded: bool,
  workPaused: bool,
  workPausedUntil: checkedLater // cleaned by `cleanPauseEnd` as it's saved
}

const savable: Guard = (x) => record(x) && Object.entries(x as object).every(([k, v]) => Object.hasOwn(SAVABLE, k) && SAVABLE[k as keyof SettingsUpdate]!(v))

/** What `connections:connect` may send (D-54): a built-in's fields, or one of the user's own. Unknown keys are refused. */
export const connectRequest: Guard = (x) => {
  if (!record(x)) return false
  const r = x as Record<string, unknown>
  const only = (allowed: string[]) => Object.keys(r).every((k) => allowed.includes(k))
  const str = (max: number) => (v: unknown) => typeof v === 'string' && v.length <= max
  switch (r.kind) {
    case 'apple':
    case 'google':
    case 'gmail':
    case 'applemail':
    case 'microsoft':
    case 'slack':
      return only(['kind'])
    case 'canvas':
      return only(['kind', 'url', 'token']) && str(2000)(r.url) && str(2000)(r.token)
    case 'notion':
      return only(['kind', 'token']) && str(2000)(r.token)
    case 'mcp':
      return only(['kind', 'name', 'url', 'auth', 'token']) && str(100)(r.name) && str(2000)(r.url) && oneOf('none', 'token', 'oauth')(r.auth) && optional(str(2000))(r.token)
    default:
      return false
  }
}

const CHAT: View[] = ['panel', 'quick']
const PANEL: View[] = ['panel']
const featureEvent: Guard = (x) => typeof x === 'string' && /^[\w.:-]{1,40}$/.test(x)
const smallJson: Guard = (x) => x !== undefined && (JSON.stringify(x)?.length ?? Infinity) <= 2_000
const LANGUAGE = oneOf('en', 'zh-HK')

/** Every channel a window may use. The preload's channels must all be here (a rule test checks). */
export const CHANNELS = {
  'settings:get': { method: 'getSettings', views: CHAT, args: [] },
  'settings:save': { method: 'saveSettings', views: CHAT, args: [savable] },
  'settings:set': { method: 'setSetting', views: PANEL, args: [oneOf(...Object.keys(SETTABLE)), (x) => x !== undefined] },
  'grants:remove': { method: 'removeGrant', views: PANEL, args: [oneOf('read_page', 'open_url'), text(260)] },
  // D-101: your data goes with you. Main shows the Mac's panels and keeps the paths; a passphrase is never logged.
  'data:backup': { method: 'backUpData', views: PANEL, args: [text(1000)] },
  'data:restore-pick': { method: 'pickBackup', views: PANEL, args: [] },
  'data:restore-look': { method: 'lookAtBackup', views: PANEL, args: [id, text(1000)] },
  'data:restore': { method: 'restoreBackup', views: PANEL, args: [id, text(1000)] },
  'data:export': { method: 'exportData', views: PANEL, args: [] },
  'data:reveal': { method: 'revealData', views: PANEL, args: [id] },
  'settings:counts': { method: 'settingsCounts', views: PANEL, args: [] },
  'onboarding:copied-key': { method: 'copiedKey', views: PANEL, args: [oneOf('deepseek', 'claude', 'openai')] },
  'settings:test': { method: 'testConnection', views: PANEL, args: [] },
  'permissions:get': { method: 'getPermissions', views: PANEL, args: [] },
  'permissions:open': { method: 'openPermissionSettings', views: CHAT, args: [oneOf('accessibility', 'screen', 'calendars', 'automation', 'microphone', 'speech', 'dictation')] },
  'app:relaunch': { method: 'relaunch', views: PANEL, args: [] },
  'usage:get': { method: 'getUsage', views: PANEL, args: [] },
  'diagnostics:get': { method: 'getDiagnostics', views: PANEL, args: [] },
  // D-79: Send feedback and the log folder. D-80: a free shortcut for one that's taken.
  'help:feedback': { method: 'feedbackPreview', views: PANEL, args: [text(4000), bool] },
  'help:send': { method: 'sendFeedback', views: PANEL, args: [text(4000), bool] },
  'help:logs': { method: 'openLogFolder', views: PANEL, args: [] },
  'hotkeys:suggest': { method: 'suggestHotkey', views: PANEL, args: [oneOf(...HOTKEYS)] },
  'folders:list': { method: 'folders', views: PANEL, args: [] },
  'folders:pick': { method: 'pickFolder', views: CHAT, args: [] },
  'folders:change': { method: 'setFolderChange', views: CHAT, args: [id, bool] },
  'folders:remove': { method: 'removeFolder', views: PANEL, args: [id] },
  'connections:list': { method: 'connections', views: CHAT, args: [] },
  'connections:connect': { method: 'connect', views: CHAT, args: [connectRequest] },
  'connections:cancel': { method: 'cancelConnect', views: CHAT, args: [] },
  'connections:tool': { method: 'setConnectionTool', views: PANEL, args: [id, text(200), bool] },
  'connections:recheck': { method: 'recheckConnection', views: PANEL, args: [id] },
  'connections:writes': { method: 'setConnectionWrites', views: PANEL, args: [id, bool] },
  'connections:sign-in': { method: 'signInAgain', views: PANEL, args: [id] },
  'connections:remove': { method: 'removeConnection', views: PANEL, args: [id] },
  // D-73: Otty's own calendar. Main checks each field and the ranges (`ipc/calendar.ts`).
  'calendar:range': { method: 'calendarRange', views: PANEL, args: [num(0, 8.64e15), num(0, 8.64e15)] },
  'calendar:save': { method: 'saveEvent', views: PANEL, args: [checkedLater] },
  'calendar:remove': { method: 'removeEvent', views: PANEL, args: [id] },
  // D-77: the Pouch (`ipc/pouch.ts`). Main looks each Pebble up by its answer and place; a shelf name is checked here.
  // D-55: your features (`ipc/features.ts`). A window sends ids, event names and small JSON; main draws nothing itself.
  'features:list': { method: 'features', views: CHAT, args: [] },
  'features:view': { method: 'featureView', views: CHAT, args: [id, (x) => x === null || int(1, 1_000_000)(x)] },
  'features:event': { method: 'featureEvent', views: CHAT, args: [id, (x) => x === null || int(1, 1_000_000)(x), featureEvent, smallJson] },
  'features:change': { method: 'changeFeature', views: CHAT, args: [id, oneOf('add', 'dismiss', 'on', 'off', 'remove'), int(1, 1_000_000)] },
  'features:widgets': { method: 'featureWidgets', views: PANEL, args: [] },
  'pouch:list': { method: 'pouch', views: PANEL, args: [] },
  'pouch:shelf': { method: 'setShelf', views: PANEL, args: [id, int(0, 100), (x) => cleanShelf(x) !== undefined] },
  'pouch:drop': { method: 'putBack', views: PANEL, args: [id, int(0, 100)] },
  'pouch:undo-drop': { method: 'undoPutBack', views: PANEL, args: [id, int(0, 100)] },
  'pouch:check': { method: 'checkKept', views: PANEL, args: [id, int(0, 100), int(-1, 100), bool] },
  'pouch:do': { method: 'doKept', views: PANEL, args: [id, int(0, 100)] },
  'pouch:forget': { method: 'forgetPouch', views: PANEL, args: [] },
  'pouch:search': { method: 'searchPouch', views: PANEL, args: [text(200)] },
  'pouch:prepare': { method: 'prepareKept', views: PANEL, args: [id, int(-1, 100), record] },
  'pouch:drag': { method: 'dragKept', send: true, views: PANEL, args: [id, int(-1, 100)] },
  'pouch:save': { method: 'saveKept', views: PANEL, args: [id, int(-1, 100), record] },
  'pouch:ask': { method: 'askKept', views: PANEL, args: [id, int(0, 100)] },
  'pouch:refresh': { method: 'refreshKept', views: PANEL, args: [id, int(0, 100)] },
  'pouch:take': { method: 'takeFresh', views: PANEL, args: [id, int(0, 100), bool] },
  // D-118: documents (`ipc/docs.ts`). A window sends ids and its own typing; main looks everything else up.
  'docs:list': { method: 'listDocs', views: PANEL, args: [] },
  'docs:get': { method: 'getDoc', views: PANEL, args: [id] },
  'docs:save': { method: 'saveDoc', views: PANEL, args: [id, text(2_000_000), int(0, Number.MAX_SAFE_INTEGER), optional(bool)] },
  'docs:decide': { method: 'decideDoc', views: PANEL, args: [id, int(0, Number.MAX_SAFE_INTEGER), list(text(40), 5_000), bool] },
  'docs:versions': { method: 'docVersions', views: PANEL, args: [id] },
  'docs:version': { method: 'docVersion', views: PANEL, args: [id, int(0, Number.MAX_SAFE_INTEGER)] },
  'docs:restore': { method: 'restoreDoc', views: PANEL, args: [id, int(0, Number.MAX_SAFE_INTEGER)] },
  'docs:rename': { method: 'renameDoc', views: PANEL, args: [id, text(200)] },
  'docs:create': { method: 'createDoc', views: PANEL, args: [oneOf('doc', 'slides', 'sheet'), optional(id), optional(int(0, 100))] },
  'docs:remove': { method: 'removeDoc', views: PANEL, args: [id] },
  'docs:undo-remove': { method: 'undoRemoveDoc', views: PANEL, args: [id] },
  // The extras are checked as they're used (`validExport`).
  'docs:export': { method: 'exportDoc', views: PANEL, args: [id, oneOf('docx', 'pdf', 'md', 'copy', 'pptx', 'xlsx', 'csv'), optional(record)] },
  'docs:reveal': { method: 'revealExport', views: PANEL, args: [] },
  'docs:chat': { method: 'docChat', views: PANEL, args: [id, bool, optional(text(8_000))] },
  'docs:from-file': { method: 'sheetFromFile', views: PANEL, args: [id] },
  'chat:send': { method: 'sendMessage', views: CHAT, args: [text(200_000), list(record, 50), optional(record)] },
  'chat:stop': { method: 'stop', views: CHAT, args: [] },
  'chat:reset': { method: 'resetChat', views: CHAT, args: [] },
  'chats:list': { method: 'listChats', views: PANEL, args: [] },
  'chats:open': { method: 'openChat', views: CHAT, args: [id, optional(id)] },
  'chats:search': { method: 'searchChats', views: PANEL, args: [text(2_000)] },
  'chats:meaning': { method: 'searchMeaning', views: PANEL, args: [text(2_000)] },
  'chats:delete': { method: 'deleteChat', views: PANEL, args: [id] },
  'chats:clear': { method: 'clearChats', views: PANEL, args: [] },
  'chat:ready': { method: 'chatReady', send: true, views: CHAT, args: [] },
  'chat:confirm': { method: 'respondConfirm', views: CHAT, args: [id, bool, optional(bool)] },
  'chat:rewind-plan': { method: 'rewindPlan', views: CHAT, args: [id] },
  'chat:rewind': { method: 'rewind', views: CHAT, args: [id, list(id, 50), oneOf('retry', 'edit'), optional(oneOf('shorter', 'simpler', 'detail'))] },
  'chat:learn': { method: 'setChatLearn', views: CHAT, args: [bool] },
  'chat:explain': { method: 'explain', views: CHAT, args: [text(500), text(50_000), optional(LANGUAGE)] },
  'steps:run': { method: 'runStep', views: CHAT, args: [id, int(0, 100), optional(bool)] },
  'steps:start': { method: 'startFirstStep', views: CHAT, args: [id, bool] },
  'steps:show': { method: 'showStep', views: CHAT, args: [id, int(0, 100)] },
  'steps:look': { method: 'lookStep', views: CHAT, args: [id, int(0, 100), bool] },
  'steps:spots': { method: 'stepSpots', views: CHAT, args: [id] },
  'steps:press': { method: 'pressStep', views: CHAT, args: [id, int(0, 100), optional(bool)] },
  'steps:guide': { method: 'guideMe', views: CHAT, args: [id] },
  'steps:show-stop': { method: 'stopShowing', views: CHAT, args: [] },
  'steps:tick': { method: 'tickStep', views: CHAT, args: [id, int(0, 100), bool] },
  'steps:check': { method: 'checkStep', views: CHAT, args: [id, int(0, 100)] },
  'steps:stuck': { method: 'stuckOnStep', views: CHAT, args: [id, int(0, 100)] },
  'pebbles:keep': { method: 'keepPebble', views: CHAT, args: [id, int(0, 100), bool] },
  'pebbles:kept': { method: 'keptPebbles', views: CHAT, args: [id] },
  // D-110: Plans (`ipc/plans.ts`). Forms and card edits are checked by `core/recipes` and `core/goals`.
  // D-123: routines.
  'teach:start': { method: 'teachStart', views: CHAT, args: [optional(id), optional(int(0, 100))] },
  'teach:save': { method: 'teachSave', views: PANEL, args: [record] },
  'teach:discard': { method: 'teachDiscard', views: PANEL, args: [] },
  'routine:play': { method: 'playRoutine', views: PANEL, args: [id] },
  'routine:remove': { method: 'removeRoutine', views: PANEL, args: [id] },
  'steps:next': { method: 'doNextStep', views: CHAT, args: [id, optional(bool)] },
  'plans:get': { method: 'plans', views: PANEL, args: [] },
  'plans:new-recipe': { method: 'newRecipe', views: PANEL, args: [record] },
  'plans:recipe': { method: 'recipeAction', views: PANEL, args: [id, oneOf('on', 'off', 'run', 'remove', 'time'), optional(text(5))] },
  'plans:new-goal': { method: 'newGoal', views: PANEL, args: [record] },
  'plans:goal': { method: 'goalAction', views: PANEL, args: [id, oneOf('pause', 'resume', 'done', 'drop', 'add'), optional(record)] },
  'plans:step': { method: 'stepAction', views: PANEL, args: [id, oneOf('tick', 'untick', 'remove', 'date', 'otty'), optional(text(10))] },
  'chat:edit-card': { method: 'editCard', views: CHAT, args: [id, record] },
  'activity:list': { method: 'listActivity', views: PANEL, args: [] },
  'activity:stop': { method: 'stopActivity', views: PANEL, args: [id] },
  'activity:answer': { method: 'answerActivity', views: PANEL, args: [id, bool] },
  'activity:retry': { method: 'retryActivity', views: PANEL, args: [id] },
  'activity:resume': { method: 'resumeActivity', views: PANEL, args: [id] },
  'activity:open': { method: 'openActivity', views: PANEL, args: [id] },
  'activity:open-work': { method: 'openWork', views: PANEL, args: [id] },
  'activity:seen': { method: 'seenActivity', views: PANEL, args: [] },
  'logbook:get': { method: 'logbook', views: PANEL, args: [oneOf('wait', 'next', 'all', 'sent', 'changed', 'noted'), text(200)] },
  'logbook:entry': { method: 'logbookEntry', views: PANEL, args: [id] },
  'logbook:undo': { method: 'undoChange', views: PANEL, args: [id] },
  'logbook:note': { method: 'noteJob', views: PANEL, args: [id, text(500)] },
  // D-116 (`ipc/why.ts`): ids only; main works the plan out again before it runs.
  'why:get': { method: 'why', views: CHAT, args: [oneOf('action', 'memory', 'run'), id] },
  'rewind:plan': { method: 'planUndo', views: CHAT, args: [oneOf('action', 'run', 'day', 'from', 'memory'), id, list(id, 500)] },
  'rewind:run': { method: 'runUndo', views: CHAT, args: [oneOf('action', 'run', 'day', 'from', 'memory'), id, list(id, 500)] },
  'home:get': { method: 'home', views: PANEL, args: [] },
  // ROADMAP 4.11 and 5.6 (`ipc/writing.ts`). Main looks up the answer and the meaning; windows send ids and terms.
  'slips:learn': { method: 'learnSlips', views: CHAT, args: [id, list(int(0, 10_000), 1_000)] },
  'slips:list': { method: 'listSlips', views: PANEL, args: [] },
  'slips:remove': { method: 'removeSlip', views: PANEL, args: [int(0, Number.MAX_SAFE_INTEGER)] },
  'phrases:list': { method: 'listPhrases', views: CHAT, args: [] },
  'phrases:save': { method: 'savePhrase', views: CHAT, args: [id, LANGUAGE] },
  'phrases:remove': { method: 'removePhrase', views: CHAT, args: [id] },
  'phrases:answer': { method: 'answerPhrase', views: PANEL, args: [id, oneOf('again', 'good', 'easy')] },
  'home:day': { method: 'homeDay', views: PANEL, args: [bool] },
  // D-105b: Look after me, and what's prepared. Windows send ids only.
  'care:lately': { method: 'careLately', views: PANEL, args: [] },
  'care:less': { method: 'careLess', views: PANEL, args: [int(0, Number.MAX_SAFE_INTEGER)] },
  'ready:list': { method: 'readyList', views: PANEL, args: [] },
  'ready:open': { method: 'readyOpen', views: PANEL, args: [id] },
  'ready:act': { method: 'readyAct', views: PANEL, args: [id, text(40)] },
  'memory:list': { method: 'listMemories', views: PANEL, args: [] },
  'memory:add': { method: 'addMemory', views: PANEL, args: [text(2_000)] },
  'memory:update': { method: 'updateMemory', views: PANEL, args: [int(0, Number.MAX_SAFE_INTEGER), record] },
  'memory:remove': { method: 'removeMemory', views: PANEL, args: [int(0, Number.MAX_SAFE_INTEGER)] },
  'memory:clear': { method: 'clearMemories', views: PANEL, args: [] },
  'chat:undo-receipt': { method: 'undoReceipt', views: CHAT, args: [id, int(0, 100)] },
  'chat:open-receipt': { method: 'openReceipt', views: CHAT, args: [id, int(0, 100)] },
  'chat:draft': { method: 'setDraft', send: true, views: CHAT, args: [text(20_000), text(40)] },
  'memory:undo': { method: 'undoMemory', views: CHAT, args: [id, int(0, Number.MAX_SAFE_INTEGER)] },
  'memory:open': { method: 'openMemories', views: CHAT, args: [] },
  'files:pick': { method: 'pickFiles', views: CHAT, args: [] },
  // The bubble too: files dropped on the otter (D-37).
  'files:register': { method: 'dropFiles', views: [...CHAT, 'bubble'], args: [checkedLater] },
  'files:read': { method: 'readFile', views: CHAT, args: [id] },
  'files:discard': { method: 'discardFile', views: CHAT, args: [id] },
  'hidden:show': { method: 'hiddenLines', views: CHAT, args: [id] },
  'capture:selection': { method: 'captureSelection', views: PANEL, args: [] },
  'capture:screenshot': { method: 'captureScreenshot', views: PANEL, args: [] },
  'panel:close': { method: 'closePanel', views: PANEL, args: [] },
  'window:state': { method: 'setWindowState', views: PANEL, args: [oneOf('expand', 'shrink')] },
  'window:broke': { method: 'windowBroke', send: true, views: [...CHAT, 'bubble', 'pickup', 'viewer', 'say', 'point'], args: [text(500), text(4000)] },
  'window:glide-ready': { method: 'windowGlideReady', send: true, views: PANEL, args: [] },
  'shell:open': { method: 'openExternal', views: CHAT, args: [text(8_000)] },
  'clipboard:write': { method: 'copyText', views: [...CHAT, 'pickup'], args: [text(1_000_000)] },
  'pickup:open': { method: 'pickUpText', views: CHAT, args: [text(50_000_000)] },
  'pickup:picture': { method: 'pickupPicture', views: ['pickup'], args: [] },
  'pickup:read': { method: 'pickupRead', views: ['pickup'], args: [] },
  'pickup:close': { method: 'closePickup', views: ['pickup'], args: [] },
  'drawing:export': { method: 'exportDrawing', views: CHAT, args: [checkedLater, oneOf('copy', 'png', 'pdf')] },
  'drawing:show': { method: 'showDrawing', views: CHAT, args: [checkedLater] },
  'pictures:get': { method: 'picture', views: CHAT, args: [id, id] },
  'pictures:key': { method: 'savePictureKey', views: PANEL, args: [text(2000)] },
  'drawing:page': { method: 'drawPage', views: CHAT, args: [text(MAX_PAGE_HTML), oneOf(...Object.keys(PAGE_SIZES))] },
  'viewer:content': { method: 'viewerContent', views: ['viewer'], args: [] },
  'viewer:close': { method: 'closeViewer', views: ['viewer'], args: [] },
  // D-87: the pool's speech box sends back only a look-up's id and the answer; main finds the question it was shown.
  'say:decide': { method: 'sayDecide', views: ['say'], args: [id, bool] },
  'say:dismiss': { method: 'sayDismiss', views: ['say'], args: [id] },
  'say:open': { method: 'sayOpen', views: ['say'], args: [id] },
  'say:menu': { method: 'sayMenu', views: ['say'], args: [] },
  'say:answer': { method: 'sayAnswer', views: ['say'], args: [optional(int(0, 9))] },
  'say:height': { method: 'sayHeight', send: true, views: ['say'], args: [num(0, 2000)] },
  // FIRST_RUN: onboarding's practice card. Main sends the practice sentence itself, never the window's words.
  'practice:set': { method: 'setPracticing', views: PANEL, args: [bool] },
  'practice:ask': { method: 'practiceAsk', views: PANEL, args: [] },
  'quick:close': { method: 'closeQuick', views: ['quick'], args: [] },
  'quick:expand': { method: 'expandQuick', views: ['quick'], args: [] },
  'quick:resize': { method: 'quickResize', send: true, views: ['quick'], args: [num(0, 10_000)] },
  'quick:state': { method: 'quickState', send: true, views: ['quick'], args: [record] },
  'bubble:menu': { method: 'bubbleMenu', send: true, views: ['bubble'], args: [] },
  'bubble:drag': { method: 'bubbleDrag', send: true, views: ['bubble'], args: [oneOf('start', 'end')] },
  'bubble:feed': { method: 'feedOtty', views: ['bubble'], args: [list(id, 5)] },
  'bubble:feed-text': { method: 'feedOttyText', views: ['bubble'], args: [text(200_000)] },
  'pet:interact': { method: 'petInteract', send: true, views: ['bubble', 'panel'], args: [oneOf('pat', 'tickle', 'poke', 'feed-over', 'feed-leave', 'feed-drop', 'carry-start', 'carry-end', 'greet', 'listen')] },
  'pet:recall': { method: 'petRecall', views: ['bubble', 'panel'], args: [] },
  // D-124: Otty's den (`ipc/den.ts`).
  'den:get': { method: 'den', views: PANEL, args: [] },
  'den:eat': { method: 'feedDen', views: PANEL, args: [] },
  'den:promise': { method: 'addPromise', views: PANEL, args: [text(PROMISE_CHARS), bool] },
  'den:tick': { method: 'tickPromise', views: PANEL, args: [id, bool] },
  'den:drop': { method: 'dropPromise', views: PANEL, args: [id] },
  'den:reset': { method: 'resetDen', views: PANEL, args: [] }
} as const satisfies Record<string, ChannelSpec>

export type Channel = keyof typeof CHANNELS

interface ChannelSpec {
  /** Its method on `window.otty`. */
  method: keyof OttyApi
  /** Fire and forget (`ipcRenderer.send`), with no reply. */
  send?: true
  views: readonly View[]
  args: readonly Guard[]
}

/**
 * What main sends to windows, each with its method on `window.otty`. `held` events are kept by the preload until a
 * page subscribes, because a capture can arrive before the page has loaded.
 */
export const EVENTS = {
  'chat:event': { method: 'onChatEvent' },
  'panel:open': { method: 'onPanelOpen', held: true },
  'quick:open': { method: 'onQuickOpen', held: true },
  'say:show': { method: 'onSay', held: true },
  'point:show': { method: 'onPoint', held: true },
  'activity:changed': { method: 'onActivity' },
  'logbook:changed': { method: 'onLogbook' },
  'features:changed': { method: 'onFeaturesChanged' },
  'settings:changed': { method: 'onSettings' },
  'bubble:state': { method: 'onBubbleState' },
  'bubble:mood': { method: 'onBubbleMood' },
  'bubble:badge': { method: 'onBubbleBadge' },
  'bubble:watching': { method: 'onBubbleWatching' },
  'bubble:look': { method: 'onBubbleLook' },
  'otty:mood': { method: 'onOttyMood' },
  'pet:state': { method: 'onPetState' },
  'window:visible': { method: 'onWindowVisible' },
  'window:beside': { method: 'onWindowBeside' },
  'window:state': { method: 'onWindowState' },
  'window:glide': { method: 'onWindowGlide' },
  'docs:changed': { method: 'onDocs' },
  'plans:changed': { method: 'onPlans' },
  'frame:command': { method: 'onFrameCommand' },
  'practice:key': { method: 'onPracticeKey' },
  'files:progress': { method: 'onFileProgress' }
} as const satisfies Record<string, { method: keyof OttyApi; held?: true }>

export type Event = keyof typeof EVENTS

// `OttyApi` and the table must agree: every method has a channel or an event, and no entry names a method that
// isn't there. A sent channel's method returns nothing; an asked one's returns a Promise.
type Entry = (typeof CHANNELS)[Channel]
type Asked = Exclude<Entry, { send: true }>['method']
type Sent = Extract<Entry, { send: true }>['method']
type Methods = Entry['method'] | (typeof EVENTS)[Event]['method']
type Agrees = [Exclude<keyof OttyApi, Methods>, { [K in Asked]: ReturnType<OttyApi[K]> extends Promise<unknown> ? never : K }[Asked], { [K in Sent]: ReturnType<OttyApi[K]> extends void ? never : K }[Sent]]
const agrees: Agrees extends [never, never, never] ? true : Agrees = true
// oxlint-disable-next-line typescript/no-meaningless-void-operator -- `agrees` is only there for its type
void agrees

/**
 * Plain JSON: what a socket could carry as it is. No `Buffer`, typed array, `Date`, `Map`, class instance, NaN or
 * Infinity, and nothing nested past 32 levels (structured clone would carry them over IPC, so main checks).
 */
export function plain(x: unknown, depth = 0): boolean {
  if (x === null || x === undefined || typeof x === 'string' || typeof x === 'boolean') return true
  if (typeof x === 'number') return Number.isFinite(x)
  if (typeof x !== 'object' || depth > 32) return false
  if (Array.isArray(x)) return x.every((v) => plain(v, depth + 1))
  const proto = Object.getPrototypeOf(x)
  return (proto === Object.prototype || proto === null) && Object.values(x).every((v) => plain(v, depth + 1))
}
