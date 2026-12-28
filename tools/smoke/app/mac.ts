/**
 * The Mac in a smoke run (D-47). What Otty reads (selection, app in front, snips, permissions) comes from `mac`;
 * what Otty does (scripts, opening things, notifications, the login item) is recorded in `calls`, never done.
 */
import type { ChildProcess } from 'child_process'
import { EventEmitter } from 'events'
import { mkdtempSync, renameSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { PassThrough, Writable } from 'stream'
import { clipboard, nativeImage, screen, type Menu, type MenuItem, type Notification } from 'electron'
import type * as ElectronModule from 'electron'
import type { SmokeCall, SmokeMac } from './types'

/** Tomorrow at a time of day, local, as the helper would report it. */
const tomorrow = (hour: number, minute = 0): string => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, hour, minute).toISOString()
}

export const mac: SmokeMac = {
  accessibility: true,
  screen: true,
  calendar: {
    allowed: true,
    events: [{ title: 'Swim practice', start: tomorrow(7), end: tomorrow(8), allDay: false, calendar: 'Home' }],
    reminders: [{ title: 'Return library books', list: 'Errands' }]
  },
  selection: null,
  front: null,
  snip: null,
  screenImage: null,
  script: { stdout: '' },
  cursor: null,
  hands: ['{"found":null,"why":"not-found"}'],
  clicks: [],
  voice: '{"why":"nothing"}',
  ocr: null,
  moment: { mic: false, camera: false, full: false },
  battery: false
}

export const calls: SmokeCall[] = []
export const shortcuts = new Map<string, () => void>()
export const notifications: Notification[] = []
export const dialogs: { open: string[][]; save: string[] } = { open: [], save: [] }
let trayMenu: Menu | null = null

function record(kind: SmokeCall['kind'], detail: string[]): void {
  calls.push({ kind, detail, at: Date.now() })
}

const ok = (stdout = '') => Promise.resolve({ stdout, stderr: '' })

function bytes(dataUrl: string): Buffer {
  return Buffer.from(dataUrl.replace(/^data:[^,]*,/, ''), 'base64')
}

/** Words that mean the same share a place in the fake meaning's vector (D-112). */
const CONCEPTS = [['sofa', 'couch', 'settee'], ['flight', 'airline', 'plane'], ['bread', 'loaf', 'sourdough'], ['insurance']]

/** The fake `otty-meaning`: a line of texts in, a line of vectors out, until Otty quits. */
function meaningHelper(): ChildProcess {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const child = Object.assign(new EventEmitter(), { stdin, stdout })
  stdin.on('data', (chunk) => {
    for (const line of String(chunk).split('\n').filter(Boolean)) {
      const { id, texts } = JSON.parse(line) as { id: number; texts: string[] }
      const vectors = texts.map((text) => Buffer.from(new Float32Array(CONCEPTS.map((c) => (c.some((w) => text.toLowerCase().includes(w)) ? 1 : 0))).buffer).toString('base64'))
      stdout.write(`${JSON.stringify({ id, model: 'fake:1', floor: 0.5, vectors })}\n`)
    }
  })
  return child as unknown as ChildProcess
}

/** The fake text reader, for `spawn`: it takes the picture on stdin and prints the scripted lines. */
function ocrProcess(): ChildProcess | null {
  if (!mac.ocr) return null
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const child = Object.assign(new EventEmitter(), { stdin, stdout })
  const lines = mac.ocr.map((text, i) => ({ text, box: { x: 0.1, y: 0.1 * i, w: 0.8, h: 0.05 } }))
  stdin.resume()
  stdin.on('end', () => stdout.end(JSON.stringify({ lines })))
  stdout.on('end', () => child.emit('close', 0))
  return child as unknown as ChildProcess
}

