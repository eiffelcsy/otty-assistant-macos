import { t } from '../../shared/i18n'
import { maskSecrets } from '../../shared/secrets'
import type { RoutineStep } from '../../shared/routines'
import type { StepTarget } from '../../shared/types'
import { isPrivateApp } from '../act/risk'

// From the clicks the recorder saw to the steps a routine is made of (D-123). Pure, so it's tested without a Mac.

export interface Click {
  app: string
  bundle: string
  role: string
  name?: string
  field?: boolean
  secure?: boolean
  menu?: string[]
  in?: string[]
  at: number
}

export const MAX_STEPS = 20
/** Two clicks this close on one control are a double click. */
const DOUBLE_MS = 600

/**
 * A control's name as it's safe to keep, or ''. Words in quotes are the user's own ("Look Up “…”"), and an address or
 * a key can be a thing they typed that an app shows back as a button.
 */
export function safeName(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const name = raw.replace(/\s*[“"「『].*$/s, '').replace(/\s+/g, ' ').trim()
  if (name.length > 80 || /\S@\S+\.\S/.test(name) || maskSecrets(name).text !== name) return ''
  return name
}

const ROLES: Record<string, StepTarget['role']> = {
  AXButton: 'button',
  AXPopUpButton: 'button',
  AXMenuButton: 'button',
  AXDisclosureTriangle: 'button',
  AXLink: 'button',
  AXMenuItem: 'menu item',
  AXMenuBarItem: 'menu item',
  AXTextField: 'field',
  AXTextArea: 'field',
  AXSearchField: 'field',
  AXComboBox: 'field',
  AXRadioButton: 'tab',
  AXTab: 'tab',
  AXCheckBox: 'checkbox',
  AXSwitch: 'switch',
  AXRow: 'list row',
  AXCell: 'list row'
}

/** One click as a step, or null when it says nothing worth doing again. */
function stepOf(c: Click): RoutineStep | null {
  if (c.secure) return { text: t('Type your password'), you: true }
  const label = safeName(c.name)
  const path = (c.menu ?? []).map(safeName)
  const menu = path.length > 1 && path.every(Boolean) ? path : []
  const role = ROLES[c.role]
  const near = safeName(c.in?.[0])
  const app = c.app.slice(0, 60)
  const target: StepTarget = { label, ...(role ? { role } : {}), ...(menu.length ? { menu } : {}), ...(near ? { near } : {}), ...(app ? { app } : {}) }
  if (c.field) return label ? { text: t('Type in “{name}”', { name: label }), target, you: true } : { text: t('Type here'), you: true }
  if (!label) return null
  return { text: menu.length ? t('Choose {path}', { path: menu.join(' › ') }) : t('Click “{name}”', { name: label }), target }
}

const same = (a: Click, b: Click) => a.bundle === b.bundle && a.role === b.role && a.name === b.name && String(a.menu) === String(b.menu)
/** A menu opened on the way to the item that was picked. */
const opens = (a: Click, b: Click) => a.bundle === b.bundle && !!b.menu && (a.role === 'AXMenuBarItem' || a.role === 'AXMenuItem') && !!a.menu && a.menu.length < b.menu.length && a.menu.every((m, i) => m === b.menu![i])

/** The clicks as steps, and the app they're mostly in: double clicks merged, wandering dropped. */
export function steps(clicks: Click[]): { app: string; steps: RoutineStep[] } {
  const kept = clicks
    .filter((c) => !isPrivateApp({ name: c.app, bundleId: c.bundle }))
    // A click back into the field the user is already typing in, or the second of a double click.
    .filter((c, i, all) => !(i > 0 && same(all[i - 1], c) && (c.field || c.at - all[i - 1].at < DOUBLE_MS)))
    .filter((c, i, all) => !(all[i + 1] && opens(c, all[i + 1])))
  const made = kept.flatMap((c) => {
    const step = stepOf(c)
    return step ? [{ app: c.app, step }] : []
  })
  return { app: made[0]?.app.slice(0, 60) ?? '', steps: made.slice(0, MAX_STEPS).map((m) => m.step) }
}
