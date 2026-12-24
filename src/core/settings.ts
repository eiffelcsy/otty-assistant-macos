import type { Grant, PublicSettings, SettingsUpdate, WindowState } from '../shared/types'
import { SETTABLE } from '../shared/api'
import { defaultHomeLanguage } from './language'
import { profileFor } from './providers/profiles'
import { serviceAt, type ServiceId } from '../shared/services'
import { cleanCap } from '../shared/cap'
import type { PictureService } from '../shared/pictures'
import { PICTURE_PRESETS } from '../shared/pictures'
import { createHmac, randomBytes } from 'crypto'
import { cleanPauseEnd } from '../shared/pauseUntil'
import { HOME_WIDGETS } from '../shared/homeWidgets'
import type { SavedConnection } from './connections/types'
import type { NudgeState } from './nudge'
import type { CareState } from './care'
import { setUiLanguage, uiLanguage, uiLanguageFor } from '../shared/i18n'

// The settings and the keys, over a small backend (D-45 step 3). The Mac's, in `settingsOnMac.ts`, is plugged in by
// `core.ts`, so this module, and the tool loop that reads it, never import electron.

/** Where secrets are locked. The Mac's is the Keychain, through `safeStorage`; a locked value is base64. */
export interface Keychain {
  available(): boolean
  lock(plain: string): string
  /** Throws when the Keychain won't open it. */
  unlock(locked: string): string
}

export interface SettingsBackend {
  /** The saved settings file's text, or null on first run. */
  read(): string | null
  write(text: string): void
  /** Moves a file that can't be read out of the way, so saving again doesn't replace it. */
  setAside(): void
  keychain: Keychain
  /** The Mac's preferred languages, for the first home language. */
  systemLanguages(): string[]
  /** True in the installed app. Development reads `DEEPSEEK_API_KEY` and measures the cache. */
  packaged(): boolean
  /** Launch at login, which macOS owns. Null where it can't be set (development, other systems). */
  loginItem: { get(): boolean; set(on: boolean): void } | null
  /** Secrets handed in by whoever runs Otty, never saved. Only the Node shell's; the app takes them from the Keychain. */
  env?: { apiKey: string | null; dbKey: string }
  /** Resolves once what was written is really on disk. Left out where `write` puts it there itself (D-90: not the brain). */
  stored?(): Promise<void>
}

let backend: SettingsBackend | null = null

/** Plugged in once at launch; a test plugs in its own. Settings are read again from it. */
export function setSettingsBackend(b: SettingsBackend): void {
  backend = b
  cache = null
}

function using(): SettingsBackend {
  if (!backend) throw new Error('Settings were read before their backend was plugged in.')
  return backend
}

/** True in development: a build that isn't the installed app. */
export const isDev = (): boolean => !using().packaged()

interface SavedKey {
  /** Base64 of the safeStorage-encrypted key, or, from an Otty before D-51, of the key itself. */
  enc: string
  plain?: boolean
}

export interface PickedFolder {
  id: string
  path: string
  /** How the model names it. */
  name: string
  change: boolean
}

export interface StoredSettings extends Omit<PublicSettings, 'hasApiKey' | 'needsKey' | 'savedKeys' | 'readsPages' | 'takenHotkeys' | 'databaseFailed' | 'notSaving' | 'dataLocked' | 'openAtLogin' | 'canOpenAtLogin' | 'keychain' | 'uiShown' | 'picturesReady' | 'brainStopped'> {
  /** One per service, so a key only ever goes to the service it belongs to. */
  apiKeys?: Partial<Record<ServiceId, SavedKey>>
  /** D-120: keys for who makes pictures, apart from OpenAI's, which is shared. `host` pins one to its own address. */
  pictureKeys?: Partial<Record<'gemini' | 'custom', SavedKey & { host?: string }>>
  /** The single key from before 0.5, moved into `apiKeys` on load. */
  apiKeyEnc?: string
  apiKeyPlain?: boolean
  bubblePosition?: { x: number; y: number }
  /** Where each state of the Otty window was left (D-65). Main's alone: a window can't set it. */
  windowBounds?: Partial<Record<WindowState, { x: number; y: number; width: number; height: number }>>
  /** "Not now" to moving into Applications (D-53), so it's asked once. */
  moveDeclined?: boolean
  /** D-54: connections, each with its secret locked by the Keychain. Main's alone: never public, never settable. */
  connections?: SavedConnection[]
  /** D-109: the folders the user picked for Otty. Main's alone: never public, never settable, never restored. */
  folders?: PickedFolder[]
  /** D-93: the day the morning note was last made, and its chat. Main's alone. */
  morningMade?: { day: string; chatId: string | null }
  /** Home's Due widget was added once to the lists nobody had changed (D-105). */
  dueWidgetAdded?: boolean
  /** D-97: what the deadline nudge brought up, and the attention budget. Main's alone. */
  nudge?: NudgeState
  /** D-105b: what Look after me and the prepared card keep. Main's alone. */
  care?: CareState
  /** D-101: `otty.db`'s key, locked by the Keychain. Main's alone: never public, never settable, never backed up. */
  dbKey?: string
  /** Keys a restore replaced, kept so a database they locked isn't lost for good. */
  oldDbKeys?: string[]
}

