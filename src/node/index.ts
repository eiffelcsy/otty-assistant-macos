import { randomUUID } from 'crypto'
import { resolve } from 'path'
import { format } from 'util'
import { chat, jobs, plugBrain, sandboxExit, scheduler } from '../core/brain/brain'
import { plugShell } from '../core/brain/shell'
import { restoreBackup } from '../core/backup'
import { urlsIn } from '../core/knownUrls'
import { resolveLanguage } from '../core/language'
import * as settings from '../core/settings'
import { chatStore, closeStore, database } from '../core/store'
import { setUsageSink, UsageMeter } from '../core/usage'
import { maskSecrets } from '../shared/secrets'
import type { ChatEvent } from '../shared/types'
import { readCommand, type Command } from './args'
import { nodeSettings } from './settings'
import { nodeShell } from './shell'

// D-90: the brain with no Mac, for one command at a time. Stdout carries the answer and nothing else. Nothing Otty
// does by itself is started: no morning note, nudges or saved look-ups.

let secrets: string[] = []
/** Stderr, with keys taken out: an error can quote what a service sent back. */
const note = (...args: unknown[]): void => {
  const text = secrets.reduce((line, s) => line.split(s).join('<hidden>'), format(...args))
  process.stderr.write(`${maskSecrets(text).text}\n`)
}
console.log = console.info = console.debug = console.warn = console.error = note

/** What the current question has said so far. */
const heard = { text: '', problem: '' }

function hear(e: ChatEvent): void {
  if (e.type === 'delta') heard.text += e.text
  else if (e.type === 'calc') heard.text = e.result
  else if (e.type === 'error') heard.problem = e.message
  // Nobody is there to press a card.
  else if (e.type === 'confirm') queueMicrotask(() => chat.respondConfirm(e.confirmId, false))
}

async function ask(question: string): Promise<string> {
  await chat.send(question, [], null)
  if (heard.problem || !heard.text) throw new Error(heard.problem || 'Otty didn’t answer. Try again.')
  return heard.text
}

async function lookUp(brief: string): Promise<string> {
  const id = randomUUID()
  const language = resolveLanguage({ typed: brief, home: settings.getStored().homeLanguage })
  const refused = await jobs.start({ id, title: brief.slice(0, 60), brief, seedUrls: urlsIn(brief), language })
  if (refused) throw new Error(refused)
  for (;;) {
    const job = (await jobs.all()).find((j) => j.id === id)
    if (!job) throw new Error('The look-up is gone.')
    if (job.status === 'done') {
      const thread = job.resultThread ? (jobs.report(job.resultThread) ?? (await chatStore().get(job.resultThread))) : undefined
      const answer = thread?.messages.at(-1)
      if (answer?.role !== 'assistant') throw new Error('The look-up finished with no report.')
      return answer.text
    }
    if (job.status === 'failed' || job.status === 'paused') throw new Error(job.error ?? 'The look-up stopped.')
    if (job.status === 'waiting') await jobs.answer(id, false)
    await new Promise((done) => setTimeout(done, 200))
  }
}

async function run(c: Command): Promise<string> {
  secrets = [c.apiKey, c.dbKey, c.passphrase].filter((s): s is string => Boolean(s))
  settings.setSettingsBackend(nodeSettings(c.folder, { dbKey: c.dbKey, apiKey: c.apiKey }))
  plugShell(nodeShell(resolve(c.folder), { chatEvent: hear, sandboxExit }))
  plugBrain()

  const opened = () => {
    chatStore()
    if (settings.isDatabaseFailed()) throw new Error('Couldn’t open the database in that folder. Is OTTY_DB_KEY the one it was made with?')
  }
  if (c.command === 'restore') {
    await restoreBackup(resolve(c.text), c.passphrase)
    // Opening is what swaps the restored database in.
    opened()
    return 'Restored.'
  }
  if (c.baseUrl || c.model) settings.update({ ...(c.baseUrl ? { baseUrl: c.baseUrl } : {}), ...(c.model ? { model: c.model } : {}) })
  opened()
  if (settings.getStored().workPaused) throw new Error('Otty is paused in that folder’s settings.')
  setUsageSink(new UsageMeter(database()))
  return c.command === 'ask' ? ask(c.text) : lookUp(c.text)
}

function finish(code: number): void {
  scheduler.stop()
  closeStore()
  // Stdout may still be draining into a pipe.
  process.stdout.write('', () => process.exit(code))
}

async function main(): Promise<void> {
  try {
    const command = readCommand(process.argv.slice(2), process.env)
    if (typeof command === 'string') throw new Error(command)
    process.stdout.write(`${await run(command)}\n`)
    // The chat is saved on the next tick.
    setImmediate(() => finish(0))
  } catch (err) {
    note((err as Error).message.split('\n')[0])
    finish(1)
  }
}

void main()
