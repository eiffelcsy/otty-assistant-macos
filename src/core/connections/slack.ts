// D-111: Slack, read only, with the user's own token (no bot, no writes), after a sign-in in the browser with PKCE.
// Docs checked 2026-12-23. PKCE makes `http://localhost` a desktop redirect and its refresh tokens last 30 days
// (https://docs.slack.dev/authentication/using-pkce). An app outside the Marketplace and not internal gets very low
// limits on conversations.replies (https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps).
import { json, type Auth } from './http'
import { clean } from './mail'
import { freshToken, signInWith, type Service } from './oauth'
import { ConnectionError, LIMITS, type Secret } from './types'

export const SLACK_SCOPES = 'search:read,channels:read,channels:history,groups:history,im:history,mpim:history,users:read'
/** Slack matches the redirect address whole, so the port is fixed. The owner registers it. */
export const SLACK_PORT = 47813

export function slackClient(): { id: string } | null {
  const id = import.meta.env.MAIN_VITE_SLACK_CLIENT_ID
  return id ? { id } : null
}

const service = (): Service => {
  const client = slackClient()
  if (!client) throw new ConnectionError('Slack sign-in isn’t set up in this build.', 'bad')
  return { name: 'Slack', authorize: 'https://slack.com/oauth/v2/authorize', token: 'https://slack.com/api/oauth.v2.access', client }
}

export const signInSlack = (signal: AbortSignal): Promise<Secret> => signInWith(service(), { scopes: SLACK_SCOPES, param: 'user_scope', signal, host: 'localhost', port: SLACK_PORT })

export const slackToken = (secret: Secret, save: (s: Secret) => void, fresh = false): Promise<string> =>
  // Without token rotation there is no expiry and no refresh token: the token just works until revoked.
  !secret.refresh && !fresh && secret.token ? Promise.resolve(secret.token) : freshToken(service(), secret, save, fresh)

const SIGNED_OUT = new Set(['invalid_auth', 'not_authed', 'token_expired', 'token_revoked', 'account_inactive'])

/** Slack says what went wrong in a 200, so it's read here: a dead token gets one refresh like a 401. */
async function api(auth: Auth, method: string, params: Record<string, string>): Promise<any> {
  const url = `https://slack.com/api/${method}?${new URLSearchParams(params)}`
  let data = await json('Slack', url, { auth })
  if (data?.error === 'token_expired' && typeof auth === 'function') {
    await auth(true)
    data = await json('Slack', url, { auth })
  }
  if (data?.ok) return data
  if (SIGNED_OUT.has(data?.error)) throw new ConnectionError('Slack’s sign-in ran out. Sign in again.', 'auth')
  if (data?.error === 'ratelimited') throw new ConnectionError('Slack is busy just now. Try again in a little while.', 'bad')
  throw new ConnectionError('Slack didn’t answer as expected. Try again later.', 'bad')
}

export interface SlackMessage {
  /** `<channel>:<ts>` of the thread it's in. */
  thread: string
  channel: string
  who: string
  at: number
  text: string
}

/** Names for user ids, asked once each. */
function names(auth: Auth) {
  const known = new Map<string, string>()
  return async (id: string): Promise<string> => {
    if (!known.has(id)) {
      const data = await api(auth, 'users.info', { user: id }).catch(() => null)
      known.set(id, clean(data?.user?.profile?.display_name || data?.user?.real_name || data?.user?.name, 80) || 'someone')
    }
    return known.get(id)!
  }
}

/** Mentions as names, links as their words and host. */
async function plain(text: unknown, name: (id: string) => Promise<string>): Promise<string> {
  let out = typeof text === 'string' ? text : ''
  for (const id of new Set([...out.matchAll(/<@([A-Z0-9]+)(\|[^>]*)?>/g)].map((m) => m[1]))) out = out.replace(new RegExp(`<@${id}(\\|[^>]*)?>`, 'g'), `@${await name(id)}`)
  out = out
    .replace(/<#[A-Z0-9]+\|([^>]*)>/g, '#$1')
    .replace(/<(https?:\/\/[^|>]+)(\|([^>]*))?>/g, (_all, url: string, _p, label?: string) => {
      const host = URL.canParse(url) ? new URL(url).host : 'a link'
      return label ? `${label} (${host})` : `${host} (link)`
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
  return clean(out, 1500)
}

export async function slackSearch(auth: Auth, query: string, days?: number): Promise<SlackMessage[]> {
  const after = days ? ` after:${new Date(Date.now() - (days + 1) * 86_400_000).toISOString().slice(0, 10)}` : ''
  // Words only: nothing the model writes can act as a search operator.
  const words = (query.match(/[\p{L}\p{N}@._'-]+/gu) ?? []).slice(0, 12).join(' ')
  const data = await api(auth, 'search.messages', { query: words + after, count: String(LIMITS.slackHits), sort: 'timestamp' })
  const name = names(auth)
  const out: SlackMessage[] = []
  for (const m of Array.isArray(data?.messages?.matches) ? data.messages.matches.slice(0, LIMITS.slackHits) : []) {
    const root = String(m.permalink ?? '').match(/thread_ts=([\d.]+)/)?.[1] ?? m.ts
    out.push({
      thread: `${m.channel?.id}:${root}`,
      channel: clean(m.channel?.name, 80),
      who: m.user ? await name(String(m.user)) : clean(m.username, 80),
      at: Number(m.ts) * 1000,
      text: await plain(m.text, name)
    })
  }
  return out
}

export async function slackThread(auth: Auth, thread: string): Promise<SlackMessage[]> {
  const [channel, ts] = thread.split(':')
  if (!/^[A-Z0-9]+$/.test(channel) || !/^\d+\.\d+$/.test(ts ?? '')) throw new ConnectionError('That isn’t a Slack message Otty can open.', 'bad')
  const data = await api(auth, 'conversations.replies', { channel, ts, limit: String(LIMITS.slackReplies) })
  const name = names(auth)
  const out: SlackMessage[] = []
  for (const m of Array.isArray(data?.messages) ? data.messages.slice(0, LIMITS.slackReplies) : []) {
    out.push({ thread, channel: '', who: m.user ? await name(String(m.user)) : 'someone', at: Number(m.ts) * 1000, text: await plain(m.text, name) })
  }
  return out
}

export async function revokeSlack(auth: Auth): Promise<void> {
  await api(auth, 'auth.revoke', {}).catch(() => console.warn('Could not revoke the Slack sign-in'))
}
