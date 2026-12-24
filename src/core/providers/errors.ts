import type { ErrorKind } from '../../shared/types'
import { t } from '../../shared/i18n'
import type { Profile } from './profiles'

/** A failure with words fit to show the user. `kind` picks the one button its card offers (D-62). */
export class FriendlyError extends Error {
  constructor(
    message: string,
    readonly kind: ErrorKind = 'other'
  ) {
    super(message)
  }
}

/** The account has no credit left. */
export class BillingError extends FriendlyError {}

/** The service has no model by that name. */
export class NoModelError extends FriendlyError {}

/** The model rejected an image, i.e. it has no vision. */
export class NoVisionError extends FriendlyError {}

/** The model can't use tools. Many local ones can't, so the request goes again without them. */
export class NoToolsError extends FriendlyError {}

/** The service couldn't be reached. Unlike other failures, it's worth trying again later. */
export class ConnectionError extends FriendlyError {
  constructor(message: string) {
    super(message, 'network')
  }
}

/** How services say a request is longer than the model's context (OpenAI-style, Anthropic, DeepSeek). */
const TOO_LONG = /maximum context length|context_length_exceeded|prompt is too long|too many tokens|reduce the length/i

/** A failed request in plain words, the same whichever API format it used. */
export function friendlyStatus(status: number, body: string, profile: Profile): FriendlyError {
  if (status === 401) return new FriendlyError(t('Otty’s key doesn’t look right. Check it in Settings.'), 'key')
  if (status === 402 || /credit balance/i.test(body)) {
    return new BillingError(profile.topUp ? t('Your {name} balance is empty. Top up at {url}, then try again.', { name: profile.label, url: profile.topUp }) : t('Your balance is empty.'))
  }
  if (status === 404 && profile.id === 'local') {
    return new NoModelError(t('Otty can’t find that model. Check its name in Settings, and that it’s downloaded in Ollama or LM Studio.'))
  }
  if (status === 404) return new NoModelError(t('Otty can’t find that model. Check its name in Settings.'))
  if (status === 429) return new FriendlyError(t('Otty is getting lots of questions right now. Give it a few seconds and try again.'))
  if (status >= 500) return new FriendlyError(t('The service is having a moment. Try again shortly.'))
  if ((status === 400 || status === 413) && TOO_LONG.test(body)) return new FriendlyError(t('This chat has grown too long. Start a new one.'), 'too-long')
  if (status === 413) return new FriendlyError(t('This chat has grown too long. Start a new one.'), 'too-long')
  if (status === 400 && /image|vision|multimodal/i.test(body)) {
    return new NoVisionError(t('This model can’t look at pictures. Try a vision-capable model in Settings.'))
  }
  // The body can quote the question, so only its size is logged (D-50).
  console.error('LLM error', status, `${body.length} chars`)
  return new FriendlyError(t('Something went wrong (error {status}). Try again.', { status }))
}

export function friendlyConnection(profile: Profile): FriendlyError {
  if (profile.id === 'local') return new ConnectionError(t('Otty can’t reach your local model. Check that Ollama or LM Studio is running.'))
  return new ConnectionError(t('Otty can’t reach the internet. Check your connection and try again.'))
}
