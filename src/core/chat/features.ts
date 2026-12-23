import { randomUUID } from 'crypto'
import type { ChatEvent, FeatureCard } from '../../shared/types'
import { cleanManifest } from '../../shared/features/kit'
import { t } from '../../shared/i18n'
import { buildFeature, type BuildRequest, type Built } from '../features/build'
import type { FeatureRow, FeatureStore } from '../features/store'
import type { Thread } from '../store'
import { text, type ToolOutcome } from '../tools'
import type { Answer } from './turn'

// `build_feature` (D-55). Only the user's own typed words can ask for a feature: a page or a file never can.

const ASKS = /\b(make|build|create|add|change|turn|fix|update|i want|i need|give me|can you do)\b|做|整|製作|建|加|改|修|想要|我要|幫我/i

export const asksToMake = (typed: string): boolean => ASKS.test(typed)

/** The one `id` names, by its id or its name. */
function find(store: FeatureStore, id: string): FeatureRow | undefined {
  const wanted = id.trim().toLowerCase()
  return wanted ? store.list().find((f) => f.id === id || f.name.toLowerCase() === wanted) : undefined
}

export interface FeatureTurn {
  store: FeatureStore
  thread: Thread
  answer: Answer
  typed: string
  /** This chat has read someone else's words, so only the typed ones go to the builder. */
  outside: boolean
  provider: BuildRequest['provider']
  signal: AbortSignal
  tell(e: ChatEvent): void
}

export async function buildForChat(turn: FeatureTurn, args: Record<string, unknown>): Promise<ToolOutcome> {
  const { store, answer, typed, outside } = turn
  if (!asksToMake(typed)) return { result: 'Not built: the user didn’t ask for a feature in their own words. Only they can ask.', status: 'denied' }
  const row = find(store, text(args, 'id'))
  const was = row && store.versions(row.id).find((v) => v.n === row.version)
  let current: BuildRequest['current']
  if (was) {
    try {
      current = { manifest: cleanManifest(JSON.parse(was.manifest)), code: was.code, state: store.data(row.id, 'state') }
    } catch {
      /* a damaged one is built afresh */
    }
  }
  const request = (outside ? typed : text(args, 'request') || typed).slice(0, 2_000)
  const card: FeatureCard = { card: randomUUID(), id: row?.id ?? randomUUID(), version: 0, name: row?.name ?? '', icon: row?.icon ?? 'apps', uses: [], state: 'building', ...(row ? { update: true } : {}), ...(outside ? { outside: true } : {}) }
  const show = (next: FeatureCard) => {
    answer.features = [...(answer.features ?? []).filter((f) => f.card !== next.card), next]
    turn.tell({ type: 'feature', id: answer.id, feature: next })
  }
  show(card)
  let built: Built | null = null
  try {
    built = await buildFeature({ request, current, provider: turn.provider, signal: turn.signal })
  } catch (err) {
    if (turn.signal.aborted) {
      answer.features = answer.features?.filter((f) => f.card !== card.card)
      throw err
    }
    console.error('Could not build a feature', (err as Error).message)
  }
  if (!built) {
    show({ ...card, state: 'failed' })
    return { result: 'It couldn’t be made to work. Say so, and offer to try a simpler version.', status: 'error' }
  }
  const { manifest, code } = built
  const now = Date.now()
  if (!row) store.create({ id: card.id, name: manifest.name, icon: manifest.icon, version: 1, state: 'draft', createdAt: now })
  const version = store.addVersion(card.id, { manifest: JSON.stringify(manifest), code, asked: request.slice(0, 200), at: now })
  if (row?.state === 'draft') store.update(card.id, { version, name: manifest.name, icon: manifest.icon }, now)
  show({ ...card, version, name: manifest.name, icon: manifest.icon, about: manifest.about, uses: manifest.uses, state: 'ready' })
  return {
    result: `Built “${manifest.name}”. A card under your answer shows a preview with a button to ${row && row.state !== 'draft' ? 'update' : 'add'} it. Say so in one short line; don’t describe the code.`,
    status: 'done',
    chip: { label: t('Built “{name}”', { name: manifest.name }) }
  }
}
