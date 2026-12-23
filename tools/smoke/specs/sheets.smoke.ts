// Sheets (D-118c): Otty makes one with formulas, code works them out, it goes out as Excel, an attached workbook opens
// as one, and numbers that aren't the user's are marked.
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { Page } from '@playwright/test'
import { readXlsx, writeXlsx, type XCell } from '../../../src/core/files/xlsx'
import { expect, test, type Otty } from '../fixtures'
import type { ModelBody, World } from '../world/server'

const turn = (needle: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(needle)
const BUDGET = 'Item,Cost\nHall,240\nFood,85\nTotal,=SUM(B2:B3)'

/** Asks for the budget in chat and opens it from its card. */
async function makeBudget(otty: Otty, world: World, content = BUDGET): Promise<Page> {
  world.reply(turn('Make a budget'), { calls: [{ name: 'edit_document', args: { kind: 'sheet', title: 'Budget', content, note: 'made it' } }] }, { say: 'Your budget is ready.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Make a budget: hall 240, food 85')
  await panel.locator('.doc-ref').getByRole('button', { name: 'Open' }).click()
  await expect(panel.locator('[data-ref="A4"]')).toHaveText('Total')
  return panel
}

test('a budget asked for in words has a formula for its total, which follows a changed number', { tag: ['@step-1111'] }, async ({ otty, world }) => {
  const panel = await makeBudget(otty, world)
  await expect(panel.locator('[data-ref="B4"]')).toHaveText('325')
  await panel.locator('[data-ref="B2"]').click()
  await panel.locator('textarea.sheet__input').pressSequentially('300')
  await panel.locator('textarea.sheet__input').press('Enter')
  await expect(panel.locator('[data-ref="B4"]')).toHaveText('385')
})

test('a sheet saved as Excel keeps its formula and value', { tag: ['@step-1112'] }, async ({ otty, world }) => {
  const panel = await makeBudget(otty, world)
  const path = join(otty.home, 'Budget.xlsx')
  await otty.control((c, p) => c.nextSave(p), path)
  await panel.getByRole('button', { name: 'Share out' }).click()
  await panel.getByRole('menuitem', { name: 'Save as Excel' }).click()
  await expect(panel.locator('.doc-saved')).toContainText('Saved')
  const total = readXlsx(readFileSync(path)).sheets[0].rows[3][1]
  expect(total).toMatchObject({ f: 'SUM(B2:B3)', v: 325 })
})

test('an attached workbook opens as a sheet, takes a new column and keeps it', { tag: ['@step-1113'] }, async ({ otty, world }) => {
  const path = join(otty.home, 'club.xlsx')
  const text = (v: string): XCell => ({ v, type: 'text' })
  const num = (v: number): XCell => ({ v, type: 'number' })
  writeFileSync(path, writeXlsx({ dates1904: false, sheets: [{ name: 'Costs', hidden: false, merges: [], widths: [], rows: [[text('Item'), text('Cost')], [text('Hall'), num(240)], [text('Food'), num(85)]] }] }))
  world.reply(turn('What is in this'), { say: 'Two costs.' })
  world.backgroundReply = 'Club costs'
  const panel = await otty.openPanel()
  await otty.control((c, p) => c.nextOpen(p), [path])
  await panel.getByRole('button', { name: 'Attach files' }).click()
  await expect(panel.locator('.file-chip', { hasText: 'club.xlsx' })).toContainText('1 sheet')
  await otty.ask(panel, 'What is in this?')
  await expect(panel.getByText('Two costs.')).toBeVisible()
  await panel.getByRole('button', { name: 'Open as a sheet' }).click()
  await expect(panel.locator('[data-ref="B2"]')).toHaveText('240')
  const id = await panel.evaluate(async () => (await (window as unknown as { otty: { listDocs(): Promise<{ id: string }[]> } }).otty.listDocs())[0].id)
  const content = 'Item,Cost,Twice\nHall,240,=B2*2\nFood,85,=B3*2'
  world.reply(turn('Add a column'), { calls: [{ name: 'edit_document', args: { kind: 'sheet', id, content, note: 'added a column' } }] }, { say: 'Added.' })
  await otty.ask(panel, 'Add a column with twice the cost')
  await expect(panel.locator('.doc-bar')).toContainText('1 change · added a column')
  await expect(panel.locator('[data-ref="C2"]')).toHaveClass(/sheet__cell--changed/)
  await panel.getByRole('button', { name: 'Keep all' }).click()
  await expect(panel.locator('.doc-bar')).toHaveCount(0)
  await expect(panel.locator('[data-ref="C3"]')).toHaveText('170')
})

test('a number that isn’t the user’s is marked', { tag: ['@step-1114'] }, async ({ otty, world }) => {
  const panel = await makeBudget(otty, world, 'Item,Cost\nHall,240\nFood,85\nTotal,9999')
  await expect(panel.locator('[data-ref="B4"]')).toHaveClass(/sheet__cell--flag/)
  await expect(panel.locator('[data-ref="B2"]')).not.toHaveClass(/sheet__cell--flag/)
  await expect(panel.locator('.sheet__flagged')).toContainText('1 number isn’t from your data')
})