const DEFAULTS: Omit<StoredSettings, 'homeLanguage'> = {
  apiFormat: 'auto',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  thinking: false,
  bestModel: null,
  picturesService: 'off',
  picturesModel: '',
  picturesAddress: '',
  showBubble: true,
  petMode: 'roam',
  petCaretPeek: false,
  den: true,
  askHotkey: 'Alt+Space',
  snapHotkey: 'Alt+Shift+Space',
  screenHotkey: 'Command+Alt+Shift+Space',
  talkHotkey: 'Control+Alt+T',
  talkLanguage: 'en',
  textSize: 1,
  uiLanguage: 'auto',
  grants: [],
  onboarded: false,
  shareAppContext: true,
  rememberChats: true,
  keepChats: '1y',
  learn: true,
  pointPicture: false,
  workPaused: false,
  workPausedUntil: null,
  notifyDone: false,
  monthlyCap: null,
  capNoticed: null,
  homeUsed: false,
  screenAsked: false,
  speaks: true,
  morningNote: null,
  deadlineNudge: null,
  lookAfterMe: null,
  quieted: {},
  keepAwake: false,
  languageSwitch: null,
  myTiles: [],
  // The phrasebook's widget turns on when the first word is saved.
  homeWidgets: HOME_WIDGETS.filter((w) => w !== 'phrases')
}

let cache: StoredSettings | null = null
let takenHotkeys: string[] = []

/** Which shortcuts failed to register, so Settings can say so. */
export function setTakenHotkeys(hotkeys: string[]): void {
  takenHotkeys = hotkeys
}

let databaseFailed: PublicSettings['databaseFailed'] = false
let notSaving = false
let dataLocked = false

let brainStopped = false

/** D-90: the brain stopped too often to be started again. Only the Mac's copy says so. */
export function setBrainStopped(): void {
  brainStopped = true
}

type Facts = Pick<PublicSettings, 'databaseFailed' | 'dataLocked'> & { notSaving: boolean }
let factsChanged: (facts: Facts) => void = () => {}

/** D-90: what only the brain knows about its database, told to the Mac, whose settings the windows see. */
export function onFacts(fn: (facts: Facts) => void): void {
  factsChanged = fn
}

/** `otty.db` couldn't be opened, so nothing in it is kept after a quit and the panel says so. */
export function setDatabaseFailed(why: PublicSettings['databaseFailed'] = true): void {
  databaseFailed = why
  factsChanged({ databaseFailed, dataLocked, notSaving })
}

/** Whether chats are being saved right now. Heard only when it changed. */
export function setSaving(works: boolean): void {
  if (notSaving !== works) return
  notSaving = !works
  factsChanged({ databaseFailed, dataLocked, notSaving })
}

export const isDatabaseFailed = (): boolean => Boolean(databaseFailed)

/** Whether the open `otty.db` is encrypted (D-101), for Privacy to say so truthfully. */
export function setDataLocked(on: boolean): void {
  dataLocked = on
  factsChanged({ databaseFailed, dataLocked, notSaving })
}

