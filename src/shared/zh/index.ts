import { best } from './best'
import { data } from './data'
import { day } from './day'
import { engine } from './engine'
import { hands } from './hands'
import { make } from './make'
import { office } from './office'
import { pictures } from './pictures'
import { plans } from './plans'
import { recall } from './recall'
import { sandbox } from './sandbox'
import { settings } from './settings'
import { writing } from './writing'

/** Every line of the app in Traditional Chinese, by its English. One file per area; `i18n.test.ts` checks them. */
export const ZH: Record<string, string> = { ...best, ...data, ...day, ...engine, ...hands, ...make, ...office, ...pictures, ...plans, ...recall, ...sandbox, ...settings, ...writing }
