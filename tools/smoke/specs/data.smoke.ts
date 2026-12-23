// Your data (D-101): otty.db is locked, moves over from a plain one, and goes with you: checklist steps 1011–1015.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Page } from '@playwright/test'
import { decrypted, expect, goTo, test, type Otty } from '../fixtures'
import type { World } from '../world/server'

const PASSPHRASE = 'correct horse battery'
const WORD = 'kelpforest'

async function oneChat(otty: Otty, world: World): Promise<Page> {
  const panel = await otty.openPanel()
  world.reply((text, body) => body.stream === true && text.includes(WORD), { say: 'A forest of tall seaweed.' })
  world.backgroundReply = 'Seaweed'
  await otty.ask(panel, `What is a ${WORD}?`)
  await expect(panel.getByText('A forest of tall seaweed.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Send' })).toBeVisible()
  return panel
}

async function hasChat(panel: Page): Promise<void> {
  await goTo(panel, 'Chats')
  await panel.getByPlaceholder('Search your chats').fill(WORD)
  await expect(panel.getByRole('button', { name: /Seaweed/ })).toBeVisible()
}

/** Everything in Otty's folder that belongs to the database, as it is on disk. */
const onDisk = (home: string) => Buffer.concat(readdirSync(home).filter((f) => f.startsWith('otty.db')).map((f) => readFileSync(join(home, f))))

const temp = () => mkdtempSync(join(tmpdir(), 'otty-smoke-data-'))

test('a plain otty.db from an older Otty is locked, with every chat', { tag: ['@step-1011', '@gate'] }, async ({ otty, world }) => {
  await oneChat(otty, world)
  const key = await otty.databaseKey()
  await otty.close()
  // As an older Otty left it: not encrypted.
  const plain = decrypted(otty.home, key)
  for (const f of ['otty.db-wal', 'otty.db-shm']) rmSync(join(otty.home, f), { force: true })
  writeFileSync(join(otty.home, 'otty.db'), plain)
  expect(plain.includes(WORD)).toBe(true)

  await otty.launch()
  await hasChat(await otty.openPanel())
  expect(onDisk(otty.home).includes(WORD), 'a word of a chat is readable on disk').toBe(false)
})

test('back up, forget, and restore brings the chats back; a wrong passphrase changes nothing', { tag: ['@step-1012', '@step-1013'] }, async ({ otty, world }) => {
  const panel = await oneChat(otty, world)
  const file = join(temp(), 'mine.ottybackup')

  await otty.settings(panel, 'Privacy')
  await otty.control((c, path) => c.nextSave(path), file)
  await panel.getByRole('button', { name: 'Back up…' }).click()
  await panel.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
  await panel.getByLabel('Passphrase again').fill(PASSPHRASE)
  await panel.getByRole('button', { name: 'Back up', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Show in Finder' })).toBeVisible()
  expect(readFileSync(file).includes(WORD)).toBe(false)

  await otty.hold(panel.getByRole('button', { name: 'Hold to forget: Forget all chats' }))
  await expect(panel.getByText('Forgotten', { exact: true })).toBeVisible()

  await otty.control((c, path) => c.nextOpen([path]), file)
  await panel.getByRole('button', { name: 'Restore…' }).click()
  const box = panel.getByRole('group', { name: 'Restore a backup' })
  await box.getByLabel('Passphrase').fill('not the passphrase')
  await box.getByRole('button', { name: 'Look inside' }).click()
  await expect(box.getByText('That passphrase doesn’t open it.')).toBeVisible()

  await box.getByLabel('Passphrase').fill(PASSPHRASE)
  await box.getByRole('button', { name: 'Look inside' }).click()
  await expect(box.getByText(/1 chat · 0 notes/)).toBeVisible()
  const closed = otty.app.waitForEvent('close')
  // The app quits while the button is still held, so the hold itself may never report back.
  await otty.hold(box.getByRole('button', { name: /Replace what’s here/ })).catch(() => {})
  await closed

  await otty.launch()
  await hasChat(await otty.openPanel())
})

test('Export writes the chats as Markdown', { tag: ['@step-1014'] }, async ({ otty, world }) => {
  const panel = await oneChat(otty, world)
  const dir = temp()
  await otty.settings(panel, 'Privacy')
  await otty.control((c, path) => c.nextOpen([path]), dir)
  await panel.getByRole('button', { name: 'Export…' }).click()
  await expect(panel.getByRole('button', { name: 'Show in Finder' })).toBeVisible()
  const made = join(dir, readdirSync(dir)[0])
  const chats = readdirSync(join(made, 'chats'))
  expect(chats).toHaveLength(1)
  expect(readFileSync(join(made, 'chats', chats[0]), 'utf8')).toContain(`What is a ${WORD}?`)
  expect(existsSync(join(made, 'calendar.ics'))).toBe(true)
})

test('a Keychain that won’t open the database says so and leaves the file alone', { tag: ['@step-1015'] }, async ({ otty, world }) => {
  await oneChat(otty, world)
  await otty.close()
  const settings = join(otty.home, 'settings.json')
  writeFileSync(settings, JSON.stringify({ ...JSON.parse(readFileSync(settings, 'utf8')), dbKey: Buffer.from('not the key').toString('base64') }))
  const before = readFileSync(join(otty.home, 'otty.db'))

  await otty.launch()
  const panel = await otty.openPanel()
  await expect(panel.getByText('Your Mac’s Keychain wouldn’t open Otty’s saved chats.', { exact: false })).toBeVisible()
  await otty.close()
  expect(readFileSync(join(otty.home, 'otty.db')).equals(before)).toBe(true)
  await otty.launch()
})
