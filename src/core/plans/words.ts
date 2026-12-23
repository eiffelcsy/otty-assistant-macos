import { t, uiLocale } from '../../shared/i18n'
import type { Place, RecipeCardLines, Trigger } from '../../shared/plans'
import { runsPerMonth, type Repeat } from '../../shared/repeat'
import type { Step } from '../recipes/store'

// Every word about a recipe, chosen in code from what it may really do, so a card can't say otherwise (D-110).

const clockWords = (time: string): string => {
  const [h, m] = time.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' })
}

const weekday = (day: number): string => new Date(2000, 0, 2 + day).toLocaleDateString(uiLocale() ?? 'en-GB', { weekday: 'long' })

const every = (r: Repeat): string => (r.every === 'day' ? t('Every day') : r.every === 'weekday' ? t('Every weekday') : t('Every {day}', { day: weekday(r.day) }))

export function whenWords(tr: Trigger): string {
  if (tr.kind === 'before-event') return t('{n} minutes before each meeting with other people', { n: tr.minutes })
  return t('{every} at {time}', { every: every(tr.repeat), time: clockWords(tr.time) })
}

/** The card's "When", without the time when it has a field of its own. */
const whenStem = (tr: Trigger): string => (tr.kind === 'before-event' ? whenWords(tr) : every(tr.repeat))

export function looksWords(trigger: Trigger, steps: Step[]): string {
  if (trigger.kind === 'page') return trigger.url
  const tools = steps.flatMap((s) => s.scope.tools)
  const has = (prefix: string) => tools.some((n) => n.startsWith(prefix))
  const mine = [has('calendar_') && t('calendar'), has('mail_') && t('mail'), tools.includes('reminders_due') && t('reminders'), has('canvas_') && 'Canvas'].filter(Boolean) as string[]
  const sites = steps.flatMap((s) => (tools.includes('read_page') ? (s.scope.sites ?? []) : []))
  const web = !tools.includes('read_page') ? '' : sites.length ? t('{sites} only', { sites: sites.join(', ') }) : t('Public web pages')
  return [mine.length ? t('Your {things}', { things: mine.join(t(', ')) }) : '', web].filter(Boolean).join(' · ')
}

export const putsWords = (p: Place): string => (p.kind === 'home' ? t('On Home') : p.kind === 'document' ? t('As a change to your document') : t('In its own chat'))

export const cantWords = (): string => t('It can’t send, change or open anything.')

export function costWords(tr: Trigger): string {
  if (tr.kind === 'page') return t('Looks once a day. Costs about nothing unless the page changes.')
  if (tr.kind === 'before-event') return t('Uses your AI service once before each meeting.')
  return t('About {n} runs a month on your AI service.', { n: runsPerMonth(tr.repeat) })
}

export function cardLines(trigger: Trigger, steps: Step[], place: Place, brief?: string): RecipeCardLines {
  return {
    when: whenStem(trigger),
    ...(trigger.kind === 'before-event' ? {} : { time: trigger.time }),
    looks: looksWords(trigger, steps),
    cant: cantWords(),
    puts: putsWords(place),
    cost: costWords(trigger),
    ...(brief ? { brief } : {})
  }
}

