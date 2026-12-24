/**
 * The smoke entry (D-47), built on its own into `out-smoke/smoke.js` by `npm run build:smoke`. It isn't part of the app:
 * it loads the release build, `out/main/index.js`, unchanged, so a smoke run tests exactly what ships.
 * Before Otty loads, it makes the run hermetic (own home, mock keychain, no sockets but the world's, no processes but a
 * short list) and swaps the Mac and the network for fakes.
 * The test reaches it through `globalThis.__ottySmoke`, in main only: no preload exposes it, so no page can.
 */
import { join } from 'path'
import { app, nativeTheme, powerMonitor, safeStorage } from 'electron'
import { blocked, guardProcesses, guardRenderers, guardSockets } from './hermetic'
import { installNet, netState } from './net'
import { calls, change, clickMenu, clickTray, dialogs, installMac, mac, macProcess, macSpawn, notifications, press, shortcuts, trayItems } from './mac'
import { clock, installClock, shiftClock } from './clock'
import { brainFork, brainPid, killBrain, probeBrain, tellBrain } from './brainChild'
import { tryEscapes } from './probe'
import type { SmokeMac, SmokeSnapshot } from './types'

/** Crashes in main and the brain. Recorded instead of Electron's error dialog, and each fails the test. */
const errors: string[] = []

const home = process.env['OTTY_SMOKE_HOME']
const world = process.env['OTTY_SMOKE_WORLD']
if (!home || !world) {
  // Started by hand, a smoke build would share the real Otty's settings, chats and keychain, and reach the internet.
  console.error('The smoke build needs OTTY_SMOKE_HOME and OTTY_SMOKE_WORLD.')
  process.exit(1)
}

app.setName('Otty Smoke')
app.setPath('userData', home)
app.setPath('logs', `${home}/logs`) // D-50's log stays in the run's home
app.commandLine.appendSwitch('use-mock-keychain') // safeStorage never touches the login keychain

/** Processes that may really run: local converters and the helpers this repo builds. */
const REAL = new Set(['/usr/bin/textutil', 'sips'])
guardSockets(Number(new URL(world).port))
guardProcesses(macProcess, (file) => REAL.has(file) || file.endsWith('/build/bin/otty-ocr') || file.endsWith('/build/bin/otty-pet-sensor'), macSpawn)
guardRenderers()
installNet(world)
installMac(join(__dirname, '..'), (real) =>
  // The brain gets the world's address too, and none of this run's other secrets.
  brainFork(real, join(__dirname, 'brain.js'), () => ({ OTTY_SMOKE_WORLD: world }), errors)
)
installClock(Number(process.env['OTTY_SMOKE_CLOCK'] ?? 0))
// Someone is at the Mac. Its real idle time put Otty to sleep on a CI runner nobody had touched for five minutes.
powerMonitor.getSystemIdleTime = () => 0
powerMonitor.getSystemIdleState = () => 'active'
powerMonitor.isOnBatteryPower = () => mac.battery

let ready = false

process.on('uncaughtException', (err) => void errors.push(`uncaught: ${err.stack ?? String(err)}`))
process.on('unhandledRejection', (err) => void errors.push(`unhandled rejection: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`))

const control = {
  snapshot: (): SmokeSnapshot => ({
    ready,
    errors: [...errors],
    calls: [...calls],
    blocked: [...blocked],
    shortcuts: [...shortcuts.keys()],
    offline: netState.offline,
    clockOffset: clock.offset
  }),
  mac: (to: Partial<SmokeMac>) => change(to),
  clickMenu,
  press,
  tray: trayItems,
  clickTray,
  clickNotification: (index: number) => notifications.at(index)?.emit('click'),
  nextOpen: (paths: string[]) => void dialogs.open.push(paths),
  nextSave: (path: string) => void dialogs.save.push(path),
  /** Opens what the mock keychain locked, so a spec can read the encrypted database (D-101). */
  unlock: (locked: string) => safeStorage.decryptString(Buffer.from(locked, 'base64')),
  offline: (on: boolean) => {
    netState.offline = on
    tellBrain({ offline: on })
  },
  shiftClock: (ms: number) => {
    const offset = shiftClock(ms)
    tellBrain({ clock: offset })
    return offset
  },
  /** Stops the brain's process, as a crash would. */
  killBrain,
  brainPid,
  power: (event: 'suspend' | 'resume' | 'lock-screen' | 'unlock-screen' | 'on-ac' | 'on-battery') => powerMonitor.emit(event),
  theme: (mode: 'light' | 'dark' | 'system') => void (nativeTheme.themeSource = mode),
  /** The harness's own check: each way out must be refused, in main and in the brain. Returns what was, and forgets it. */
  probeEscapes: async (): Promise<string[]> => {
    await tryEscapes()
    const main = blocked.splice(0)
    await probeBrain()
    return [...main, ...blocked.splice(0).map((b) => `brain: ${b}`)]
  }
}
export type SmokeControl = typeof control
;(globalThis as { __ottySmoke?: SmokeControl }).__ottySmoke = control

// Otty loads only now, so everything it opens lands in the home above and sees the fakes.
require(join(__dirname, '../out/main/index.js'))
void app.whenReady().then(() => {
  ready = true
})