/** The fake Mac's answer to `execFile`, or null to let the guard decide. */
export function macProcess(file: string, args: string[]): Promise<{ stdout: string; stderr: string }> | null {
  if (file === 'screencapture') {
    const path = args[args.length - 1]
    if (mac.snip) writeFileSync(path, bytes(mac.snip))
    return mac.snip ? ok() : Promise.reject(new Error('cancelled'))
  }
  if (file.endsWith('/otty-calendar')) return calendarHelper(args)
  if (file.endsWith('/otty-voice')) {
    record('voice', args)
    // Nobody speaks in no time: the box has saved what was typed by then.
    return new Promise((resolve) => setTimeout(() => resolve(ok(mac.voice)), 500))
  }
  if (file.endsWith('/otty-hands')) {
    // D-94: what was asked for is recorded; the answer is the next scripted one.
    record('hands', args)
    // D-113: the numbers for the next steps are extra, so a spec that doesn't script them loses none of its answers.
    if (args[0] === 'locate-many' && mac.hands[0] && !/"i":/.test(mac.hands[0])) return ok('')
    return ok(mac.hands.length > 1 ? mac.hands.shift()! : mac.hands[0])
  }
  if (file !== 'osascript') return null
  const lines = args.filter((_a, i) => args[i - 1] === '-e')
  const text = lines.join('\n')
  if (text.includes('keystroke "c" using {command down}')) {
    // The real ⌘C copies the highlight into the clipboard Otty is watching.
    if (!mac.accessibility) return Promise.reject(new Error('not allowed'))
    // Electron 45's clipboard is async: the copy lands before osascript "returns", as a real ⌘C would.
    return mac.selection !== null ? clipboard.writeText(mac.selection).then(() => ok()) : ok()
  }
  if (text.includes('tell application "Finder"')) return ok((mac.finder ?? []).join('\n'))
  if (text.includes('first application process whose frontmost is true')) {
    const f = mac.front
    return f ? ok(`4242\n${f.name}\n${f.bundleId}\n${f.title ?? ''}\n`) : Promise.reject(new Error('no app'))
  }
  if (/^tell application id ".*" to return URL/.test(text)) {
    return mac.front?.url ? ok(`${mac.front.url}\n`) : Promise.reject(new Error('no page'))
  }
  record('osascript', args)
  return mac.script.fail ? Promise.reject(new Error(mac.script.fail)) : ok(mac.script.stdout)
}

/**
 * The Swift calendar helper (apple.ts): `access`, `events from to` and `reminders`, as JSON. A refusal rejects with
 * code 2, the way the helper exits when macOS says no.
 */
function calendarHelper(args: string[]): Promise<{ stdout: string; stderr: string }> {
  const cal = mac.calendar
  const [verb, from, to] = args
  if (verb === 'access') return ok(JSON.stringify({ calendar: cal.allowed ? 'granted' : 'denied', reminders: cal.allowed ? 'granted' : 'denied' }))
  if (!cal.allowed) return Promise.reject(Object.assign(new Error('denied'), { code: 2 }))
  if (verb === 'reminders') return ok(JSON.stringify({ reminders: cal.reminders }))
  if (verb === 'events') {
    const shown = cal.events.filter((e) => e.start < to && e.end > from)
    const answer = () => ok(JSON.stringify({ events: shown }))
    return cal.delayMs ? new Promise((r) => setTimeout(r, cal.delayMs)).then(answer) : answer()
  }
  // D-107: reminders Otty adds and takes back again. The one argument is JSON.
  if (verb === 'add-reminder') {
    const r = JSON.parse(from) as { title: string; list: string }
    cal.reminders = [...cal.reminders, { id: 'r-new', title: r.title, list: r.list || 'Reminders' }]
    return ok(JSON.stringify({ id: 'r-new', list: r.list || 'Reminders' }))
  }
  if (verb === 'remove-reminder') {
    cal.reminders = cal.reminders.filter((r) => (r as { id?: string }).id !== (JSON.parse(from) as { id: string }).id)
    return ok('{}')
  }
  return Promise.reject(new Error(`unknown helper command: ${verb}`))
}

/** The pet's sensor, faked: the real one would report this Mac's own microphone and pointer. */
const sensors = new Set<PassThrough>()
const momentLine = () => `${JSON.stringify({ t: 'moment', ...mac.moment, shared: null, typedMs: 3_600_000 })}\n`

/** D-123: the fake recorder. It says the scripted clicks as soon as it's asked, and ends when its stdin closes. */
function recorder(): ChildProcess {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const child = Object.assign(new EventEmitter(), { stdin, stdout })
  record('hands', ['record'])
  stdin.resume()
  stdin.on('end', () => child.emit('close', 0))
  setTimeout(() => mac.clicks.forEach((click, at) => stdout.write(`${JSON.stringify({ click: { at: at * 1000, ...click } })}\n`)), 100)
  return child as unknown as ChildProcess
}

