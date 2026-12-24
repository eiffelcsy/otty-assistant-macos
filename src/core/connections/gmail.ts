// D-108: Gmail, read and drafted, never sent. The search is built here from the fields, so the model writes no query.
import { call, json, jsonBody, type Auth } from './http'
import { body, clean, mailText, type Draft, type Mail, type MailQuery } from './mail'
import { LIMITS } from './types'

const API = 'https://gmail.googleapis.com/gmail/v1/users/me'

/** Words only, each quoted, so none can act as an operator. */
const quoted = (text: string): string[] => (text.match(/[^\s"(){}]+/g) ?? []).slice(0, 12).map((w) => `"${w}"`)

export function gmailQuery(q: MailQuery): string {
  const from = q.from?.replace(/[\s"(){}]+/g, ' ').trim()
  return [...quoted(q.query), from ? `from:"${from}"` : '', q.days ? `newer_than:${Math.ceil(q.days)}d` : '', q.unread ? 'is:unread' : ''].filter(Boolean).join(' ')
}

const header = (m: any, name: string): string => String(m?.payload?.headers?.find((h: any) => String(h?.name).toLowerCase() === name)?.value ?? '')

const mailOf = (m: any, text: string): Mail => ({
  id: `gmail:${m.id}`,
  from: clean(header(m, 'from'), 200),
  to: header(m, 'to').split(',').map((a) => clean(a, 200)).filter(Boolean),
  date: Number(m.internalDate) || 0,
  subject: clean(header(m, 'subject'), 300) || '(No subject)',
  text
})

const decode = (data: unknown): string => Buffer.from(typeof data === 'string' ? data : '', 'base64url').toString('utf8')

/** The plain part, else the HTML part made safe; attachments by name only, never opened. */
function content(part: any, found: { plain?: string; html?: string; files: string[] }): void {
  if (part?.filename) found.files.push(clean(part.filename, 100))
  else if (part?.mimeType === 'text/plain') found.plain ??= decode(part.body?.data)
  else if (part?.mimeType === 'text/html') found.html ??= decode(part.body?.data)
  for (const p of part?.parts ?? []) content(p, found)
}

export async function gmailSearch(auth: Auth, q: MailQuery): Promise<Mail[]> {
  const list = await json('Gmail', `${API}/messages?${new URLSearchParams({ q: gmailQuery(q), maxResults: String(LIMITS.mailHits) })}`, { auth })
  const out: Mail[] = []
  for (const { id } of Array.isArray(list?.messages) ? list.messages.slice(0, LIMITS.mailHits) : []) {
    const m = await json('Gmail', `${API}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject`, { auth })
    out.push(mailOf(m, clean(m.snippet, 300)))
  }
  return out
}

/** D-105b: the addresses the user has written to lately, from Sent. A fixed request. */
export async function gmailSentTo(auth: Auth): Promise<string[]> {
  const list = await json('Gmail', `${API}/messages?${new URLSearchParams({ q: 'in:sent newer_than:180d', maxResults: String(LIMITS.mailHits) })}`, { auth })
  const out: string[] = []
  for (const { id } of Array.isArray(list?.messages) ? list.messages.slice(0, LIMITS.mailHits) : []) {
    const m = await json('Gmail', `${API}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=To`, { auth })
    out.push(...header(m, 'to').split(','))
  }
  return out
}

export async function gmailRead(auth: Auth, id: string): Promise<Mail> {
  const m = await json('Gmail', `${API}/messages/${encodeURIComponent(id)}?format=full`, { auth })
  const found: { plain?: string; html?: string; files: string[] } = { files: [] }
  content(m.payload, found)
  const text = body(found.html !== undefined ? mailText(found.html) : (found.plain ?? ''))
  return mailOf(m, found.files.length ? `${text}\n\n[Attachments, not opened: ${found.files.join(', ')}]` : text)
}

/** A header's words can't hold a line break, and anything not plain ASCII is encoded (RFC 2047). */
const headerValue = (v: string): string => {
  const line = v.replace(/[\r\n]+/g, ' ')
  return /^[\x20-\x7e]*$/.test(line) ? line : `=?UTF-8?B?${Buffer.from(line).toString('base64')}?=`
}

/** Saves a draft. A reply keeps its thread. Returns the draft and its message, which changes if the user edits it. */
export async function gmailDraft(auth: Auth, d: Draft, replyTo?: string): Promise<{ id: string; message: string }> {
  let thread: string | undefined
  const reply: string[] = []
  if (replyTo) {
    const m = await json('Gmail', `${API}/messages/${encodeURIComponent(replyTo)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`, { auth })
    thread = m.threadId
    const id = header(m, 'message-id')
    if (id) reply.push(`In-Reply-To: ${headerValue(id)}`, `References: ${headerValue(`${header(m, 'references')} ${id}`.trim())}`)
  }
  const raw = [
    `To: ${d.to.map(headerValue).join(', ')}`,
    `Subject: ${headerValue(d.subject)}`,
    ...reply,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(d.body).toString('base64')
  ].join('\r\n')
  const made = await json('Gmail', `${API}/drafts`, { auth, ...jsonBody('POST', { message: { raw: Buffer.from(raw).toString('base64url'), ...(thread ? { threadId: thread } : {}) } }) })
  return { id: String(made.id), message: String(made.message?.id) }
}

/** False when the user has edited it since, so it stays. */
export async function gmailRemoveDraft(auth: Auth, id: string, message: string): Promise<boolean> {
  const now = await call('Gmail', `${API}/drafts/${encodeURIComponent(id)}?format=minimal`, { auth, allow: [404] })
  if (now.status === 404) return true
  if (String((await now.json())?.message?.id) !== message) return false
  await call('Gmail', `${API}/drafts/${encodeURIComponent(id)}`, { auth, method: 'DELETE', allow: [404] })
  return true
}