function load(): StoredSettings {
  if (cache) return cache
  let saved: Partial<StoredSettings> = {}
  let text: string | null = null
  let rescued = false
  try {
    text = using().read()
    saved = JSON.parse(text ?? '{}')
  } catch (err) {
    console.error('Settings are damaged, so Otty starts again and keeps the old file', err)
    // The one thing that can't be chosen again: without this key every saved chat stays shut (D-101).
    const dbKey = /"dbKey"\s*:\s*"([A-Za-z0-9+/=]+)"/.exec(text ?? '')?.[1]
    if (dbKey) {
      saved = { dbKey }
      rescued = true
    }
    using().setAside()
  }
  // Missing means "never chosen", so follow the Mac's languages. A saved null means the user picked "None".
  const homeLanguage = saved.homeLanguage !== undefined ? saved.homeLanguage : defaultHomeLanguage(using().systemLanguages())
  cache = { ...DEFAULTS, ...saved, homeLanguage }
  // D-105: a new widget appears once for everyone who never changed theirs.
  if (!cache.dueWidgetAdded) {
    if (cache.homeWidgets.join() === 'calendar,today,after,tiles') cache.homeWidgets = [...HOME_WIDGETS]
    // D-110: Goals is new, so a list with everything else on gets it too.
    if (cache.homeWidgets.join() === 'calendar,due,today,after,tiles') cache.homeWidgets = HOME_WIDGETS.filter((w) => w !== 'phrases')
    cache.dueWidgetAdded = true
  }
  setUiLanguage(uiLanguageFor(cache.uiLanguage, using().systemLanguages()))
  // A rescued key is only in memory until it's saved.
  if (rescued) persist()
  moveOldKey(cache)
  lockPlainKeys(cache)
  return cache
}

/** A key an older Otty kept in plain text goes into the Keychain as soon as the Keychain works (D-51). */
function lockPlainKeys(s: StoredSettings): void {
  const plain = Object.values(s.apiKeys ?? {}).filter((k) => k.plain)
  const keychain = using().keychain
  if (!plain.length || !keychain.available()) return
  for (const k of plain) {
    k.enc = keychain.lock(Buffer.from(k.enc, 'base64').toString('utf8'))
    delete k.plain
  }
  persist()
}

/** The old key belonged to whichever service the address pointed at. */
function moveOldKey(s: StoredSettings): void {
  if (!s.apiKeyEnc) return
  s.apiKeys = { ...s.apiKeys, [serviceAt(s.baseUrl)]: { enc: s.apiKeyEnc, ...(s.apiKeyPlain ? { plain: true } : {}) } }
  delete s.apiKeyEnc
  delete s.apiKeyPlain
  persist()
}

/** For development only: the installed app takes keys from the Keychain and nowhere else (D-51). */
const envKey = (s: StoredSettings) => (hostOf(s.baseUrl) === hostOf(load().baseUrl) && using().env?.apiKey) || (isDev() && serviceAt(s.baseUrl) === 'deepseek' && process.env.DEEPSEEK_API_KEY) || null

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : url)

/** Every address Otty doesn't know shares one key slot, so the usual one's key is never lent to a different one. */
const otherCustom = (s: StoredSettings, url: string) => serviceAt(url) === 'custom' && serviceAt(s.baseUrl) === 'custom' && hostOf(url) !== hostOf(s.baseUrl)

function persist(): void {
  using().write(JSON.stringify(cache, null, 2))
}

export function getStored(): StoredSettings {
  return load()
}

/** D-90: takes the top-level keys the other copy of the settings changed (`core/brain/settingsLink.ts`). */
export function mergeStored(patch: Partial<StoredSettings>, gone: string[]): void {
  const s = load()
  Object.assign(s, patch)
  for (const key of gone) Reflect.deleteProperty(s, key)
  if (patch.uiLanguage !== undefined) setUiLanguage(uiLanguageFor(s.uiLanguage, using().systemLanguages()))
  persist()
}

/** Every value in `s` that the Keychain locked. */
export function lockedValues(s: Partial<StoredSettings>): string[] {
  const keys = [...Object.values(s.apiKeys ?? {}), ...Object.values(s.pictureKeys ?? {})].filter((k) => !k.plain).map((k) => k.enc)
  return [...keys, ...(s.connections ?? []).map((c) => c.secret), s.dbKey, ...(s.oldDbKeys ?? [])].filter((v): v is string => Boolean(v))
}

