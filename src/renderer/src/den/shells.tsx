import { useId, type CSSProperties } from 'react'
import type { KeepsakeId } from '../../../shared/den'

// The keepsakes, drawn in code (D-124): five kinds of shell and sea glass, each in its own colour from the palette,
// shaded in three tones with a lit edge. Every one is a `<g>` on a 48 grid.

export type ShellForm = 'scallop' | 'snail' | 'cowrie' | 'spire' | 'glass' | 'clam'

const LOOKS: Record<KeepsakeId, [ShellForm, string]> = {
  question: ['scallop', 'var(--chart-4)'],
  highlight: ['glass', 'var(--chart-3)'],
  snip: ['snail', 'var(--chart-2)'],
  file: ['cowrie', 'var(--chart-4)'],
  lookup: ['spire', 'var(--chart-1)'],
  goal: ['scallop', 'var(--chart-2)'],
  document: ['cowrie', 'var(--chart-1)'],
  word: ['glass', 'var(--chart-5)'],
  routine: ['snail', 'var(--chart-3)'],
  feature: ['spire', 'var(--chart-5)'],
  keep: ['glass', 'var(--chart-6)'],
  calendar: ['cowrie', 'var(--chart-6)'],
  promise: ['scallop', 'var(--chart-3)'],
  hundred: ['snail', 'var(--chart-4)']
}

/** Lines drawn over the body: in the shade (`dark`) and where the light catches (`lit`). */
const FORMS: Record<ShellForm, { body: string; dark: string; lit: string }> = {
  scallop: {
    body: 'M24 41 C19 41 16 40 14 38 L10 37 C6 32 3 25 5 19 C6 14 9 13 11 13 C12 9 16 7 19 9 C21 5 27 5 29 9 C32 7 36 9 37 13 C39 13 42 14 43 19 C45 25 42 32 38 37 L34 38 C32 40 29 41 24 41 Z',
    dark: 'M23 38 C19 29 14 20 11 14 M24 38 C22 28 20 17 19 10 M24.500 38 C25 27 27 17 29 10 M25 38 C29 29 34 20 37 14 M22.500 38 C17 32 11 27 7 22 M26 38 C31 32 37 27 41 22 M14 38 C20 35.500 28 35.500 34 38',
    lit: 'M20 33 C17 27 14 21 12 17 M23 28 C22 22 21 16 21 12 M28 29 C29 22 30 16 31 12'
  },
  snail: {
    body: 'M6 34 C4 20 14 8 27 8 C39 8 45 17 44 26 C43 34 37 39 31 38 C36 39 41 40 42 42 C32 43 12 43 9 40 C7 38 6 36 6 34 Z',
    dark: 'M31 38 C22 39 16 32 17 24 C18 17 24 14 29 15 C35 16 38 21 37 26 C36 31 31 33 28 31 C24 29 24 24 27 22 C30 20 33 23 31 26 M11 36 C10 30 11 24 14 19 M36 34 C39 32 41 29 42 25',
    lit: 'M10 27 C12 17 19 11 27 11 M22 24 C23 20 26 18 29 18 M33 12 C37 14 40 17 41 20'
  },
  cowrie: {
    body: 'M24 6 C34 6 40 16 40 26 C40 36 33 43 24 43 C15 43 8 36 8 26 C8 16 14 6 24 6 Z',
    dark: 'M25 10 C22 18 26 24 23 31 C22 35 23 38 24 40 M23 14 l-3 1 M24.500 19 l-3 .500 M24.500 24 l-3.500 0 M24 29 l-3.500 0 M23 34 l-3.500 .500 M27 16 l3 -1 M27 22 l3.500 0 M26 28 l3.500 .500 M25.500 34 l3 1',
    lit: 'M15 17 C12 23 12 31 16 36 M18 12 C16 14 15 15 14.500 17'
  },
  spire: {
    body: 'M9 7 C17 6 27 11 34 19 C39 24 43 30 42 35 C41 41 33 43 28 40 C27 37 24 37 23 35 C20 34 18 32 19 30 C15 29 14 26 15 23 C11 22 10 19 12 16 C9 14 8 11 9 7 Z',
    dark: 'M12 16 C16 17 20 15 23 12 M15 23 C20 25 27 21 30 16 M19 30 C25 33 34 27 37 23 M23 35 C29 40 39 35 41 30 M32 40 C30 36 32 32 36 31',
    lit: 'M13 10 C16 10 19 11 21 12 M17 20 C20 20 24 18 27 15 M21 27 C25 27 31 24 34 21 M26 34 C30 34 34 33 37 30'
  },
  glass: {
    body: 'M15 10 C22 6 34 8 39 16 C44 23 42 33 34 38 C27 43 15 41 10 34 C5 27 7 15 15 10 Z',
    dark: 'M13 33 C18 37 27 38 33 34 M37 29 C39 26 39 22 38 20 M17 31 l.100 0 M31 29 l.100 0 M28 33 l.100 0',
    lit: 'M13 24 C13 17 18 12 25 12 M29 13 C31 13.500 32 14 33 15'
  },
  clam: {
    body: 'M24 10 C35 10 44 20 44 30 C44 34 41 36 37 36 L30 37 C28 40 20 40 18 37 L11 36 C7 36 4 34 4 30 C4 20 13 10 24 10 Z',
    dark: 'M8 30 C12 21 18 17 24 17 C30 17 36 21 40 30 M12 33 C15 27 19 24 24 24 C29 24 33 27 36 33 M18 37 C20 33 28 33 30 37',
    lit: 'M11 23 C14 17 19 14 24 13.500 M17 29 C19 26 21 25 24 24.500'
  }
}

export function Shell({ form, tone, className = '' }: { form: ShellForm; tone: string; className?: string }) {
  const id = useId()
  const f = FORMS[form]
  return (
    <svg className={`shell shell--${form} ${className}`} viewBox="0 0 48 48" style={{ '--shell': tone } as CSSProperties} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id} cx="0.32" cy="0.26" r="0.85">
          <stop offset="0" className="shell__light" />
          <stop offset="0.55" className="shell__base" />
          <stop offset="1" className="shell__deep" />
        </radialGradient>
      </defs>
      <ellipse className="shell__shadow" cx="25" cy="43" rx="15" ry="3" />
      <path className="shell__body" d={f.body} fill={`url(#${id})`} />
      <path className="shell__dark" d={f.dark} />
      <path className="shell__lit" d={f.lit} />
    </svg>
  )
}

export const KeepsakeShell = ({ id, className }: { id: KeepsakeId; className?: string }) => <Shell form={LOOKS[id][0]} tone={LOOKS[id][1]} className={className} />
