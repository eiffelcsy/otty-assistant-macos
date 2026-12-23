// D-54: signing in in the browser. One loopback catcher on 127.0.0.1 at a random port, with a checked state, for Google and for MCP servers. The browser is opened through what core.ts plugs in.
import { createHash, randomBytes } from 'crypto'
import { createServer, type Server } from 'http'
import { t } from '../../shared/i18n'
import { json, type Request } from './http'
import { ConnectionError, LIMITS, type Secret } from './types'

let opener: (url: string) => Promise<void> = async () => {
  throw new ConnectionError('Otty can’t open your browser here.', 'bad')
}

export function setOpener(open: (url: string) => Promise<void>): void {
  opener = open
}

export async function openInBrowser(url: string): Promise<void> {
  const protocol = new URL(url).protocol
  if (protocol !== 'http:' && protocol !== 'https:') throw new ConnectionError('That sign-in address isn’t one Otty can open.', 'bad')
  await opener(url)
}

export function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

export function newState(): string {
  return randomBytes(16).toString('base64url')
}

export interface Catcher {
  redirectUri: string
  code: Promise<string>
  close(): void
}

const PAGE = '<!doctype html><meta charset="utf-8"><title>Otty</title><body style="font:16px -apple-system,sans-serif;padding:48px;text-align:center"><p>You can close this tab and go back to Otty.</p></body>'

/** `host` and `port`: for a service that only accepts `localhost`, or one fixed port. */
export function catchRedirect(o: { state: string; signal?: AbortSignal; timeoutMs?: number; host?: 'localhost'; port?: number }): Promise<Catcher> {
  return new Promise((resolveCatcher, rejectCatcher) => {
    let settle: (ok: boolean, value: string | Error) => void = () => {}
    let server: Server | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let done = false

    const code = new Promise<string>((resolve, reject) => {
      settle = (ok, value) => {
        if (done) return
        done = true
        if (ok) resolve(value as string)
        else reject(value)
        finish()
      }
    })
    code.catch(() => {})

    const finish = () => {
      clearTimeout(timer)
      o.signal?.removeEventListener('abort', onAbort)
      server?.close()
    }
    const onAbort = () => settle(false, new ConnectionError('Sign-in was cancelled.', 'cancelled'))

    server = createServer((req, res) => {
      // Any page in the browser can reach this port, so an address that doesn't parse gets a 404, not a crash.
      const url = URL.parse(req.url ?? '/', 'http://127.0.0.1')
      if (url?.pathname !== '/callback') {
        res.writeHead(404).end()
        return
      }
      const state = url.searchParams.get('state')
      const error = url.searchParams.get('error')
      const got = url.searchParams.get('code')
      if (state !== o.state) {
        res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('This sign-in didn’t come from Otty.')
        return
      }
      if (error) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE)
        settle(false, new ConnectionError('Sign-in was cancelled in the browser.', 'cancelled'))
        return
      }
      if (got) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE)
        settle(true, got)
        return
      }
      res.writeHead(400).end()
    })

    server.on('error', (err) => {
      rejectCatcher(err)
    })
    server.listen(o.port ?? 0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === "object" && addr ? addr.port : 0
      timer = setTimeout(
        () => settle(false, new ConnectionError('Signing in took too long. Try again.', 'auth')),
        o.timeoutMs ?? LIMITS.signInMs
      )
      o.signal?.addEventListener('abort', onAbort)
      if (o.signal?.aborted) onAbort()
      resolveCatcher({
        redirectUri: `http://${o.host ?? '127.0.0.1'}:${port}/callback`,
        code,
        close: () => {
          settle(false, new ConnectionError('Sign-in was cancelled.', 'cancelled'))
          finish()
        }
      })
    })
  })
}

const form = (fields: Record<string, string>): Request => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(fields)
})

export interface Service {
  name: string
  authorize: string
  token: string
  client: { id: string; secret?: string }
}

/** Slack puts a user's token under `authed_user`. */
const tokensIn = (data: any): any => (data?.authed_user?.access_token ? data.authed_user : data)

const secretFrom = (data: any, old: Secret): Secret => ({
  ...old,
  token: data.access_token,
  refresh: data.refresh_token ?? old.refresh,
  expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  ...(typeof data.scope === 'string' ? { scope: data.scope } : {})
})

const clientFields = (s: Service): Record<string, string> => ({ client_id: s.client.id, ...(s.client.secret ? { client_secret: s.client.secret } : {}) })

/** Signs in in the browser with PKCE and returns the tokens. Rejects when the user cancels (`signal`). */
export async function signInWith(
  service: Service,
  o: { scopes: string; signal: AbortSignal; param?: 'scope' | 'user_scope'; extra?: Record<string, string>; host?: 'localhost'; port?: number }
): Promise<Secret> {
  const { verifier, challenge } = pkce()
  const state = newState()
  const catcher = await catchRedirect({ state, signal: o.signal, host: o.host, port: o.port })
  const url =
    `${service.authorize}?` +
    new URLSearchParams({
      client_id: service.client.id,
      redirect_uri: catcher.redirectUri,
      response_type: 'code',
      [o.param ?? 'scope']: o.scopes,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      ...o.extra
    })
  try {
    await openInBrowser(url)
  } catch (err) {
    catcher.close()
    throw err
  }
  const code = await catcher.code
  const data = tokensIn(
    await json(service.name, service.token, {
      ...form({ code, ...clientFields(service), redirect_uri: catcher.redirectUri, grant_type: 'authorization_code', code_verifier: verifier }),
      authOn: [400, 401, 403]
    })
  )
  if (typeof data?.access_token !== 'string') throw new ConnectionError(t('{service} didn’t finish signing you in. Try again.', { service: service.name }), 'auth')
  return secretFrom(data, {})
}

/**
 * A token good for at least a minute, refreshed when it isn't or `fresh` asks. `save` keeps the new one, and the new
 * refresh token, which some services change every time.
 */
export async function freshToken(service: Service, secret: Secret, save: (s: Secret) => void, fresh = false): Promise<string> {
  if (!fresh && secret.token && (secret.expiresAt ?? 0) > Date.now() + 60_000) return secret.token
  const out = () => new ConnectionError(`${service.name}’s sign-in ran out. Sign in again.`, 'auth')
  if (!secret.refresh) throw out()
  const data = tokensIn(
    await json(service.name, service.token, { ...form({ grant_type: 'refresh_token', refresh_token: secret.refresh, ...clientFields(service) }), authOn: [400, 401] })
  )
  if (typeof data?.access_token !== 'string') throw out()
  const next = secretFrom(data, secret)
  save(next)
  return next.token!
}
