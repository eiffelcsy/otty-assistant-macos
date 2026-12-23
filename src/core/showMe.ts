import type { FoundTarget, StepApp, StepTarget } from '../shared/types'
import { riskyLabel } from './act/risk'
import type { LocateResult } from './hands'

// Show me (D-94): the paw points, the user presses. The model named the control; code finds it on the Mac and
// points, walking a menu path one level at a time as the user opens it. Nothing here clicks or types. No electron:
// the Mac's hands come in through `MacHands` (D-90).

export interface PointHands {
  locate(target: StepTarget, app: StepApp | null, wait?: number): Promise<LocateResult>
  point(found: FoundTarget, words: string, risky: boolean): void
}

/** The control's own words count too: a page or a wrong label can't talk the paw past its warning. */
export const riskyTarget = (target: StepTarget, found: FoundTarget): boolean => riskyLabel([target.label, ...(target.menu ?? []), found.name ?? ''].join(' '))

/** What the step says when there's nothing to point at, in words the user can act on. */
export function missingNote(target: StepTarget, why: Exclude<LocateResult, { found: FoundTarget }>['why']): string {
  switch (why) {
    case 'no-access':
      return 'Show me needs Accessibility for Otty: System Settings › Privacy & Security › Accessibility.'
    case 'no-app':
      return `Open ${target.app ?? 'the app this step is in'}, then press Show me again.`
    case 'not-found':
      return target.menu?.length
        ? `I can’t spot “${target.label}” on your screen. It may be in the ${target.menu[0]} menu.`
        : `I can’t spot “${target.label}” on your screen. It may be on another tab, or further down.`
    case 'twice':
      return `“${target.label}” is on your screen in more than one place, so I can’t tell which one it is.`
    default:
      return 'Otty couldn’t look for it just now. Try Show me again.'
  }
}

/** What Otty says beside the paw: the menu to open first, then the step itself (or the control's name). */
export function pointWords(target: StepTarget, found: FoundTarget, say?: string): string {
  const menu = target.menu ?? []
  if (found.how === 'menu' && found.level !== undefined && found.level < menu.length - 1) return `Open ${menu[found.level]}`
  return say?.trim() || target.label
}

/** Still a menu above the item to open. */
const partway = (target: StepTarget, found: FoundTarget) => found.how === 'menu' && found.level !== undefined && found.level < (target.menu?.length ?? 0) - 1

/**
 * Points at the target, following a menu path while the user opens it. Resolves to the control the paw ended on, or
 * a note for the step when there was nothing to point at. `alive` turns false when another Show me starts or the user stops it.
 */
export async function showMe(hands: PointHands, target: StepTarget, app: StepApp | null, alive: () => boolean, say?: string): Promise<{ on?: FoundTarget; note?: string }> {
  const first = await hands.locate(target, app)
  if (!first.found) return { note: missingNote(target, first.why) }
  let found: FoundTarget = first.found
  for (let hops = 0; alive() && hops < 12; hops++) {
    hands.point(found, pointWords(target, found, say), riskyTarget(target, found))
    if (!partway(target, found)) return { on: found }
    const next = await hands.locate(target, app, found.level)
    // The user didn't open the menu in time: the paw stays until it fades.
    if (!next.found || !alive()) return {}
    found = next.found
  }
  return {}
}
