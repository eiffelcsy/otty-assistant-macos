import { best } from './best'
import { data } from './data'
import { day } from './day'
import { engine } from './engine'
import { hands } from './hands'
import { make } from './make'
import { office } from './office'
import { pictures } from './pictures'
import { recall } from './recall'
import { research } from './research'
import { sandbox } from './sandbox'
import { settings } from './settings'
import { sheets } from './sheets'
import { slides } from './slides'
import { steer } from './steer'
import { writing } from './writing'

/** Every line of the app in Traditional Chinese, by its English. One file per area; `i18n.test.ts` checks them. */
export const ZH: Record<string, string> = { ...best, ...data, ...day, ...engine, ...hands, ...make, ...office, ...pictures, ...recall, ...research, ...sandbox, ...settings, ...sheets, ...slides, ...steer, ...writing }
