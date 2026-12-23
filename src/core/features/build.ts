import api from './api.md?raw'
import { replyOf } from './turn'
import { cleanManifest, eventsIn, outline, walkNodes, type Json, type Manifest, type Node } from '../../shared/features/kit'
import type { Message, Provider } from '../providers/types'
import { Runner, memoryNotes, pretendFns } from './host'

// The builder (D-55): the model writes a feature, and code decides whether it works before anyone sees it. Its three
// tools are this run's own, never in TOOLS. No electron.

export const TRIES = 8
const ROUNDS = 24
const FUZZ = 50
const SLOW_VIEW = 50

const fn = (name: string, description: string, properties: object, required: string[]) => ({
  type: 'function' as const,
  function: { name, description, parameters: { type: 'object', properties, required } }
})

const BUILD_TOOLS = [
  fn('write_feature', 'Save the feature and check it.', { manifest: { type: 'object' }, code: { type: 'string' } }, ['manifest', 'code']),
  fn(
    'try_feature',
    'Press things in the feature you wrote, from a fresh start, and read what it shows.',
    { events: { type: 'array', items: { type: 'object', properties: { event: { type: 'string' }, value: {} }, required: ['event'] } } },
    ['events']
  ),
  fn('done', 'The feature works and is what was asked for.', {}, [])
]

export interface Built {
  manifest: Manifest
  code: string
}

/** The same numbers every run, so a failure can be had again. */
function dice(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 48271) + 1) >>> 0
    return seed / 4294967296
  }
}

function hasEmptyState(tree: Node): boolean {
  const parts = walkNodes(tree)
  return !parts.some((n) => n.type === 'list' && !n.items.length) || parts.some((n) => n.type === 'empty')
}

/**
 * Every check a feature has to pass: it starts, draws and answers every event it offers, 50 random ones don't break
 * it, its view is quick, and a list with nothing in it says so. `state`: what an added one already holds, which a new
 * version has to carry on from. Throws with a reason the builder can act on.
 */
export async function checkFeature(manifest: unknown, code: string, state?: string): Promise<{ manifest: Manifest; tree: Node }> {
  const m = cleanManifest(manifest)
  if (code.length > 100_000) throw new Error('The code is over 100 KB.')
  const open = async (saved?: string) => {
    const notes = memoryNotes()
    if (saved !== undefined) notes.setData('state', saved)
    return Runner.open(m, code, pretendFns(notes), notes, Date.now)
  }
  const step = async (what: string, work: () => Promise<unknown>) => {
    try {
      await work()
    } catch (err) {
      throw new Error(`${what}: ${(err as Error).message}`)
    }
  }
  const runner = await open()
  try {
    let tree!: Node
    await step('start and view', async () => void (tree = await runner.view()))
    const began = Date.now()
    await step('view', async () => void (await runner.view()))
    if (Date.now() - began > SLOW_VIEW) throw new Error(`view takes over ${SLOW_VIEW} ms. Make it cheaper.`)
    for (const need of ['start', 'view', 'on', ...(m.uses.includes('home') ? ['home'] : []), ...(m.timers ? ['tick'] : [])])
      if (!(await runner.has(need))) throw new Error(`exports.${need} is missing.`)
    if (!hasEmptyState(tree)) throw new Error('Show an empty part when there is nothing in the list yet.')
    const seen = new Map(eventsIn(tree).map((e) => [`${e.event} ${JSON.stringify(e.value)}`, e]))
    const press = async (e: { event: string; value: Json }) => {
      await step(`on("${e.event}", ${JSON.stringify(e.value)})`, () => runner.on(e.event, e.value))
      await step(`view after "${e.event}"`, async () => {
        const next = await runner.view()
        if (!hasEmptyState(next)) throw new Error('Show an empty part when there is nothing in the list.')
        for (const x of eventsIn(next)) if (seen.size < 100) seen.set(`${x.event} ${JSON.stringify(x.value)}`, x)
      })
    }
    for (const e of [...seen.values()].slice(0, 40)) await press(e)
    const random = dice(7)
    const values: Json[] = [null, '', 'x'.repeat(200), -1, 0, 1e9, true, { a: [1] }]
    const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)]
    for (let i = 0; i < FUZZ; i++) {
      const known = [...seen.values()]
      const event = random() < 0.2 || !known.length ? { event: 'nonsense', value: pick(values) } : { event: pick(known).event, value: random() < 0.5 ? pick(known).value : pick(values) }
      await press(event)
    }
    for (const t of [...(m.timers ?? []).map((x) => x.id), 'unknown']) await step(`tick("${t}")`, async () => void (await runner.tick(t), await runner.view()))
    if (m.uses.includes('home')) await step('home', async () => void (await runner.home()))
    if (state !== undefined) {
      const carried = await open(state)
      try {
        await step('view with the state it already holds', async () => void (await carried.view()))
      } finally {
        carried.dispose()
      }
    }
    return { manifest: m, tree }
  } finally {
    runner.dispose()
  }
}

export interface BuildRequest {
  /** What the user asked for. */
  request: string
  /** The one being changed, with what was wrong with it, if it stopped working. */
  current?: Built & { state?: string }
  provider: Provider
  signal: AbortSignal
}

async function tried(built: Built, events: unknown): Promise<string> {
  const notes = memoryNotes()
  const runner = await Runner.open(built.manifest, built.code, pretendFns(notes), notes, Date.now)
  try {
    await runner.view()
    for (const e of Array.isArray(events) ? events.slice(0, 20) : []) await runner.on(String((e as { event?: unknown }).event), ((e as { value?: Json }).value ?? null) as Json)
    return outline(await runner.view()).slice(0, 4_000)
  } finally {
    runner.dispose()
  }
}

/** Runs the builder until the feature passes and it says done, or gives null. */
export async function buildFeature({ request, current, provider, signal }: BuildRequest): Promise<Built | null> {
  const asked = current
    ? `Change this feature.\n\nmanifest: ${JSON.stringify(current.manifest)}\ncode:\n${current.code}\n\nWhat is asked: ${request}`
    : `Build this feature: ${request}`
  const messages: Message[] = [{ role: 'user', content: asked }]
  let good: Built | null = null
  let writes = 0
  for (let round = 0; round < ROUNDS; round++) {
    const reply = await replyOf(provider, { system: api, messages, tools: BUILD_TOOLS, maxTokens: 12_000 }, signal)
    messages.push(reply)
    const calls = reply.role === 'assistant' ? (reply.tool_calls ?? []) : []
    if (!calls.length) return good
    for (const call of calls) {
      let result: string
      let args: Record<string, unknown> = {}
      try {
        args = JSON.parse(call.function.arguments || '{}')
      } catch {
        /* the model sent bad JSON; the check says what's missing */
      }
      const name = call.function.name
      if (name === 'done' && good) return good
      if (name === 'done') result = 'Nothing has passed the checks yet. Call write_feature.'
      else if (name === 'try_feature') result = good ? await tried(good, args.events).catch((err) => `Error: ${(err as Error).message}`) : 'Nothing has passed the checks yet.'
      else if (name === 'write_feature') {
        if (++writes > TRIES) return good
        try {
          const code = String(args.code ?? '')
          const { manifest, tree } = await checkFeature(args.manifest, code, current?.state)
          good = { manifest, code }
          result = `It passed every check. It shows:\n${outline(tree).slice(0, 4_000)}\nCall done if that is what was asked for.`
        } catch (err) {
          result = `Not yet. ${(err as Error).message}`
        }
      } else result = 'There is no such tool.'
      if (signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      messages.push({ role: 'tool', tool_call_id: call.id, content: result })
    }
  }
  return good
}
