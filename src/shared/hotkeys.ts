/** The settings that hold a global shortcut, in the order they're checked and shown. */
export const HOTKEYS = ['askHotkey', 'snapHotkey', 'screenHotkey', 'talkHotkey'] as const
export type HotkeySetting = (typeof HOTKEYS)[number]

const HOLDABLE = ['Command', 'Control', 'Alt', 'Shift']
/** The keys to hold while talking (D-98): the shortcut's modifiers, because macOS can say whether those are still down. */
export const heldKeys = (accel: string): string[] => accel.split('+').filter((k) => HOLDABLE.includes(k))

const SYMBOLS: Record<string, string> = {
  alt: '⌥',
  option: '⌥',
  shift: '⇧',
  command: '⌘',
  cmd: '⌘',
  commandorcontrol: '⌘',
  cmdorctrl: '⌘',
  control: '⌃',
  ctrl: '⌃'
}

/** "Alt+Shift+Space" → "⌥ ⇧ Space" */
export function prettyKey(accel: string): string {
  return accel
    .split('+')
    .map((k) => SYMBOLS[k.toLowerCase()] ?? k)
    .join(' ')
}
