// One way every connection reaches its service (D-107), so they all fail the same way. A sign-in that ran out gets one
// refresh, a busy service is waited out only briefly, and no message ever holds a token or the address.
import { send } from '../net'
import { ConnectionError, LIMITS } from './types'

/** A token, or how to get one: `fresh` asks for a new one even if the old one still looks good. */
export type Auth = string | ((fresh?: boolean) => Promise<string>)

export interface Request extends RequestInit {
  auth?: Auth
  headers?: Record<string, string>
  /** Statuses that mean the sign-in ran out (a token endpoint answers 400 for that). */
  authOn?: number[]
  /** Statuses the caller reads itself. */
  allow?: number[]
  authWords?: string
}

const LONGEST_WAIT_S = 5

export async function call(service: string, url: string, { auth, authOn = [401, 403], allow = [], authWords, ...init }: Request = {}): Promise<Response> {
  let token = typeof auth === 'function' ? await auth() : auth
  let refreshed = false
  let waited = false
  for (;;) {
    let res: Response
    try {
      res = await send(url, { ...init, headers: { ...init.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(LIMITS.connectMs) })
    } catch {
      throw new ConnectionError(`Otty can’t reach ${new URL(url).hostname}. Check the address and your connection.`, 'network')
    }
    if (res.ok || allow.includes(res.status)) return res
    if (authOn.includes(res.status)) {
      if (res.status === 401 && typeof auth === 'function' && !refreshed) {
        refreshed = true
        token = await auth(true)
        continue
      }
      throw new ConnectionError(authWords ?? `${service}’s sign-in ran out. Sign in again.`, 'auth')
    }
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') ?? NaN)
      if (!waited && wait >= 0 && wait <= LONGEST_WAIT_S) {
        waited = true
        await new Promise((r) => setTimeout(r, wait * 1000))
        continue
      }
      throw new ConnectionError(`${service} is busy just now. Try again in a little while.`, 'bad')
    }
    throw new ConnectionError(`${service} didn’t answer as expected (error ${res.status}). Try again later.`, 'bad')
  }
}

export async function json(service: string, url: string, request: Request = {}): Promise<any> {
  const res = await call(service, url, request)
  return res.json().catch(() => {
    throw new ConnectionError(`${service} didn’t answer as expected (error ${res.status}). Try again later.`, 'bad')
  })
}

export const jsonBody = (method: string, body: unknown, headers: Record<string, string> = {}): Request => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body)
})
