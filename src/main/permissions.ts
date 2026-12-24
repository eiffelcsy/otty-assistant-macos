import { shell, systemPreferences } from 'electron'
import type { PermissionKind, Permissions } from '../shared/types'

const isMac = process.platform === 'darwin'

export function getPermissions(): Permissions {
  if (!isMac) return { platform: process.platform, accessibility: true, screen: true }
  return {
    platform: process.platform,
    accessibility: systemPreferences.isTrustedAccessibilityClient(false),
    screen: systemPreferences.getMediaAccessStatus('screen') === 'granted'
  }
}

const PRIVACY = 'com.apple.preference.security?Privacy_'
const PANES: Record<PermissionKind, string> = {
  accessibility: `${PRIVACY}Accessibility`,
  screen: `${PRIVACY}ScreenCapture`,
  calendars: `${PRIVACY}Calendars`,
  automation: `${PRIVACY}Automation`,
  microphone: `${PRIVACY}Microphone`,
  speech: `${PRIVACY}SpeechRecognition`,
  // Where macOS keeps the languages it can turn into words by itself.
  dictation: 'com.apple.Keyboard-Settings.extension'
}

export async function openPermissionSettings(kind: PermissionKind): Promise<void> {
  if (!isMac) return
  if (kind === 'accessibility') {
    // Shows the system prompt (once) and adds the app to the list.
    systemPreferences.isTrustedAccessibilityClient(true)
  }
  await shell.openExternal(`x-apple.systempreferences:${PANES[kind]}`)
}
