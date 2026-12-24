import { app, utilityProcess } from 'electron'
import { join } from 'path'
import { TOLD_BRAIN, type BrainApi } from '../core/brain/api'
import { connect, remote, type Rpc } from '../core/brain/rpc'
import { shellLink } from '../core/brain/settingsLink'
import type { Shell } from '../core/brain/shell'
import { setHandsHelper } from '../core/hands'
import { logInfo, writeLine } from '../core/log'
import { setLocalOnly } from '../core/net'
import { activeProfile } from '../core/providers'
import * as settings from '../core/settings'
import { setVoiceHelper } from '../core/talk'
import type { BrainStart } from './brainProcess'
import { busyAsking, onBusy, tellSettings } from './notify'
import { macSettings } from './settingsOnMac'
import { macInfo, macShell } from './shell'

// D-90: the brain is a process of its own, and this is the shell's way to it. It starts it, hands it what it needs
// and starts it again if it stops.

const link = shellLink(macSettings)
/** First, before anything reads a setting: the file, the Keychain and the login item are the Mac's. */
settings.setSettingsBackend(link.backend)
// What the shell's own code needs plugged, as the brain does in its process.
setLocalOnly(() => activeProfile().web === 'off')
setHandsHelper(() => macInfo().helpers.hands)
setVoiceHelper(() => macInfo().helpers.voice)

let rpc: Rpc
export const brain = remote<BrainApi>(() => rpc, TOLD_BRAIN)
const mac = macShell(brain)
onBusy((busy) => brain.shellState({ busy }))

/** This many times in the window, and the next stop is the last. */
const RESTARTS = 3
const WINDOW_MS = 5 * 60_000
let restarts: number[] = []
let quitting = false

/** Only what the brain reads; never the shell's whole environment. */
function brainEnv(): Record<string, string> {
  const names = ['PATH', 'HOME', 'TMPDIR', 'LANG', ...(app.isPackaged ? [] : ['DEEPSEEK_API_KEY'])]
  return Object.fromEntries(names.flatMap((n) => (process.env[n] ? [[n, process.env[n]]] : [])))
}

/** Once `app` is ready, because the Keychain is needed. Calls made from here on wait in order on the port. */
export function startBrain(): void {
  const child = utilityProcess.fork(join(__dirname, 'brain.js'), [], { serviceName: 'Otty brain', env: brainEnv() })
  let gone = false
  // A new database key is made here, so it's on disk before the brain encrypts anything with it.
  settings.databaseKey()
  const start: BrainStart = { t: 'start', info: macInfo(), settings: link.start((m) => brain.settings(m)) }
  child.postMessage(start)
  const shell: Omit<Shell, 'info'> = {
    ...mac.shell,
    settings(m) {
      link.receive(m)
      if (m.gone.length || Object.keys(m.patch).length) tellSettings(settings.getPublic())
    },
    facts(f) {
      settings.setDatabaseFailed(f.databaseFailed)
      settings.setDataLocked(f.dataLocked)
      settings.setSaving(!f.notSaving)
      tellSettings(settings.getPublic())
    },
    log: writeLine,
    ready: () => logInfo('brain ready')
  }
  rpc = connect({ post: (m) => {
    if (!gone) child.postMessage(m)
  }, onMessage: (cb) => void child.on('message', cb) }, shell)
  child.once('exit', (code) => {
    gone = true
    if (quitting) return
    console.error(`Otty’s brain stopped (${code})`)
    rpc.closed()
    link.stop()
    settings.setDatabaseFailed(false)
    settings.setSaving(true)
    const was = mac.reset()
    restarts = restarts.filter((at) => Date.now() - at < WINDOW_MS)
    if (restarts.length >= RESTARTS) {
      settings.setBrainStopped()
      return tellSettings(settings.getPublic())
    }
    restarts.push(Date.now())
    startBrain()
    brain.start()
    brain.shellState({ busy: busyAsking() })
    void brain.recover(was.chat, was.answering).catch((err) => console.error('Could not show the chat again', err))
  })
}

/** Asks it to close the database, before Otty goes. */
export function stopBrain(): Promise<void> {
  quitting = true
  return brain.close().catch((err) => console.error('Could not close the brain', err))
}
