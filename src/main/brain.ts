import { brainApi } from '../core/brain/api'
import { plugBrain } from '../core/brain/brain'
import { plugShell } from '../core/brain/shell'
import * as settings from '../core/settings'
import { onBusy } from './notify'
import { macSettings } from './settingsOnMac'
import { macShell } from './shell'

// D-90: the shell's way to the brain, plugged together once.

/** First, before anything reads a setting: the file, the Keychain and the login item are the Mac's. */
settings.setSettingsBackend(macSettings)
plugShell(macShell(brainApi))
plugBrain()
onBusy((busy) => brainApi.shellState({ busy }))

export const brain = brainApi
