import { maskSecrets } from './secrets'
import type { StepCard, StepTarget } from './types'

// A kept checklist (D-113): a step card's words, or an answer's "- [ ]" lines, as a Pebble. It outlives its chat and
// every build, so it holds only what's shown and what Show me needs, and it's checked again on the way out.

export interface Checklist {
  title: string
  steps: { text: string; target?: StepTarget }[]
}

const MAX_STEPS = 12
const words = (v: unknown, max: number): string => (typeof v === 'string' ? maskSecrets(v.trim().slice(0, max)).text : '')

/** A target's safe words: what a control is called. `near` can quote the user's own screen, so it isn't kept. */
function safeTarget(raw: unknown): StepTarget | undefined {
  const t = (raw ?? {}) as Record<string, unknown>
  const label = words(t.label, 80)
  if (!label) return undefined
  const menu = Array.isArray(t.menu) ? t.menu.map((m) => words(m, 80)).filter(Boolean).slice(0, 6) : []
  const app = words(t.app, 60)
  return { label, ...(typeof t.role === 'string' ? { role: t.role as StepTarget['role'] } : {}), ...(menu.length ? { menu } : {}), ...(app ? { app } : {}) }
}

export function parseChecklist(code: string): Checklist | null {
  let data: { title?: unknown; steps?: unknown }
  try {
    data = JSON.parse(code) as typeof data
  } catch {
    return null
  }
  if (!data || !Array.isArray(data.steps)) return null
  const steps = data.steps.slice(0, MAX_STEPS).flatMap((raw): Checklist['steps'] => {
    const s = (raw ?? {}) as Record<string, unknown>
    const text = words(s.text, 300)
    const target = safeTarget(s.target)
    return text ? [{ text, ...(target ? { target } : {}) }] : []
  })
  return steps.length ? { title: words(data.title, 80) || 'Checklist', steps } : null
}

/** A step card as it's kept. Ticks and notes stay behind, so keeping the same card again finds it. */
export function checklistCode(card: Pick<StepCard, 'title' | 'steps'>): string {
  return JSON.stringify(parseChecklist(JSON.stringify({ title: card.title, steps: card.steps.map((s) => ({ text: s.text, target: s.target })) })))
}

/** The answer's "- [ ]" lines as a checklist's code, or null when it has none. Lines inside code blocks don't count. */
export function taskList(text: string): string | null {
  const plain = text.replace(/^(```|~~~)[\s\S]*?^\1\s*$/gm, '')
  const steps = [...plain.matchAll(/^\s*[-*+]\s+\[[ xX]\]\s+(.+)$/gm)].map((m) => ({ text: m[1].replace(/[*_`]/g, '') }))
  if (!steps.length) return null
  const heading = /^#{1,4}\s+(.+)$/m.exec(plain)?.[1]
  return JSON.stringify(parseChecklist(JSON.stringify({ title: heading ?? 'Checklist', steps })))
}
