// D-108: Apple Mail, through one fixed script run by osascript with arguments only, never built from strings. It reads
// the inboxes and makes drafts. It never sends. macOS asks once whether Otty may control Mail.
import { execFile } from 'child_process'
import { body, clean, type Draft, type Mail, type MailQuery } from './mail'
import { ConnectionError, LIMITS } from './types'

/** `run([command, json, mayOpen])`. Mail is never opened unless `mayOpen`. */
const SCRIPT = `function run(argv) {
  var command = argv[0], a = JSON.parse(argv[1]), mail = Application('Mail')
  if (!mail.running()) {
    if (argv[2] !== 'open') return JSON.stringify({ error: 'closed' })
    mail.launch()
  }
  if (command === 'accounts') return JSON.stringify({ accounts: mail.accounts.name() })
  if (command === 'activate') { mail.activate(); return '{}' }
  if (command === 'draft') {
    var draft = mail.OutgoingMessage({ subject: a.subject, content: a.body, visible: true })
    mail.outgoingMessages.push(draft)
    a.to.forEach(function (address) { draft.toRecipients.push(mail.Recipient({ address: address })) })
    try { draft.save() } catch (e) {}
    return '{}'
  }
  if (command === 'sent') {
    var sent = mail.sentMailbox.messages, to = [], until = Date.now() + a.budgetMs
    for (var j = 0; j < Math.min(sent.length, a.max * 2) && Date.now() < until; j++) to = to.concat(sent[j].toRecipients.address())
    return JSON.stringify({ to: to })
  }
  var box = mail.inbox.messages, out = [], stop = Date.now() + a.budgetMs
  var since = a.days ? Date.now() - a.days * 86400000 : 0
  var words = (a.query || '').toLowerCase().split(/\\s+/).filter(String)
  var count = Math.min(box.length, a.scanned)
  for (var i = 0; i < count && out.length < a.max && Date.now() < stop; i++) {
    var m = box[i]
    if (command === 'read') {
      if (m.messageId() !== a.id) continue
      return JSON.stringify({ messages: [{ id: a.id, from: m.sender(), to: m.toRecipients.address(), date: +m.dateReceived(), subject: m.subject(), text: m.content() }] })
    }
    var date = +m.dateReceived()
    if (date < since) continue
    if (a.unread && m.readStatus()) continue
    var subject = m.subject(), sender = m.sender(), hay = (subject + ' ' + sender).toLowerCase()
    if (a.from && sender.toLowerCase().indexOf(a.from.toLowerCase()) < 0) continue
    if (!words.every(function (w) { return hay.indexOf(w) >= 0 })) continue
    out.push({ id: m.messageId(), from: sender, to: [], date: date, subject: subject, text: '' })
  }
  return JSON.stringify({ messages: out })
}`

const DENIED = 'Otty isn’t allowed to use Mail. Turn it on in System Settings › Privacy & Security › Automation.'
export const MAIL_CLOSED = 'Mail isn’t open, so I couldn’t look.'

async function run(command: string, args: object, open: boolean): Promise<any> {
  if (process.platform !== 'darwin') throw new ConnectionError('Apple Mail only works on a Mac.', 'bad')
  const stdout = await new Promise<string>((resolve, reject) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', SCRIPT, command, JSON.stringify(args), open ? 'open' : 'running'], { timeout: LIMITS.connectMs, maxBuffer: 4_000_000 }, (err, out, stderr) => {
      if (err) reject(Object.assign(err, { stderr }))
      else resolve(String(out))
    })
  }).catch((err: { stderr?: string; message?: string }) => {
    if (/-1743|not authori[sz]ed/i.test(`${err.stderr} ${err.message}`)) throw new ConnectionError(DENIED, 'denied')
    throw new ConnectionError('Otty couldn’t read Mail just now. Try again.', 'bad')
  })
  let data: any
  try {
    data = JSON.parse(stdout)
  } catch {
    throw new ConnectionError('Otty couldn’t read Mail just now. Try again.', 'bad')
  }
  if (data?.error === 'closed') throw new ConnectionError(MAIL_CLOSED, 'bad')
  return data
}

const mailOf = (m: any, text: string): Mail => ({
  id: `apple:${String(m?.id)}`,
  from: clean(m?.from, 200),
  to: (Array.isArray(m?.to) ? m.to : []).map((a: unknown) => clean(a, 200)).filter(Boolean),
  date: Number(m?.date) || 0,
  subject: clean(m?.subject, 300) || '(No subject)',
  text
})

const limits = { scanned: LIMITS.mailScanned, max: LIMITS.mailHits, budgetMs: LIMITS.connectMs - 2000 }

export const appleMailCheck = async (): Promise<void> => {
  await run('accounts', {}, true)
}
export const appleMailOpen = async (): Promise<void> => {
  await run('activate', {}, true)
}

/** Searches subjects and senders only: reading every body through scripting is far too slow. */
export async function appleMailSearch(q: MailQuery, open: boolean): Promise<Mail[]> {
  const data = await run('search', { ...limits, ...q }, open)
  return (Array.isArray(data?.messages) ? data.messages : []).map((m: any) => mailOf(m, ''))
}

/** D-105b: the addresses the user has written to lately. Never opens Mail. */
export async function appleMailSentTo(): Promise<string[]> {
  const data = await run('sent', limits, false)
  return Array.isArray(data?.to) ? data.to.map(String) : []
}

export async function appleMailRead(id: string, open: boolean): Promise<Mail> {
  const data = await run('read', { ...limits, max: 1, id }, open)
  const m = data?.messages?.[0]
  if (!m) throw new ConnectionError('That mail isn’t in the inbox any more.', 'bad')
  return mailOf(m, body(String(m.text ?? '')))
}

export const appleMailDraft = async (draft: Draft): Promise<void> => {
  await run('draft', draft, true)
}