/** See `SettingsBackend.stored`. */
export const settingsStored = (): Promise<void> => using().stored?.() ?? Promise.resolve()

export function getPublic(): PublicSettings {
  const s = load()
  const { apiKeys, apiKeyEnc: _e, apiKeyPlain: _p, bubblePosition: _b, moveDeclined: _m, windowBounds: _w, connections: _c, morningMade: _mm, nudge: _n, care: _cs, dbKey: _d, oldDbKeys: _o, dueWidgetAdded: _dw, pictureKeys: _pk, folders: _f, ...rest } = s
  return {
    ...rest,
    hasApiKey: Boolean(apiKeys?.[serviceAt(s.baseUrl)]) || Boolean(envKey(s)),
    needsKey: profileFor(rest.baseUrl, rest.apiFormat).needsKey,
    readsPages: profileFor(rest.baseUrl, rest.apiFormat).web !== 'off',
    takenHotkeys,
    databaseFailed,
    notSaving,
    dataLocked,
    ...(brainStopped ? { brainStopped } : {}),
    keychain: using().keychain.available(),
    ...loginItem(),
    uiShown: uiLanguage(),
    savedKeys: Object.keys(apiKeys ?? {}) as ServiceId[],
    picturesReady: Boolean(pictureSetup())
  }
}

/** The key saved for the service at `baseUrl` (the usual one, unless the Best model's is asked for). */
export function getApiKey(baseUrl?: string): string | null {
  const s = load()
  const url = baseUrl ?? s.baseUrl
  if (otherCustom(s, url)) return null
  const saved = s.apiKeys?.[serviceAt(url)]
  if (!saved) return envKey({ ...s, baseUrl: url })
  try {
    return saved.plain ? Buffer.from(saved.enc, 'base64').toString('utf8') : using().keychain.unlock(saved.enc)
  } catch (err) {
    console.error('Could not unlock the saved key', err)
    return null
  }
}

/** Who makes pictures, ready to be asked (D-120), or null when nobody is, or a key or address is still missing. */
export function pictureSetup(): { service: Exclude<PictureService, 'off'>; baseUrl: string; model: string; key: string | null } | null {
  const s = load()
  const service = s.picturesService
  if (service === 'off' || !Object.hasOwn(PICTURE_PRESETS, service)) return null
  const preset = PICTURE_PRESETS[service]
  const baseUrl = service === 'custom' ? s.picturesAddress.trim() : preset.baseUrl
  if (!URL.canParse(baseUrl)) return null
  const saved = service === 'openai' ? s.apiKeys?.openai : s.pictureKeys?.[service]
  let key: string | null = null
  if (saved && (service !== 'custom' || s.pictureKeys?.custom?.host === new URL(baseUrl).host)) {
    try {
      key = saved.plain ? Buffer.from(saved.enc, 'base64').toString('utf8') : using().keychain.unlock(saved.enc)
    } catch (err) {
      console.error('Could not unlock the saved key', err)
    }
  }
  return key || service === 'custom' ? { service, baseUrl, model: s.picturesModel.trim() || preset.model, key } : null
}

/** Saves the key for whoever makes pictures now. OpenAI's is the same one the chat would use. */
export function savePictureKey(apiKey: string): PublicSettings {
  const s = load()
  const service = s.picturesService
  const key = apiKey.trim()
  if (service === 'openai') saveKey(s, PICTURE_PRESETS.openai.baseUrl, key)
  else if (service !== 'off') {
    const keys = (s.pictureKeys ??= {})
    if (!key) delete keys[service]
    else if (using().keychain.available()) {
      const host = service === 'custom' && URL.canParse(s.picturesAddress) ? new URL(s.picturesAddress).host : undefined
      keys[service] = { enc: using().keychain.lock(key), ...(host ? { host } : {}) }
    }
  }
  persist()
  return getPublic()
}

/** What the made pictures are locked with (D-120): made from the database's key, so there's only one to lose. */
export function pictureShelfKey(): Buffer | null {
  const got = databaseKey()
  return 'key' in got ? createHmac('sha256', Buffer.from(got.key, 'hex')).update('pictures').digest() : null
}

