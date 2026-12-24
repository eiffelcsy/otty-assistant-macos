import { t } from './i18n'

// Otty's den (D-124): what was done together, kept. Nothing here runs out, decays or is taken back; the only count that
// ever goes down is the snack basket, as Otty eats.

export const KEEPSAKES = ['question', 'highlight', 'snip', 'file', 'lookup', 'goal', 'document', 'word', 'routine', 'feature', 'keep', 'calendar', 'promise', 'hundred'] as const
export type KeepsakeId = (typeof KEEPSAKES)[number]

/** What the user did that the den hears of. A snack each, once a day for each kind. */
export type DenEvent = 'question' | 'highlight' | 'snip' | 'file' | 'phrase' | 'lookup'

export const SNACKS_A_DAY = 5
export const SNACKS_WAITING = 5
export const PROMISES_MAX = 3
export const PROMISE_CHARS = 60

export interface Keepsake {
  id: KeepsakeId
  at: number
  /** Earned since the den was last open, so it shines once. */
  fresh: boolean
}

export interface Promised {
  id: string
  text: string
  everyDay: boolean
  kept: boolean
}

export type StoryItem = { at: number } & ({ kind: 'keepsake'; id: KeepsakeId } | { kind: 'goal'; title: string } | { kind: 'month' } | { kind: 'year'; years: number })

/** This month only, and only what grew. */
export interface DenStats {
  words: number
  kept: number
  lookups: number
  promises: number
}

export interface DenPage {
  keepsakes: Keepsake[]
  snacks: number
  promises: Promised[]
  story: StoryItem[]
  stats: DenStats
}

/** A keepsake's name, its one line once it's there, and how to find it while it isn't. */
export function keepsakeWords(id: KeepsakeId): { title: string; line: string; hint: string } {
  const all: Record<KeepsakeId, [string, string, string]> = {
    question: [t('First hello'), t('The first thing you asked Otty.'), t('Ask Otty anything')],
    highlight: [t('First highlight'), t('Some words you picked out together.'), t('Highlight some words and ask about them')],
    snip: [t('First snip'), t('A little piece of your screen, shared.'), t('Snip something on screen')],
    file: [t('First file'), t('The first file you opened together.'), t('Drop a file on Otty')],
    lookup: [t('First look-up'), t('Otty went digging and came back.'), t('Let Otty look into something')],
    goal: [t('First goal reached'), t('You saw something through.'), t('Finish a goal')],
    document: [t('First document'), t('A page made side by side.'), t('Make a document with Otty')],
    word: [t('First word saved'), t('A word to hold on to.'), t('Save a word to your phrasebook')],
    routine: [t('First routine'), t('You showed Otty how you do it.'), t('Show Otty a routine')],
    feature: [t('First little invention'), t('Something new that you asked for.'), t('Ask Otty to make you a feature')],
    keep: [t('First keep'), t('Tucked safely into the Pouch.'), t('Keep a chart or drawing')],
    calendar: [t('First plan'), t('A time set aside together.'), t('Ask Otty to plan an event')],
    promise: [t('First little promise'), t('You did the small thing.'), t('Tick a little promise')],
    hundred: [t('A hundred things kept'), t('Look how much you’ve gathered.'), t('Keep words, documents and drawings')]
  }
  const [title, line, hint] = all[id]
  return { title, line, hint }
}
