// Teaching Otty a routine (D-123): the user's clicks become steps, saved only on Save, and played one press at a time.
// The fake Mac's recorder says what was clicked; nothing is really watched.
import type { Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Otty } from '../fixtures'

const click = (name: string, more: Record<string, unknown> = {}) => ({ app: 'Pages', bundle: 'com.apple.iWork.Pages', role: 'AXButton', name, ...more })
const found = (name: string) => JSON.stringify({ found: { x: 400, y: 300, width: 80, height: 24, how: 'ax', name, role: 'AXButton', pid: 77, press: true } })
const calls = async (otty: Otty) => (await otty.snapshot()).calls.filter((c) => c.kind === 'hands')

async function teach(otty: Otty, clicks: Record<string, unknown>[]): Promise<Page> {
  otty.world.backgroundReply = 'no'
  await otty.mac({ clicks })
  const panel = await otty.openPanel()
  await panel.keyboard.press('Meta+7')
  await panel.getByRole('button', { name: 'New', exact: true }).first().click()
  await panel.getByRole('menuitem', { name: 'Teach Otty a routine' }).click()
  await expect(panel.getByText('Otty will watch what you click, not what you type.')).toBeVisible()
  await panel.getByRole('button', { name: 'Start', exact: true }).click()
  const say = await otty.view('say')
  await expect(say.getByRole('alertdialog')).toContainText(`${clicks.length} steps`)
  await say.getByRole('button', { name: 'Done' }).click()
  await expect(panel.getByRole('form', { name: 'Check the steps' })).toBeVisible()
  return panel
}

const THREE = [click('Share'), click('Export a Copy'), click('Save')]

test('three clicks become a routine, saved only on Save', { tag: ['@step-1221'] }, async ({ otty }) => {
  const panel = await teach(otty, THREE)
  await expect(panel.getByRole('textbox', { name: 'Step 1', exact: true })).toHaveValue('Click “Share”')
  await expect(panel.getByRole('button', { name: /^Play/ })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Play “A routine in Pages”' })).toBeVisible()
})

test('playing it: Guide me, and one press for one control; a changed one isn’t pressed', { tag: ['@step-1222', '@step-1223'] }, async ({ otty }) => {
  const panel = await teach(otty, THREE)
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await panel.getByRole('button', { name: 'Play “A routine in Pages”' }).click()
  await expect(panel.getByText('Click “Share”')).toBeVisible()
  await panel.getByRole('checkbox', { name: 'Step 1: not done' }).click()

  // The second answer is for the numbers on the next steps.
  await otty.mac({ hands: [found('Share'), '', '{"state":"done"}', found('Export a Copy'), '', '{"state":"timeout"}'] })
  await panel.getByRole('button', { name: 'Guide me' }).click()
  await expect(panel.getByRole('checkbox', { name: 'Step 2: done' })).toBeVisible()
  await expect(panel.getByText('Otty is guiding you. You do the steps.')).toHaveCount(0)

  // Show me also waits for the user to use the control, which is the answer in between.
  const waited = '{"state":"timeout"}'
  await otty.mac({ hands: [found('Export a Copy'), waited, '{"pressed":true}', found('Save'), waited, '{"pressed":false,"why":"changed"}'] })
  const before = (await calls(otty)).filter((c) => c.detail[0] === 'press').length
  await panel.getByRole('button', { name: 'Do the next step' }).click()
  await expect(panel.getByRole('checkbox', { name: 'Step 3: done' })).toBeVisible()
  expect((await calls(otty)).filter((c) => c.detail[0] === 'press')).toHaveLength(before + 1)
  await panel.getByRole('button', { name: 'Do the next step' }).click()
  await expect(panel.getByText(/That button changed since Otty pointed at it/)).toBeVisible()
  await expect(panel.getByRole('checkbox', { name: 'Step 4: not done' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Watch me do this one again' })).toBeVisible()
})

test('typed words never reach the database or the log', { tag: ['@step-1224'] }, async ({ otty }) => {
  const typed = 'pelican-9921-secret'
  const panel = await teach(otty, [
    click('Body', { role: 'AXTextArea', field: true, value: typed, text: typed }),
    click('x', { role: 'AXTextField', field: true, secure: true, name: typed }),
    click(`Look Up “${typed}”`, { role: 'AXMenuItem' }),
    click('Send', { window: typed })
  ])
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel.getByRole('button', { name: /^Play/ })).toBeVisible()
  expect(await otty.databaseBytes()).not.toContain(typed)
  for (const file of readdirSync(otty.home, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.log'))) expect(readFileSync(join(otty.home, file), 'utf8')).not.toContain(typed)
})
