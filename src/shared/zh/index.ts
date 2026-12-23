import { best } from './best'
import { engine } from './engine'
import { office } from './office'
import { pictures } from './pictures'
import { sandbox } from './sandbox'
import { settings } from './settings'
import { writing } from './writing'

/** Every line of the app in Traditional Chinese, by its English. One file per area; `i18n.test.ts` checks them. */
export const ZH: Record<string, string> = { ...best, ...engine, ...office, ...pictures, ...sandbox, ...settings, ...writing }
