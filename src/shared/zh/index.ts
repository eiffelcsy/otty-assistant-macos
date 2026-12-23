import { sandbox } from './sandbox'
import { settings } from './settings'

/** Every line of the app in Traditional Chinese, by its English. One file per area; `i18n.test.ts` checks them. */
export const ZH: Record<string, string> = { ...settings, ...sandbox }