/** Whether Otty opens at login. macOS is the source of truth, so it's read each time rather than saved. */
function loginItem(): { openAtLogin: boolean; canOpenAtLogin: boolean } {
  const item = using().loginItem
  return { canOpenAtLogin: Boolean(item), openAtLogin: Boolean(item?.get()) }
}

export function update(u: SettingsUpdate): PublicSettings {
  const s = load()
  // `keychain` is Otty's to say, never the window's.
  const { apiKey, bestApiKey, openAtLogin, monthlyCap, workPausedUntil, keychain: _k, ...rest } = u as SettingsUpdate & { keychain?: unknown }
  // From the renderer, so it's checked: a cap that isn't one is no cap, and an end that isn't one is "until I say".
  if (monthlyCap !== undefined) s.monthlyCap = cleanCap(monthlyCap)
  if (workPausedUntil !== undefined) s.workPausedUntil = cleanPauseEnd(workPausedUntil)
  if (u.workPaused === false) s.workPausedUntil = null
  if (openAtLogin !== undefined) using().loginItem?.set(openAtLogin)
  // A model name belongs to the service it was typed for.
  if (rest.picturesService !== undefined && rest.picturesService !== s.picturesService) s.picturesModel = ''
  Object.assign(s, rest)
  if (u.uiLanguage !== undefined) setUiLanguage(uiLanguageFor(s.uiLanguage, using().systemLanguages()))
  if (apiKey !== undefined) saveKey(s, s.baseUrl, apiKey)
  // Only ever added for the Best model: clearing its field mustn't take away a key the usual service may share.
  if (bestApiKey?.trim() && s.bestModel && !otherCustom(s, s.bestModel.baseUrl)) saveKey(s, s.bestModel.baseUrl, bestApiKey)
  persist()
  return getPublic()
}

/** Without the Keychain a key isn't saved at all, never in plain text; `keychain: false` tells the window why. */
function saveKey(s: StoredSettings, baseUrl: string, apiKey: string): void {
  const key = apiKey.trim()
  const service = serviceAt(baseUrl)
  const keys = (s.apiKeys ??= {})
  if (!key) delete keys[service]
  else if (using().keychain.available()) keys[service] = { enc: using().keychain.lock(key) }
}

export function saveWindowBounds(state: WindowState, bounds: { x: number; y: number; width: number; height: number }): void {
  const s = load()
  s.windowBounds = { ...s.windowBounds, [state]: bounds }
  persist()
}

export function saveBubblePosition(pos: { x: number; y: number }): void {
  load().bubblePosition = pos
  persist()
}

export function saveFolders(folders: PickedFolder[]): void {
  load().folders = folders
  persist()
}

export function saveMorningMade(day: string, chatId: string | null): void {
  load().morningMade = { day, chatId }
  persist()
}

export function saveCare(state: CareState): void {
  load().care = state
  persist()
}

export function saveNudge(state: NudgeState): void {
  load().nudge = state
  persist()
}

export const hasGrant = (tool: Grant['tool'], host: string): boolean => load().grants.some((g) => g.tool === tool && g.host === host)

export function saveGrant(tool: Grant['tool'], host: string, on: boolean): void {
  const s = load()
  s.grants = [...s.grants.filter((g) => g.tool !== tool || g.host !== host), ...(on ? [{ tool, host, at: Date.now() }] : [])]
  persist()
}

export function saveMoveDeclined(): void {
  load().moveDeclined = true
  persist()
}

/** The Keychain the settings use, for anything else Otty locks away (a connection's token, D-54). */
export function keychain(): Keychain {
  return using().keychain
}

/** D-54: the saved connections, in the order they were added. */
export function getConnections(): SavedConnection[] {
  return load().connections ?? []
}

export function saveConnections(list: SavedConnection[]): void {
  load().connections = list
  persist()
}

const KEY = /^[0-9a-f]{64}$/

/**
 * The key `otty.db` is encrypted with (D-101). A new one is saved, read back from disk and unlocked again before anyone
 * encrypts with it. A saved key that won't unlock is never replaced here: the file it locks is still there.
 */
