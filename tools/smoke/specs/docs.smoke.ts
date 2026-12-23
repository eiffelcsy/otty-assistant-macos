// Documents (D-118): Otty writes one, the user edits it, takes Otty's changes or leaves them, sends it out, goes back
// to an earlier version, and undoes its making.
import type { Page } from '@playwright/test'
import mammoth from 'mammoth'
import { join } from 'path'
import { expect, test, type Otty } from '../fixtures'
import { entry } from '../logbook'
import type { ModelBody, World } from '../world/server'

const turn = (needle: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(needle)

const BRIEF = '# Brief\n\nWe are running a long week of talks and walks in March for people who live nearby.\n\n## Plan\n\nBook the hall.'
const SHORT = BRIEF.replace('We are running a long week of talks and walks in March for people who live nearby.', 'Talks and walks in March.')

/** Asks for the brief in chat and opens it from its card. */
async function makeBrief(otty: Otty, world: World): Promise<Page> {
  world.reply(turn('Write a one-page brief'), { calls: [{ name: 'edit_document', args: { title: 'Brief', content: BRIEF } }] }, { say: 'Your brief is ready.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Write a one-page brief')
  await expect(panel.locator('.doc-ref')).toContainText('Brief')
  await panel.locator('.doc-ref').getByRole('button', { name: 'Open' }).click()
  await expect(panel.locator('.doc-page')).toContainText('Book the hall.')
  return panel
}

/** Asks, from the page, for a shorter intro. */
async function askShorter(otty: Otty, world: World, panel: Page): Promise<void> {
  const id = await panel.evaluate(async () => (await (window as unknown as { otty: { listDocs(): Promise<{ id: string }[]> } }).otty.listDocs())[0].id)
  world.reply(turn('a shorter intro'), { calls: [{ name: 'edit_document', args: { id, content: SHORT, note: 'made the intro shorter' } }] }, { say: 'I shortened it.' })
  await otty.ask(panel, 'Give it a shorter intro')
  await expect(panel.locator('.doc-bar')).toContainText('1 change · made the intro shorter')
}

test('a brief asked for in chat opens as a page, and words typed there stay', { tag: ['@step-1051'] }, async ({ otty, world }) => {
  const panel = await makeBrief(otty, world)
  await panel.locator('.doc-block', { hasText: 'Book the hall.' }).click()
  const box = panel.locator('textarea.doc-input')
  await box.press('Meta+ArrowDown')
  await box.pressSequentially(' Ask Mei about tea.')
  await panel.getByRole('button', { name: 'Back' }).click()
  await panel.locator('.doc-ref').getByRole('button', { name: 'Open' }).click()
  await expect(panel.locator('.doc-page')).toContainText('Book the hall. Ask Mei about tea.')
})

test('Otty’s shorter intro changes nothing until it is kept, and Leave all puts it back', { tag: ['@step-1052'] }, async ({ otty, world }) => {
  const panel = await makeBrief(otty, world)
  await askShorter(otty, world, panel)
  await expect(panel.locator('.doc-page del').first()).toBeVisible()
  await expect(panel.locator('.doc-page ins').first()).toBeVisible()
  await panel.getByRole('button', { name: 'Leave all' }).click()
  await expect(panel.locator('.doc-bar')).toHaveCount(0)
  await expect(panel.locator('.doc-page')).toContainText('We are running a long week of talks and walks in March for people who live nearby.')
  await expect(panel.locator('.doc-page')).not.toContainText('Talks and walks in March.')
})

test('a document saved as Word keeps its words and headings', { tag: ['@step-1053'] }, async ({ otty, world }) => {
  const panel = await makeBrief(otty, world)
  const path = join(otty.home, 'Brief.docx')
  await otty.control((c, p) => c.nextSave(p), path)
  await panel.getByRole('button', { name: 'Share out' }).click()
  await panel.getByRole('menuitem', { name: 'Save as Word' }).click()
  await expect(panel.locator('.doc-saved')).toContainText('Saved')
  const { value } = await mammoth.convertToHtml({ path })
  expect(value).toContain('<h2>Plan</h2>')
  expect(value).toContain('Book the hall.')
})

test('an earlier version is brought back', { tag: ['@step-1054'] }, async ({ otty, world }) => {
  const panel = await makeBrief(otty, world)
  await askShorter(otty, world, panel)
  await panel.getByRole('button', { name: 'Keep all' }).click()
  await expect(panel.locator('.doc-bar')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Versions' }).click()
  const rows = panel.locator('.doc-versions').getByRole('menuitem')
  await expect(rows).toHaveCount(2) // Now, and the one before
  await rows.last().click()
  await expect(panel.locator('.doc-bar')).toContainText('From ')
  await panel.getByRole('button', { name: 'Bring this back' }).click()
  await expect(panel.locator('.doc-page')).toContainText('We are running a long week of talks')
})

test('Undo in the Logbook takes away the document Otty made', { tag: ['@step-1055'] }, async ({ otty, world }) => {
  const panel = await makeBrief(otty, world)
  await panel.getByRole('button', { name: 'Back' }).click()
  await otty.settings(panel, 'Privacy')
  await panel.getByRole('button', { name: 'See what Otty changed' }).click()
  const row = entry(panel, 'Brief')
  await row.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(row).toContainText('Undone')
  await expect.poll(() => panel.evaluate(async () => (await (window as unknown as { otty: { listDocs(): Promise<unknown[]> } }).otty.listDocs()).length)).toBe(0)
})
