import { t } from '../../shared/i18n'
import type { Routine } from '../../shared/routines'
import type { Step, StepCard } from '../../shared/types'
import { isRisky, riskyLabel } from '../act/risk'

// A routine as the step card it's played from (D-123): the app first, then each control with Show me and Press it for
// me, exactly as any other steps.

export function routineCard(r: Routine): StepCard {
  const open = r.app ? [{ text: t('Open {app}', { app: r.app }), action: { kind: 'open' as const, target: r.app } }] : []
  const all: Step[] = [...open, ...r.steps]
  return {
    title: r.title,
    routine: { id: r.id },
    ...(r.app ? { app: { name: r.app } } : {}),
    steps: all.map((s) => ({ ...s, ...((s.action && isRisky(s.action)) || (s.target && riskyLabel(s.target.label)) ? { risky: true } : {}) }))
  }
}

/** The routine that goes by these words: its whole name first, then one that holds them. */
export function routineNamed(list: Routine[], name: string): Routine | null {
  const words = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
  const wanted = words(name)
  if (!wanted) return null
  return list.find((r) => words(r.title) === wanted) ?? list.find((r) => words(r.title).includes(wanted) || wanted.includes(words(r.title))) ?? null
}
