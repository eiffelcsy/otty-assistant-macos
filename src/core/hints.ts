import { mathTier } from '../shared/math'

// Short per-turn nudges, added to the turn's note (never the system prompt, so the cache holds), for the cases
// where code knows something the model tends to forget. Found by the eval: with only the system prompt's rules,
// DeepSeek did easy sums in its head and wrote Excel steps as a numbered list. Scaffolds: retest on every model
// upgrade, and remove a hint once the eval passes without it.

/** "How do I…", "how to…", "where do I find…": a question whose answer is likely steps on the Mac. */
export const HOW_TO = /^\s*(?:how\s+(?:do|can|should|would)\s+i\b|how\s+to\b|where\s+(?:do|can)\s+i\b|what\s+are\s+the\s+steps\b|steps\s+to\b|show\s+me\s+how\b)|點樣|怎麼|怎样|如何/i

/**
 * Something lasting the user says about themself: "I've been learning…", "I work in…", "my daughter…".
 * Deliberately narrow ("I'm stuck" isn't it). The hint only asks the model to consider remember; guard.ts decides.
 */
const ABOUT_ME = /\bI(?:'|’)ve been \w+ing\b|\bI(?:'|’)m (?:learning|studying|training for|moving to|allergic to)\b|\bI (?:work (?:as|at|in|for)|live in|study|teach)\b|\bmy (?:job|son|daughter|wife|husband|partner|kids?|children|boss|school|university)\b|我(?:學緊|学紧|在學|在学|住喺|住在|做緊)|我嘅(?:仔|女|老公|老婆|工作)/i

/** An explicit request for a picture: "draw…", "make a pie chart", "turn this into slides". */
const DRAW =
  /^\s*(?:please\s+)?(?:draw|sketch|diagram|chart|visuali[sz]e|map out)\b|\b(?:draw|sketch|make|create|give me|turn\b.{0,40}\binto|show\b.{0,20}\bas)\b.{0,60}\b(?:diagram|flow ?chart|pie chart|bar chart|chart|graph|slides?|deck|presentation|mind ?map|timeline|picture|drawing|illustration)\b|畫|画|圖表|图表|簡報|简报/i

export interface HintInput {
  typed: string
  /** A snip or picture came with the question. */
  picture?: boolean
  /** The app the user is in, if Otty knows it. */
  app?: string | null
  /** That app's version, when the Mac said. */
  version?: string
  /** Otty may look things up on the web. */
  web?: boolean
  /** "Let Otty learn about me" is on. */
  learn?: boolean
  /** This chat has a table of the user's own (D-35), so a chart should come from make_chart, not a guess. */
  table?: boolean
}

/**
 * "I can't start the essay", "I don't know where to begin", "I keep putting it off" (D-92). Without the hint the
 * model gives advice about motivation, or one long plan, instead of a first step small enough to begin.
 */
const STUCK_START =
  /\b(?:can(?:'|’)?t|cannot|can not|struggling to|unable to|hard to)\s+(?:get\s+)?(?:start|begin)|\b(?:don(?:'|’)?t|do not) know (?:where|how) to (?:start|begin)|\bwhere (?:do I|to|should I) (?:even )?(?:start|begin)\b|\b(?:putting (?:it |this )?off\b|procrastinat)|唔知點開始|不知道從何|不知道怎么开始|拖延/i

/** "Plot", "graph", "chart" or "how many … by month": asking to see the data, not a diagram of an idea. */
const CHART_DATA = /\b(?:chart|graph|plot|visuali[sz]e|bar|pie|trend|by (?:month|year|day|week))\b|圖表|图表/i

export function turnHints({ typed, picture = false, app, version, web = false, learn = false, table = false }: HintInput): string[] {
  const hints: string[] = []
  const tier = mathTier(typed, picture)
  if (tier === 'calculation' || tier === 'problem') hints.push('[This needs numbers worked out: use calculate for them, even easy ones.]')
  if (HOW_TO.test(typed)) {
    hints.push(`[If the answer is steps I'll do ${app ? `in ${app}` : 'on my Mac'}, use show_steps, not a numbered list.]`)
    // D-94: menus move between versions, and a model remembers old ones.
    if (app && version && web) hints.push(`[I have ${app} ${version}. Unless you're sure where this is in that version, look up its maker's own help with search_web first, and use the names it uses.]`)
  }
  // A chart of the user's data comes from their rows. A model asked to draw it writes numbers from its head.
  if (table && CHART_DATA.test(typed)) hints.push('[Chart my data with make_chart, which adds up the rows itself. Use only the numbers it returns.]')
  else if (DRAW.test(typed)) hints.push('[I asked for a picture: answer with a ```mermaid, ```svg or ```slides block, after one sentence on what it shows.]')
  if (STUCK_START.test(typed))
    hints.push('[I’m finding it hard to get started: use show_steps with 3 to 7 small steps, the first under 5 minutes, and set first_step_minutes. Keep the words kind and short.]')
  if (learn && ABOUT_ME.test(typed)) hints.push('[I said something about myself: if it will still matter in a month, remember it.]')
  return hints
}
