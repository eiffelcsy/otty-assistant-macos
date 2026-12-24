/**
 * D-90: the brain on plain Node, end to end: a question, a look-up and a restore against a fake model on 127.0.0.1.
 * Run after `npm run build:node`. No Mac and no Electron needed; CI runs it on Linux.
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createCipheriv, randomBytes, scryptSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import Database from 'libsql'
import { zip } from '../src/core/files/zipWrite.ts'

const root = new URL('..', import.meta.url).pathname
const out = join(root, 'out-node/otty.js')
const run = promisify(execFile)

assert.doesNotMatch(readFileSync(out, 'utf8'), /require\(["']electron["']\)|from ["']electron["']/, 'out-node uses electron')

const ANSWER = 'Otters hold hands while they sleep.'
const REPORT = 'The look-up found three otters.'
const seen = []
async function model(req, res) {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = JSON.parse(raw)
  seen.push({ authorization: req.headers.authorization })
  const say = JSON.stringify(body.messages).includes('look into otters') ? REPORT : ANSWER
  const usage = { prompt_tokens: 10, completion_tokens: 5 }
  if (!body.stream) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ id: 'n', model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: say }, finish_reason: 'stop' }], usage }))
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (choices, extra) => res.write(`data: ${JSON.stringify({ id: 'n', object: 'chat.completion.chunk', model: body.model, choices, ...extra })}\n\n`)
  send([{ index: 0, delta: { content: say }, finish_reason: null }])
  send([{ index: 0, delta: {}, finish_reason: 'stop' }])
  send([], { usage })
  res.end('data: [DONE]\n\n')
}
const server = createServer((req, res) => void model(req, res))
await new Promise((done) => server.listen(0, '127.0.0.1', done))

const temp = mkdtempSync(join(tmpdir(), 'otty-node-smoke-'))
const dbKey = randomBytes(32).toString('hex')
const passphrase = 'a long passphrase'
// 127.0.0.1 written the long way: by its plain name it's a model on this Mac, which has no web and so no look-ups.
const env = { PATH: process.env.PATH, HOME: temp, OTTY_DB_KEY: dbKey, OTTY_KEY: 'sk-node-smoke', OTTY_BASE_URL: `http://[::ffff:127.0.0.1]:${server.address().port}/v1`, OTTY_MODEL: 'smoke-model' }
const otty = (args, extra = {}) => run(process.execPath, [out, ...args], { env: { ...env, ...extra }, timeout: 40_000 })
const locked = { encryptionCipher: 'aes256cbc', encryptionKey: dbKey }

try {
  const first = join(temp, 'first')
  const asked = await otty(['ask', 'What do otters do?', '--folder', first])
  assert.equal(asked.stdout, `${ANSWER}\n`, asked.stderr)
  assert.equal(seen[0].authorization, 'Bearer sk-node-smoke')

  const looked = await otty(['job', 'look into otters', '--folder', first])
  assert.equal(looked.stdout.trim(), REPORT, looked.stderr)

  // Locked on disk, and no key beside it.
  const file = join(first, 'otty.db')
  assert.notEqual(readFileSync(file).subarray(0, 15).toString(), 'SQLite format 3', 'the database isn’t encrypted')
  assert.doesNotMatch(readFileSync(join(first, 'settings.json'), 'utf8'), new RegExp(`sk-node-smoke|${dbKey}`))
  await assert.rejects(otty(['ask', 'hi', '--folder', first], { OTTY_DB_KEY: '0'.repeat(64) }), (err) => err.code === 1 && err.stdout === '' && /OTTY_DB_KEY/.test(err.stderr))

  // A backup of those chats, sealed as `core/backup.ts` seals one.
  const copy = join(temp, 'copy.db')
  const source = new Database(file, locked)
  source.exec(`vacuum into '${copy}'`)
  source.close()
  const plain = new Database(copy, locked)
  plain.exec('pragma journal_mode = delete')
  plain.exec(`pragma rekey = ''`)
  const { user_version: schema } = plain.prepare('pragma user_version').get()
  plain.close()
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const magic = Buffer.from('OTTYBK1\n')
  const cipher = createCipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }), iv)
  cipher.setAAD(magic)
  const inside = zip([
    { name: 'manifest.json', data: JSON.stringify({ app: 'otty', format: 1, schema, version: '0', made: Date.now() }) },
    { name: 'otty.db', data: readFileSync(copy) },
    { name: 'settings.json', data: '{}' }
  ])
  const backup = join(temp, 'chats.ottybackup')
  writeFileSync(backup, Buffer.concat([magic, salt, iv, cipher.update(inside), cipher.final(), cipher.getAuthTag()]))

  const second = join(temp, 'second')
  const restored = await otty(['restore', backup, '--folder', second], { OTTY_PASSPHRASE: passphrase })
  assert.equal(restored.stdout, 'Restored.\n', restored.stderr)
  const after = new Database(join(second, 'otty.db'), locked)
  assert.ok(after.prepare('select count(*) as n from chats').get().n >= 1, 'no chats came back')
  after.close()
  console.log('node smoke: ask, look-up and restore passed')
} finally {
  server.close()
  rmSync(temp, { recursive: true, force: true })
}
