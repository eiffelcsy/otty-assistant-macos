import type { Step, StepAction, StepApp, StepCard, StepTarget } from '../../shared/types'

// What the model sent, as a card. Nothing it sends is trusted to have the right shape.

const MAX_STEPS = 12
const MAX_TEXT = 300
const MAX_PASTE = 4_000

function action(raw: unknown): StepAction | undefined {
  const a = (raw ?? {}) as Record<string, unknown>
  const text = typeof a.text === 'string' ? a.text.slice(0, MAX_PASTE) : ''
  switch (a.kind) {
    case 'paste':
      return text ? { kind: 'paste', text, mode: a.mode === 'insert' ? 'insert' : 'replace' } : undefined
    case 'copy':
      return text ? { kind: 'copy', text } : undefined
    case 'open':
      return typeof a.target === 'string' && a.target ? { kind: 'open', target: a.target.slice(0, 500) } : undefined
    case 'menu': {
      const path = Array.isArray(a.path) ? a.path.map(String).filter(Boolean).slice(0, 6) : []
      return path.length >= 2 ? { kind: 'menu', path } : undefined
    }
    case 'keys':
      return typeof a.combo === 'string' && a.combo ? { kind: 'keys', combo: a.combo.slice(0, 40) } : undefined
    default:
      return undefined
  }
}

const ROLES: StepTarget['role'][] = ['button', 'menu item', 'field', 'tab', 'checkbox', 'switch', 'list row', 'icon']
/** Numbers that look like coordinates: a target is words, never a place (D-94). */
const PLACE = /^\s*\(?\s*\d+\s*,\s*\d+\s*\)?\s*$/
/** “the cell”, “a row”: a description, not the words on a control, so there's nothing to find. */
const DESCRIBED = /^(the|a|an|any|your|this|that)\s/i

/** D-94: the words a control is called by. Anything else is dropped, never guessed. */
export function target(raw: unknown): StepTarget | undefined {
  const t = (raw ?? {}) as Record<string, unknown>
  const label = typeof t.label === 'string' ? t.label.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  if (!label || PLACE.test(label) || DESCRIBED.test(label)) return undefined
  const role = ROLES.find((r) => r === t.role)
  const menu = Array.isArray(t.menu) ? t.menu.filter((m): m is string => typeof m === 'string' && m.trim() !== '').map((m) => m.trim().slice(0, 80)).slice(0, 6) : []
  const near = typeof t.near === 'string' ? t.near.trim().slice(0, 80) : ''
  const app = typeof t.app === 'string' ? t.app.trim().slice(0, 60) : ''
  return { label, ...(role ? { role } : {}), ...(menu.length ? { menu } : {}), ...(near ? { near } : {}), ...(app ? { app } : {}) }
}

/** Null when there's nothing to show. An action Otty can't read just leaves a step to do by hand. */
export function stepCard(args: Record<string, unknown>, app: StepApp | null): StepCard | null {
  const steps: Step[] = (Array.isArray(args.steps) ? args.steps : []).slice(0, MAX_STEPS).flatMap((raw): Step[] => {
    const s = (raw ?? {}) as Record<string, unknown>
    const text = String(s.text ?? '').trim().slice(0, MAX_TEXT)
    const act = action(s.action)
    const aim = target(s.target)
    return text ? [{ text, ...(act ? { action: act } : {}), ...(aim ? { target: aim } : {}) }] : []
  })
  if (!steps.length) return null
  // D-92: only a whole number of minutes a first step could take; anything else is just a checklist.
  const minutes = Math.round(Number(args.first_step_minutes))
  const start = minutes >= 1 && minutes <= 25 ? { start: { minutes } } : {}
  return { title: String(args.title ?? '').trim().slice(0, 80) || 'Steps', steps, ...(app ? { app } : {}), ...start }
}