export function databaseKey(create = true): { key: string } | { none: 'no-keychain' } {
  const given = using().env?.dbKey
  if (given) return { key: given }
  const s = load()
  const k = using().keychain
  const none = { none: 'no-keychain' as const }
  if (!k.available()) return none
  try {
    if (s.dbKey) {
      const key = k.unlock(s.dbKey)
      return KEY.test(key) ? { key } : none
    }
    return create ? { key: newDatabaseKey() } : none
  } catch (err) {
    console.error('Could not get the key for otty.db', err)
    return none
  }
}

function newDatabaseKey(): string {
  const key = randomBytes(32).toString('hex')
  saveDatabaseKey(key)
  return key
}

function saveDatabaseKey(key: string): void {
  const s = load()
  const k = using().keychain
  const before = { dbKey: s.dbKey, oldDbKeys: s.oldDbKeys }
  if (s.dbKey) s.oldDbKeys = [...(s.oldDbKeys ?? []), s.dbKey]
  s.dbKey = k.lock(key)
  try {
    persist()
    const saved = (JSON.parse(using().read() ?? '{}') as StoredSettings).dbKey
    if (!saved || k.unlock(saved) !== key) throw new Error('The saved key didn’t read back')
  } catch (err) {
    Object.assign(s, before)
    throw err
  }
}

/**
 * The key a restore encrypts with: this Mac's, or a new one when the saved one won't open, saved only by `commit` once
 * the restore is otherwise ready. Null only on a Mac that never had a Keychain. Throws rather than write unlocked data
 * where it was locked before.
 */
export function restoreKey(): { key: string | null; commit: () => void } {
  const keep = () => {}
  const got = databaseKey()
  if ('key' in got) return { key: got.key, commit: keep }
  if (using().keychain.available()) {
    const key = randomBytes(32).toString('hex')
    return { key, commit: () => saveDatabaseKey(key) }
  }
  if (load().dbKey) throw new Error('The Keychain won’t open')
  return { key: null, commit: keep }
}

/** The settings as a backup carries them: no key, no connection, nothing about where windows are. */
export function backupSettings(): Partial<StoredSettings> {
  const { apiKeys: _a, apiKeyEnc: _e, apiKeyPlain: _p, connections: _c, pictureKeys: _pk, dbKey: _d, oldDbKeys: _o, windowBounds: _w, bubblePosition: _b, folders: _f, ...rest } = load()
  // A custom address can carry a password of its own.
  if (URL.canParse(rest.baseUrl)) {
    const url = new URL(rest.baseUrl)
    if (url.username || url.password) {
      url.username = url.password = ''
      rest.baseUrl = url.href
    }
  }
  return rest
}

const isText = (x: unknown) => typeof x === 'string' && x.length <= 2000

/** What a restore takes from a backup, each checked. A file never brings keys, shortcuts, permissions or grants. */
const RESTORABLE: Record<string, (x: unknown) => boolean> = {
  ...SETTABLE,
  apiFormat: (x) => x === 'auto' || x === 'openai' || x === 'anthropic',
  baseUrl: isText,
  model: isText,
  onboarded: (x) => typeof x === 'boolean',
  homeUsed: (x) => typeof x === 'boolean',
  monthlyCap: () => true
}
const THIS_MACS = new Set(['askHotkey', 'snapHotkey', 'screenHotkey', 'talkHotkey', 'openAtLogin'])

export function restoreSettings(from: unknown): void {
  const s = load()
  const given = from && typeof from === 'object' ? (from as Record<string, unknown>) : {}
  const take = Object.fromEntries(Object.entries(given).filter(([k, v]) => Object.hasOwn(RESTORABLE, k) && !THIS_MACS.has(k) && RESTORABLE[k](v))) as Partial<StoredSettings>
  if (take.monthlyCap !== undefined) take.monthlyCap = cleanCap(take.monthlyCap)
  // This Mac's key for its own server must never go to a server a file names.
  if (take.baseUrl && serviceAt(take.baseUrl) === 'custom' && take.baseUrl !== s.baseUrl && s.apiKeys?.custom) {
    delete take.baseUrl
    delete take.model
    delete take.apiFormat
  }
  Object.assign(s, take)
  setUiLanguage(uiLanguageFor(s.uiLanguage, using().systemLanguages()))
  persist()
}