export function macSpawn(file: string): ChildProcess | null {
  if (file.endsWith('/otty-hands')) return recorder()
  if (file.endsWith('/otty-ocr')) return ocrProcess()
  if (file.endsWith('/otty-meaning')) return meaningHelper()
  if (!file.endsWith('/otty-pet-sensor')) return null
  const stdout = new PassThrough()
  sensors.add(stdout)
  const child = new EventEmitter()
  const stdin = new Writable({
    write(chunk, _e, done) {
      const text = String(chunk)
      if (text.includes('"moment"')) stdout.write(momentLine())
      if (text.includes('"windows"')) stdout.write('{"t":"windows","rects":[]}\n')
      if (text.includes('"caret"')) stdout.write('{"t":"caret","ok":false,"x":0,"y":0,"h":0}\n')
      if (text.includes('"quit"')) {
        sensors.delete(stdout)
        queueMicrotask(() => child.emit('exit', 0))
      }
      done()
    }
  })
  return Object.assign(child, { stdin, stdout, kill: () => true }) as unknown as ChildProcess
}

export function change(to: Partial<SmokeMac>): SmokeMac {
  Object.assign(mac, to)
  if (to.moment) for (const s of sensors) s.write(momentLine())
  return mac
}

/** The menu popped up last, so a spec can pick from it. */
let popped: Menu | null = null
export function clickMenu(label: string): boolean {
  const item = flatten(popped).find((i) => i.label === label)
  if (!item) return false
  item.click()
  return true
}

function flatten(menu: Menu | null): MenuItem[] {
  return (menu?.items ?? []).flatMap((i) => [i, ...flatten(i.submenu ?? null)])
}

export function trayItems(): string[] {
  return flatten(trayMenu).filter((i) => i.type !== 'separator').map((i) => i.label)
}

export function clickTray(label: string): boolean {
  const item = flatten(trayMenu).find((i) => i.label === label)
  if (!item) return false
  item.click()
  return true
}

export function press(accelerator: string): boolean {
  const run = shortcuts.get(accelerator)
  run?.()
  return Boolean(run)
}

type Fn = (...args: never[]) => unknown

/** The real object, with some methods (or whole parts, such as `app.dock`) replaced. Real methods stay bound to the real object, as native ones need. */
function overlay<T extends object>(real: T, fakes: Record<string, Fn | object>): T {
  return new Proxy(real, {
    get(target, key) {
      if (typeof key === 'string' && key in fakes) return fakes[key]
      const value = Reflect.get(target, key)
      return typeof value === 'function' ? value.bind(target) : value
    }
  })
}

/** A class whose instances are overlays, so a fake method sees the real instance as its first argument. */
function overlayClass<C extends new (...args: never[]) => object>(Real: C, fakes: Record<string, (self: InstanceType<C>, ...args: never[]) => unknown>, statics: Record<string, Fn> = {}): C {
  return new Proxy(Real, {
    construct(target, args) {
      const self = Reflect.construct(target, args) as InstanceType<C>
      const bound = Object.fromEntries(Object.entries(fakes).map(([k, f]) => [k, (...a: never[]) => f(self, ...a)]))
      return overlay(self, bound)
    },
    get(target, key) {
      if (typeof key === 'string' && key in statics) return statics[key]
      return Reflect.get(target, key)
    }
  })
}

/**
 * Otty's `require('electron')` gets the real module with its Mac-facing parts swapped for the fake Mac.
 * Electron's own module can't be changed (its getters aren't configurable, and native methods are reset at ready),
 * so the swap happens where Otty asks for it. The smoke entry itself keeps the real module.
 */
