import { getApiKey, getStored, isDev } from '../settings'
import type { BestModel } from '../../shared/types'
import { anthropicProvider } from './anthropic'
import { BillingError, FriendlyError, NoModelError, NoVisionError } from './errors'
import { openAiProvider } from './openai'
import { profileFor, searchesOnServer, type Profile } from './profiles'
import { count } from '../usage'
import { hostOf, record, type SentTag } from '../sent'
import { serviceAt, serviceById } from '../../shared/services'
import type { ChatRequest, Provider, Usage } from './types'

export { FriendlyError, NoVisionError } from './errors'
export type { Profile } from './profiles'
export type { SentTag } from '../sent'
export type { ChatRequest, ContentPart, Message, Provider, ProviderEvent } from './types'

/** Where a request goes: the usual service, or the Best model's. */
type Target = BestModel

const usual = (): Target => getStored()

function configFor(target: () => Target) {
  return () => {
    const { baseUrl, apiFormat, model } = target()
    const profile = profileFor(baseUrl, apiFormat)
    const key = getApiKey(baseUrl) ?? ''
    if (profile.needsKey && !key) throw new FriendlyError(`Otty needs ${profile.keyLabel} first — open Settings (the gear button) to add one.`, 'key')
    // The saved key belongs to a service online, so it's never handed to something running on this Mac.
    return { baseUrl, model, thinking: getStored().thinking, key: profile.id === 'local' ? '' : key, profile, measure: isDev() }
  }
}

/** Every request is counted for the usage meter, whoever made it: answers, jobs, titles and explain cards. */
function tally(usage: Usage | undefined): void {
  count('requests')
  if (!usage) return
  count('input', usage.input)
  count('output', usage.output)
  if (usage.cached) count('cached', usage.cached)
}

/** Noted as it's sent, whether or not it works: it has left either way. Nothing is noted when there's no key to send. */
function noteSent(tag: SentTag, s: Target): void {
  const profile = profileFor(s.baseUrl, s.apiFormat)
  if (profile.needsKey && !getApiKey(s.baseUrl)) return
  const service = serviceById(serviceAt(s.baseUrl))
  const host = hostOf(s.baseUrl)
  const local = profile.id === 'local'
  const name = local ? 'the model on this Mac' : service.id === 'custom' ? host : service.label
  record({ kind: tag.kind, service: name, host, local, what: tag.what ?? '', ...(tag.chatId ? { chatId: tag.chatId } : {}), ...(tag.group ? { group: tag.group } : {}) })
}

/** Every request is counted for the usage meter and noted in what left the Mac, whoever made it. */
function metered(p: Provider, tag: SentTag, target: () => Target): Provider {
  return {
    async *stream(req, signal) {
      noteSent(tag, target())
      for await (const event of p.stream(req, signal)) {
        if (event.type === 'done') tally(event.usage)
        yield event
      }
    },
    async complete(req) {
      noteSent(tag, target())
      const out = await p.complete(req)
      tally(out.usage)
      return out
    }
  }
}

function providerFor(tag: SentTag, target: () => Target): Provider {
  const { baseUrl, apiFormat } = target()
  const make = profileFor(baseUrl, apiFormat).format === 'anthropic' ? anthropicProvider : openAiProvider
  return metered(make(configFor(target)), tag, target)
}

export function activeProfile(): Profile {
  const s = getStored()
  return profileFor(s.baseUrl, s.apiFormat)
}

/** The Best model, when there's one that may be used. With a model on this Mac, one online is left alone. */
function bestModel(): BestModel | null {
  const best = getStored().bestModel
  if (!best?.baseUrl || !best.model) return null
  return activeProfile().web === 'off' && profileFor(best.baseUrl).web !== 'off' ? null : best
}

/**
 * The service the user has chosen. `sent` says why, for "What left your Mac": no request goes without one.
 * `hard` asks for the Best model (D-25), if there is one.
 */
export function activeProvider(sent: SentTag, opts: { hard?: boolean } = {}): Provider {
  const best = opts.hard ? bestModel() : null
  return best ? withFallback(providerFor(sent, () => best), providerFor(sent, usual), best) : providerFor(sent, usual)
}

/** No key, no credit, not reachable, or a model that isn't there or can't see: the usual model can still answer. */
const usualCanStandIn = (err: unknown) =>
  err instanceof BillingError || err instanceof NoVisionError || err instanceof NoModelError || (err instanceof FriendlyError && (err.kind === 'key' || err.kind === 'network'))

/** The Best model, falling back to the usual one once per request. Never after words have arrived. */
function withFallback(first: Provider, second: Provider, best: BestModel): Provider {
  // A search the service runs itself goes with the usual service's tools: a model that can't run it would lose search.
  const canSearch = searchesOnServer(profileFor(best.baseUrl, best.apiFormat), best.model)
  const suits = (req: ChatRequest) => {
    const needsSearch = req.serverSearch && searchesOnServer(activeProfile(), getStored().model)
    return { use: !needsSearch || canSearch, req: req.serverSearch && !needsSearch ? { ...req, serverSearch: false } : req }
  }
  const fellBack = (err: unknown) => {
    if (!usualCanStandIn(err)) throw err
    console.warn('The Best model could not be used, so the usual one was', (err as Error).constructor.name)
  }
  return {
    async *stream(req, signal) {
      const s = suits(req)
      if (!s.use) return yield* second.stream(req, signal)
      let started = false
      try {
        for await (const event of first.stream(s.req, signal)) {
          started = true
          yield event
        }
      } catch (err) {
        if (started) throw err
        fellBack(err)
        yield* second.stream(req, signal)
      }
    },
    async complete(req) {
      const s = suits(req)
      if (!s.use) return second.complete(req)
      try {
        return await first.complete(s.req)
      } catch (err) {
        fellBack(err)
        return second.complete(req)
      }
    }
  }
}
