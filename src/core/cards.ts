import { t } from '../shared/i18n'
import { domainToUnicode } from 'node:url'
import { wordDiff, type DiffPart } from '../shared/diff'
import type { ConfirmCard, FileLine, Receipt } from '../shared/types'
import type { Plan, Step } from './folders/changes'
import { describeWhen } from '../shared/when'
import type { GoalDraft, RecipeCardLines } from '../shared/plans'

// Confirm cards and their receipts (D-60). Main splits what a tool will do into the card's parts, so the host shown is
// the host the tool then reaches, and decides what makes a card unusual. The model never chooses either.

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s)

/** One line of a path: the start and the end, which is where a lookalike would differ. */
function middle(s: string, max = 44): string {
  if (s.length <= max) return s
  const half = Math.floor((max - 1) / 2)
  return `${s.slice(0, half)}…${s.slice(s.length - half)}`
}

/** Read this page? or Open this link? `URL` turns another alphabet into `xn--`, and drops any user name before `@`. */
export function pageCard(kind: 'read' | 'open', url: string): ConfirmCard {
  const title = kind === 'read' ? t('Read this page?') : t('Open this link?')
  const yes = kind === 'read' ? t('Read it') : t('Open it')
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return { kind, title, yes, host: cut(url, 80) }
  }
  const foreign = u.hostname.split('.').some((label) => label.startsWith('xn--'))
  const rest = u.pathname === '/' && !u.search ? '' : middle(u.pathname + u.search)
  return {
    kind,
    title,
    yes,
    host: u.host,
    ...(rest ? { rest } : {}),
    ...(foreign ? { readable: domainToUnicode(u.hostname), unusual: 'alphabet' as const } : u.protocol === 'http:' ? { unusual: 'http' as const } : {})
  }
}

/** Only shown when private data and outside words have met (D-41), so it's always unusual. */
export function searchCard(query: string, service: string): ConfirmCard {
  return { kind: 'search', title: t('Search the web for this?'), yes: t('Search'), query: cut(query, 500), service, unusual: 'private' }
}

export function reminderCard(item: string, when: Date | null): ConfirmCard {
  const at = when ? describeWhen(+when) : ''
  return { kind: 'reminder', title: t('Add this reminder?'), yes: t('Add it'), item: cut(item, 200), ...(at ? { when: at[0].toUpperCase() + at.slice(1) } : {}), list: t('In Reminders') }
}

/** D-73: a plan_event card. `when` is the time in words, e.g. "Thu 4 Dec, 14:00–16:00". */
export function eventCard(title: string, when: string): ConfirmCard {
  return { kind: 'event', title: t('Add this to your calendar?'), yes: t('Add it'), item: cut(title, 200), when }
}

export function jobCard(title: string, item: string, detail: string, later: boolean, overCap: boolean): ConfirmCard {
  return { kind: 'job', title, yes: later ? t('Schedule it') : t('Start it'), item, detail, ...(overCap ? { unusual: 'cap' as const } : {}) }
}

/** D-120: shown only once private data and outside words have met, so it's always unusual. */
export function pictureCard(service: string, description: string): ConfirmCard {
  return { kind: 'use', title: t('Send this to {service}?', { service }), yes: t('Make it'), service, item: t('A description for a picture'), query: cut(description, 500), unusual: 'private' }
}

/** D-115: before the words in a window are read. No "always": each window is its own yes. */
export function windowCard(app: string, title: string): ConfirmCard {
  return { kind: 'window', title: t('Read your {app} window?', { app }), yes: t('Read it'), item: cut(title || app, 60) }
}

/** D-110: what a recipe will do, in lines chosen in code. `from`: what has made its words worth checking. */
export function recipeCard(title: string, plan: RecipeCardLines, from?: 'page' | 'private'): ConfirmCard {
  return { kind: 'recipe', title: t('Set this up?'), yes: t('Start it'), item: cut(title, 60), plan, ...(from ? { unusual: from } : {}) }
}

export function goalCard(goal: GoalDraft, from?: 'page'): ConfirmCard {
  return { kind: 'goal', title: t('Plan this?'), yes: t('Start'), item: goal.title, goal, ...(from ? { unusual: from } : {}) }
}

export function goalChangeCard(goal: string, changes: string[]): ConfirmCard {
  return { kind: 'goal-change', title: t('Change this goal?'), yes: t('Change it'), item: goal, changes }
}

const done = (): Record<Exclude<ConfirmCard['kind'], 'files' | 'folder' | 'write'>, string> => ({ window: t('Read'), read: t('Read'), open: t('Opened'), search: t('Searched for'), reminder: t('Added'), job: 'Started', use: t('Used'), event: t('Added to your calendar'), recipe: t('Set up'), goal: t('Planned'), 'goal-change': t('Changed'), teach: t('Started') })