export function installMac(appRoot: string, fork: (real: typeof ElectronModule.utilityProcess.fork) => typeof ElectronModule.utilityProcess.fork): void {
  const electron = require('electron') as typeof ElectronModule
  let blocker = 0
  const fakes: Partial<Record<keyof typeof electron, unknown>> = {
    Menu: overlay(electron.Menu, {
      buildFromTemplate: (template: Electron.MenuItemConstructorOptions[]) => {
        const menu = electron.Menu.buildFromTemplate(template)
        menu.popup = () => void (popped = menu)
        return menu
      }
    }),
    utilityProcess: overlay(electron.utilityProcess, { fork: fork((...a) => electron.utilityProcess.fork(...a)) }),
    powerSaveBlocker: {
      start: (type: string) => (record('awake', ['start', type]), ++blocker),
      stop: () => record('awake', ['stop']),
      isStarted: () => false
    },
    globalShortcut: {
      register: (accelerator: string, run: () => void) => {
        if (shortcuts.has(accelerator)) return false
        shortcuts.set(accelerator, run)
        return true
      },
      registerAll: (accelerators: string[], run: () => void) => accelerators.forEach((a) => shortcuts.set(a, run)),
      isRegistered: (accelerator: string) => shortcuts.has(accelerator),
      unregister: (accelerator: string) => void shortcuts.delete(accelerator),
      unregisterAll: () => shortcuts.clear(),
      setSuspended: () => {},
      isSuspended: () => false
    },
    Tray: overlayClass(electron.Tray, {
      setContextMenu: (self, menu: Menu | null) => {
        trayMenu = menu
        self.setContextMenu(menu)
      }
    }),
    Notification: overlayClass(
      electron.Notification,
      {
        show: (self) => {
          notifications.push(self)
          record('notify', [self.title, self.body])
        }
      },
      { isSupported: () => true }
    ),
    shell: overlay(electron.shell, {
      openExternal: async (url: string) => record('open-external', [url]),
      openPath: async (path: string) => {
        record('open-path', [path])
        return ''
      },
      showItemInFolder: (path: string) => record('show-in-folder', [path]),
      // D-109: never the person's real Trash.
      trashItem: async (path: string) => {
        record('trash', [path])
        renameSync(path, join(mkdtempSync(join(tmpdir(), 'otty-smoke-trash-')), basename(path)))
      }
    }),
    dialog: overlay(electron.dialog, {
      // Always the last button, “Not now”.
      showMessageBox: async (o: Electron.MessageBoxOptions) => {
        record('dialog', ['message', o.message])
        return { response: (o.buttons?.length ?? 1) - 1, checkboxChecked: false }
      },
      showOpenDialog: async () => {
        const paths = dialogs.open.shift()
        record('dialog', ['open', ...(paths ?? [])])
        return { canceled: !paths, filePaths: paths ?? [] }
      },
      showSaveDialog: async () => {
        const path = dialogs.save.shift()
        record('dialog', ['save', path ?? ''])
        return { canceled: !path, filePath: path ?? '' }
      }
    }),
    systemPreferences: overlay(electron.systemPreferences, {
      isTrustedAccessibilityClient: () => mac.accessibility,
      askForMediaAccess: async () => true,
      getMediaAccessStatus: (kind: string) => (kind === 'screen' ? (mac.screen ? 'granted' : 'denied') : 'granted')
    }),
    // Electron takes the app's path from the entry it was started with, which is out-smoke/ here. The app it runs is
    // the repo's (out/main), so report that, as `electron-vite dev` and a release would: the OCR helper is found by it.
    // D-65: the Dock icon comes and goes with the roomy window. The fake Mac records it, so a smoke run never shows
    // an icon in the person's real Dock.
    app: overlay(electron.app, {
      getAppPath: () => appRoot,
      // The Mac's languages, when a spec sets them for the launch.
      getPreferredSystemLanguages: () => process.env['OTTY_SMOKE_LANGUAGES']?.split(',') ?? electron.app.getPreferredSystemLanguages(),
      // A real relaunch would start a second Otty outside the run. Recorded; the spec starts it again itself.
      relaunch: () => record('relaunch', []),
      dock: {
        show: async () => record('dock', ['show']),
        hide: () => record('dock', ['hide']),
        setMenu: () => {},
        isVisible: () => calls.filter((c) => c.kind === 'dock').at(-1)?.detail[0] === 'show'
      }
    }),
    screen: overlay(electron.screen, {
      getCursorScreenPoint: () => {
        if (mac.cursor) return mac.cursor
        const { x, y, width, height } = screen.getPrimaryDisplay().workArea
        return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) }
      }
    }),
    desktopCapturer: overlay(electron.desktopCapturer, {
      getSources: async () => {
        if (!mac.screen) throw new Error('Screen Recording is off')
        const display = screen.getPrimaryDisplay()
        const thumbnail = mac.screenImage ? nativeImage.createFromBuffer(bytes(mac.screenImage)) : nativeImage.createEmpty()
        return [{ id: `screen:${display.id}`, name: 'Screen', display_id: String(display.id), thumbnail, appIcon: null }]
      }
    })
  }
  const value = (key: string | symbol) => (typeof key === 'string' && key in fakes ? fakes[key as keyof typeof fakes] : Reflect.get(electron, key))
  const swapped = new Proxy(
    {},
    {
      get: (_t, key) => value(key),
      has: (_t, key) => key in electron,
      ownKeys: () => Reflect.ownKeys(electron),
      getOwnPropertyDescriptor: (_t, key) => ({ configurable: true, enumerable: true, get: () => value(key) })
    }
  )
  const Module = require('module') as { _load: (request: string, ...rest: unknown[]) => unknown }
  const load = Module._load
  Module._load = function (this: unknown, request: string, ...rest: unknown[]) {
    return request === 'electron' ? swapped : load.call(this, request, ...rest)
  }
}
