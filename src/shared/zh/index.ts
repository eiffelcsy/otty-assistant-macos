import { best } from './best'
import { engine } from './engine'
import { hands } from './hands'
import { make } from './make'
import { office } from './office'
import { sandbox } from './sandbox'
import { settings } from './settings'
import { sheets } from './sheets'
import { writing } from './writing'

/** Every line of the app in Traditional Chinese, by its English. One file per area; `i18n.test.ts` checks them. */
export const ZH: Record<string, string> = { ...best, ...engine, ...hands, ...make, ...office, ...sandbox, ...settings, ...sheets, ...writing }
