import { prettyKey } from '../../../shared/hotkeys'

export { prettyKey }

/** "Alt+Shift+A" → "⌥⇧A", as a sentence says it (D-80). */
export const keyWords = (accel: string): string => prettyKey(accel).replace(/ /g, '')
