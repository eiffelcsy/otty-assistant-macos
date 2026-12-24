import type { ConfirmCard, Grant } from '../shared/types'
import { safetyOf, type RunTaint } from './toolSafety'

// One decision for every tool call: go ahead, ask, or refuse. It reads the tool's row in `toolSafety.ts`, what the run
// holds so far, and what the user has said yes to for good. A card is how "ask" looks. Anything that widens what Otty
// may do is a grant here, added by the user's own press and taken back in Settings, never another special case.

/** What a decision goes by. `ToolContext` is one. */
export interface PolicyRun {
  allowed: ReadonlySet<string>
  taint?: RunTaint
  /** True when this exact address came from the user, a search or a page, not from the model. */
  knownUrl(url: string): boolean
  /** The user has already said no to this address in this work. */
  denied?(url: string): boolean
  /** The user pressed "Always for this site" for this tool. */
  granted?(tool: Grant['tool'], host: string): boolean
  /** D-106: true when these words are all ones the user typed in this chat. */
  ownWords?(words: string): boolean
}

const met = (taint?: RunTaint) => Boolean(taint?.private && taint.outside)

/**
 * The site a grant would be for, or null when none may count: only reading and opening pages, only over https and in
 * plain letters. Never once private data and outside words have met, because an address can carry words out; and
 * opening uses the user's own signed-in browser, so never at all after outside words.
 */
export function grantFor(tool: string, url: string | undefined, taint?: RunTaint): Omit<Grant, 'at'> | null {
  if ((tool !== 'read_page' && tool !== 'open_url') || !url || met(taint) || (tool === 'open_url' && taint?.outside)) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.username && !u.password && !u.hostname.split('.').some((l) => l.startsWith('xn--')) ? { tool, host: u.host } : null
  } catch {
    return null
  }
}

export function decide(tool: string, run: PolicyRun, url?: string, words?: string): 'allow' | 'ask' | 'refuse' {
  const safety = safetyOf(tool)
  if (!safety || !run.allowed.has(tool)) return 'refuse'
  if (url && run.denied?.(url)) return 'refuse'
  if (safety.asks === 'never') return 'allow'
  if (safety.asks === 'mixed') return !met(run.taint) || (words !== undefined && run.ownWords?.(words)) ? 'allow' : 'ask'
  if (safety.asks === 'address' && url && run.knownUrl(url)) return 'allow'
  const grant = grantFor(tool, url, run.taint)
  return grant && run.granted?.(grant.tool, grant.host) ? 'allow' : 'ask'
}

/** Whether a call may go ahead, asking with its card when the decision is to ask. */
export async function permit(tool: string, ctx: PolicyRun & { confirm(card: ConfirmCard, url?: string): Promise<boolean> }, card: () => ConfirmCard, url?: string, words?: string): Promise<boolean> {
  const verdict = decide(tool, ctx, url, words)
  return verdict === 'allow' || (verdict === 'ask' && ctx.confirm(card(), url))
}
