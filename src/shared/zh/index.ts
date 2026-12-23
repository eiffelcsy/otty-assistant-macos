import { best } from './best'
import { data } from './data'
import { engine } from './engine'
import { hands } from './hands'
import { make } from './make'
import { office } from './office'
import { sandbox } from './sandbox'
import { settings } from './settings'
import { writing } from './writing'

/** Every line of the app in Traditional Chinese, by its English. One file per area; `i18n.test.ts` checks them. */
export const ZH: Record<string, string> = { ...best, ...data, ...engine, ...hands, ...make, ...office, ...sandbox, ...settings, ...writing }
