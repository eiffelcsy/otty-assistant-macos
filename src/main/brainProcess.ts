import { brainApi } from '../core/brain/api'
import { plugBrain } from '../core/brain/brain'
import { connect, remote, type Rpc } from '../core/brain/rpc'
import { brainLink, type SettingsStart } from '../core/brain/settingsLink'
import { plugShell, TOLD_SHELL, type Shell, type ShellInfo } from '../core/brain/shell'
import { startLogTo } from '../core/log'
import { onFacts, setSettingsBackend } from '../core/settings'

// D-90: the brain's process. The only file that touches `process.parentPort`. The shell's first message says where
// things are and what the settings hold; everything after it is the port's.

export interface BrainStart {
  t: 'start'
  info: ShellInfo
  settings: SettingsStart
}

// The app's main process only warns about these; here the default would end the brain.
process.on('unhandledRejection', (err) => console.error('Unhandled in the brain', err))
process.on('uncaughtExceptionMonitor', (err) => console.error('The brain is stopping', err))

let hear: ((message: unknown) => void) | null = null

function start({ info, settings }: BrainStart): void {
  let rpc: Rpc
  const far = remote<Shell>(() => rpc, TOLD_SHELL)
  const link = brainLink(settings, info, (m) => far.settings(m))
  setSettingsBackend(link.backend)
  plugShell(new Proxy(far, { get: (target, key) => (key === 'info' ? info : Reflect.get(target, key)) }))
  rpc = connect({ post: (m) => process.parentPort.postMessage(m), onMessage: (cb) => (hear = cb) }, { ...brainApi, settings: (m: Parameters<typeof link.receive>[0]) => link.receive(m) })
  startLogTo((line) => far.log(line))
  onFacts((facts) => far.facts(facts))
  plugBrain()
  far.ready()
}

process.parentPort.on('message', ({ data }) => (hear ? hear(data) : start(data as BrainStart)))
