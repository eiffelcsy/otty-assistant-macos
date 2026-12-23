// Files and folders the user picks (D-109). The folder is a temporary one of the run's own; the Trash is faked.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import type { ModelBody, World } from '../world/server'

const turn = (needle: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(needle)
const sent = (world: World) => JSON.stringify(world.modelRequests())

/** A folder of files, handed to Otty from Settings the way a user does it. */
async function pick(otty: Otty, files: Record<string, string>, change = true): Promise<{ panel: Page; dir: string }> {
  // Beside Otty's home, not in it: its own data is never handed over.
  const dir = join(realpathSync(mkdtempSync(join(tmpdir(), 'otty-smoke-folder-'))), 'Notes')
  mkdirSync(dir)
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  const panel = await otty.openPanel()
  await otty.settings(panel, 'Connections')
  await otty.control((c, p) => c.nextOpen(p), [dir])
  await panel.getByRole('button', { name: /^Choose a folder/ }).click()
  const mode = panel.getByRole('combobox', { name: 'What Otty may do in Notes' })
  await expect(mode).toHaveValue('look')
  if (change) await mode.selectOption('change')
  await otty.go(panel, 'Chat')
  return { panel, dir }
}

const card = (panel: Page) => panel.locator('.confirm-card')

async function undoInLogbook(otty: Otty, panel: Page): Promise<Page> {
  await otty.settings(panel, 'Privacy')
  await panel.getByRole('button', { name: 'See what Otty changed' }).click()
  const row = panel.locator('.log-entry', { hasText: 'Changed files in Notes' })
  await row.hover()
  await row.getByRole('button', { name: 'Undo', exact: true }).click()
  return panel
}

const change = (changes: object[]) => ({ name: 'change_files', args: { folder: 'Notes', note: 'Tidy up', changes } })

test('a picked folder can be searched by the words inside its files', { tag: '@step-1131' }, async ({ otty, world }) => {
  const { panel } = await pick(otty, { 'trip.md': 'Book the ferry to Cheung Chau.', 'other.md': 'Nothing here.' }, false)
  world.reply(turn('Where did I write about the ferry?'), { calls: [{ name: 'find_files', args: { words: 'ferry' } }] }, { say: 'It’s in trip.md.' })
  await otty.ask(panel, 'Where did I write about the ferry?')
  await expect(panel.getByText('It’s in trip.md.')).toBeVisible()
  expect(sent(world)).toContain('trip.md')
  expect(sent(world)).not.toContain('other.md')
  expect(sent(world)).not.toContain('otty-smoke-folder-')
})

test('a tidy moves files after one card, and Undo in the Logbook puts them all back', { tag: '@step-1132' }, async ({ otty, world }) => {
  const { panel, dir } = await pick(otty, { 'a.txt': 'A', 'b.txt': 'B', 'c.txt': 'C' })
  world.reply(turn('Tidy my notes'), { calls: [change([{ kind: 'move', from: 'a.txt', to: 'Old/a.txt' }, { kind: 'move', from: 'b.txt', to: 'Old/b.txt' }, { kind: 'trash', path: 'c.txt' }])] }, { say: 'All tidy.' })
  await otty.ask(panel, 'Tidy my notes')
  await expect(card(panel)).toContainText('Move 2 · New folders 1 · Trash 1')
  expect(existsSync(join(dir, 'a.txt'))).toBe(true)
  await card(panel).getByRole('button', { name: /^Change them/ }).click()
  await expect(panel.getByText('All tidy.')).toBeVisible()
  expect([existsSync(join(dir, 'Old/a.txt')), existsSync(join(dir, 'c.txt'))]).toEqual([true, false])
  await undoInLogbook(otty, panel)
  await expect.poll(() => ['a.txt', 'b.txt', 'c.txt', 'Old'].map((f) => existsSync(join(dir, f)))).toEqual([true, true, true, false])
})

test('a rewritten file shows its words on the card, and Undo leaves one the user changed since', { tag: '@step-1133' }, async ({ otty, world }) => {
  const { panel, dir } = await pick(otty, { 'plan.md': 'Read chapter two.' })
  world.reply(turn('Change my plan'), { calls: [change([{ kind: 'write', path: 'plan.md', content: 'Read chapter three.' }])] }, { say: 'Changed.' })
  await otty.ask(panel, 'Change my plan')
  await expect(card(panel).locator('del')).toHaveText('two')
  await expect(card(panel).locator('ins')).toHaveText('three')
  await card(panel).getByRole('button', { name: /^Change them/ }).click()
  await expect(panel.getByText('Changed.')).toBeVisible()
  expect(readFileSync(join(dir, 'plan.md'), 'utf8')).toBe('Read chapter three.')
  writeFileSync(join(dir, 'plan.md'), 'Mine now.')
  await panel.locator('.receipt').getByRole('button', { name: /^Put the files/ }).click()
  await expect(panel.locator('.receipt')).toContainText('because it’s changed since: plan.md')
  expect(readFileSync(join(dir, 'plan.md'), 'utf8')).toBe('Mine now.')
})

test('a link to outside the folder can’t be read', { tag: '@step-1134' }, async ({ otty, world }) => {
  const { panel, dir } = await pick(otty, {})
  writeFileSync(join(dir, '..', 'diary.txt'), 'SECRET-DIARY-WORDS')
  symlinkSync(join(dir, '..', 'diary.txt'), join(dir, 'shortcut.txt'))
  world.reply(turn('Read the shortcut'), { calls: [{ name: 'read_folder_file', args: { folder: 'Notes', path: 'shortcut.txt' } }] }, { say: 'I don’t follow links.' })
  await otty.ask(panel, 'Read the shortcut')
  await expect(panel.getByText('I don’t follow links.')).toBeVisible()
  expect(sent(world)).toContain('That is a link')
  expect(sent(world)).not.toContain('SECRET-DIARY-WORDS')
})

test('a Look only folder refuses a change, with a way to allow it', { tag: '@step-1135' }, async ({ otty, world }) => {
  const { panel, dir } = await pick(otty, { 'a.txt': 'A' }, false)
  world.reply(turn('Bin that note'), { calls: [change([{ kind: 'trash', path: 'a.txt' }])] }, { say: 'It’s Look only, so I left it.' })
  await otty.ask(panel, 'Bin that note')
  await expect(card(panel)).toContainText('Let Otty change files in Notes?')
  await expect(card(panel).getByRole('button', { name: /^Allow changes/ })).toBeVisible()
  await card(panel).getByRole('button', { name: 'Skip' }).click()
  await expect(panel.getByText('It’s Look only, so I left it.')).toBeVisible()
  expect(existsSync(join(dir, 'a.txt'))).toBe(true)
})

test('a document is saved into the folder as a Word file', { tag: '@step-1136' }, async ({ otty, world }) => {
  const { panel, dir } = await pick(otty, {})
  world.reply(
    turn('Write a brief and save it'),
    { calls: [{ name: 'edit_document', args: { kind: 'doc', title: 'Otter brief', content: '# Otter brief\n\nOtters hold hands.', note: 'made it' } }] },
    { calls: [change([{ kind: 'create', path: 'Otter brief.docx', document: 'Otter brief' }])] },
    { say: 'Saved it.' }
  )
  await otty.ask(panel, 'Write a brief and save it')
  await card(panel).getByRole('button', { name: /^Change them/ }).click()
  await expect(panel.getByText('Saved it.')).toBeVisible()
  expect(readFileSync(join(dir, 'Otter brief.docx')).subarray(0, 2).toString()).toBe('PK')
})
