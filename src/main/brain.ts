import { MessageChannel, type MessagePort } from 'worker_threads'
import { brainApi, TOLD_BRAIN, type BrainApi } from '../core/brain/api'
import { plugBrain } from '../core/brain/brain'
import { connect, remote, type Port, type Rpc } from '../core/brain/rpc'
import { plugShell, TOLD_SHELL, type Shell } from '../core/brain/shell'
import * as settings from '../core/settings'
import { onBusy } from './notify'
import { macSettings } from './settingsOnMac'
import { macInfo, macShell } from './shell'

// D-90: the shell's way to the brain. Both halves are in this process for now, over a real port.

const over = (port: MessagePort): Port => ({ post: (m) => port.postMessage(m), onMessage: (cb) => void port.on('message', cb) })

/** First, before anything reads a setting: the file, the Keychain and the login item are the Mac's. */
settings.setSettingsBackend(macSettings)

const channel = new MessageChannel()
let toBrain: Rpc
export const brain = remote<BrainApi>(() => toBrain, TOLD_BRAIN)

// The brain's end.
const toShell = connect(over(channel.port2), brainApi)
const info = macInfo()
const far = remote<Shell>(() => toShell, TOLD_SHELL)
plugShell(new Proxy(far, { get: (target, key) => (key === 'info' ? info : Reflect.get(target, key)) }))
plugBrain()

// The shell's end.
toBrain = connect(over(channel.port1), macShell(brain))
onBusy((busy) => brain.shellState({ busy }))