/** D-123: before Otty watches the user click through something. */
export const teachCard = (): ConfirmCard => ({ kind: 'teach', title: t('Teach Otty this?'), yes: t('Start'), item: t('Otty will watch what you click, not what you type.') })

/** A tool of a connection of the user's own, or a built-in that sends words out (D-54). `reads`: a read, not a change. */
export function connectionCard(service: string, item: string, args: string, reads = false): ConfirmCard {
  return {
    kind: 'use',
    title: reads ? t('Send this to {service}?', { service }) : t('Let {service} do this?', { service }),
    yes: reads ? t('Send') : t('Go ahead'),
    service,
    item: cut(item, 200),
    query: cut(args, 300)
  }
}

/**
 * D-107: exactly what will be written through a connection, and where. `verb` starts the receipt. The words are the
 * connection's and the model's; main only lays them out.
 */
export function writeCard(card: Omit<ConfirmCard, 'kind'> & { verb: string }): ConfirmCard {
  return { kind: 'write', ...card }
}

/** The line a card leaves behind. `why`: how it ended without the user's Skip, or that it's allowed from now on. */
export function receiptFor(card: ConfirmCard, allowed: boolean, why?: string): Receipt {
  const what = card.kind === 'use' ? `${card.service}: ${card.item}` : card.kind === 'teach' ? t('watching your clicks') : card.host ?? (card.query !== undefined ? `“${cut(card.query, 60)}”` : `“${card.item ?? ''}”`)
  const verb = !allowed ? t('Skipped') : card.kind === 'write' ? card.verb! : card.kind === 'files' ? t('Changed') : card.kind === 'folder' ? (card.folderId ? t('Allowed changes in') : t('Picked a folder')) : card.kind === 'job' && card.yes === t('Schedule it') ? t('Scheduled') : done()[card.kind]
  return { allowed, verb, what, ...(why ? { why } : {}) }
}

/** One picture of one window, to find a button that has no name (D-113). */
export function windowPictureCard(app: string, label: string, service: string): ConfirmCard {
  return {
    kind: 'use',
    title: t('Look at your {app} window to find “{label}”?', { app, label: cut(label, 60) }),
    yes: t('Send one picture'),
    item: t('One picture goes to {service}.', { service })
  }
}

/** D-109: Otty needs a folder. The button opens the panel, and picking there is what hands it over. */
export function folderCard(name: string): ConfirmCard {
  return { kind: 'folder', title: t('Which folder?'), yes: t('Choose a folder…'), ...(name ? { item: cut(name, 80) } : {}) }
}

export function allowChangesCard(folderId: string, name: string): ConfirmCard {
  return { kind: 'folder', title: t('Let Otty change files in {name}?', { name: cut(name, 80) }), yes: t('Allow changes'), folderId }
}

const MAX_DIFF = 6000

/** Word by word when it's short, else the lines that differ. */
function changedParts(before: string, after: string): DiffPart[] {
  const words = wordDiff(before, after)
  if (words) return words
  const a = before.split('\n')
  const b = after.split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const part = (kind: DiffPart['kind'], lines: string[]): DiffPart[] => (lines.length ? [{ kind, text: cut(lines.join('\n'), MAX_DIFF / 2) }] : [])
  return [...part('same', a.slice(Math.max(0, start - 2), start)), ...part('removed', a.slice(start, a.length - end)), ...part('added', b.slice(start, b.length - end))]
}

function fileLine(s: Step): FileLine {
  const path = cut(s.path, 120)
  if (s.kind === 'move') return { text: t('Move {from} to {to}', { from: cut(s.from!, 120), to: path }) }
  if (s.kind === 'trash') return { text: t('Trash {path}', { path }), warn: true }
  if (s.kind === 'create') return { text: t('New file {path}', { path }) }
  return { text: t('Replace {path}', { path }), warn: true, diff: changedParts(s.diff!.before, s.diff!.after) }
}

/** D-109: every change in the batch, counted by kind, with trashed and replaced files marked. */
export function filesCard(folder: string, note: string, plan: Plan): ConfirmCard {
  const n = (kind: Step['kind']) => plan.steps.filter((s) => s.kind === kind).length
  const summary = [
    n('move') && t('Move {n}', { n: n('move') }),
    n('create') && t('New files {n}', { n: n('create') }),
    plan.folders.length && t('New folders {n}', { n: plan.folders.length }),
    n('change') && t('Replace {n}', { n: n('change') }),
    n('trash') && t('Trash {n}', { n: n('trash') })
  ]
  return {
    kind: 'files',
    title: t('Change files in {folder}?', { folder: cut(folder, 80) }),
    yes: t('Change them'),
    item: cut(note, 200),
    summary: summary.filter(Boolean).join(' · '),
    files: [...plan.steps.map(fileLine), ...plan.folders.map((f) => ({ text: t('New folder {path}', { path: cut(f, 120) }) }))],
    ...(n('trash') || n('change') ? { unusual: 'files' as const } : {})
  }
}
