// Otty's den (D-124): real help puts a snack in the basket and a keepsake on the shelf, little promises start fresh
// each morning, Our story is dates only, and switching the den off hides it all.
import type { Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

async function openDen(panel: Page): Promise<void> {
  await panel.keyboard.press('Meta+8')
  await expect(panel.getByRole('region', { name: 'Keepsakes' })).toBeVisible()
}
/** Leaves and comes back, so the den is read again. */
async function reopenDen(panel: Page): Promise<void> {
  await panel.keyboard.press('Meta+2')
  await openDen(panel)
}
const basket = (panel: Page) => panel.getByRole('list', { name: 'Snack basket' }).getByRole('listitem')
const nextDay = (otty: Otty) => otty.control((c) => c.shiftClock(24 * 60 * 60_000))

test('a question puts a snack in the basket, and Otty eats it', { tag: ['@step-1241'] }, async ({ otty, world }) => {
  world.reply('Why do otters hold hands', { say: 'So they don’t drift apart.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Why do otters hold hands')
  await expect(panel.getByText('So they don’t drift apart.')).toBeVisible()

  await openDen(panel)
  await expect(basket(panel)).toHaveCount(1)
  await panel.getByRole('button', { name: 'Give a snack' }).click()
  await expect(basket(panel)).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Give a snack' })).toBeDisabled()
})

test('a first snip is a keepsake at the next visit', { tag: ['@step-1242'] }, async ({ otty, world }) => {
  world.reply('What is this?', { say: 'A tiny picture.' })
  const panel = await otty.openPanel()
  await openDen(panel)
  await expect(panel.getByRole('button', { name: 'First snip', exact: true })).toHaveCount(0)

  await otty.mac({ snip: PNG, front: { name: 'Numbers', bundleId: 'com.apple.iWork.Numbers', title: 'Sales' } })
  // With the panel open, the snip lands in its tray.
  await otty.press('Alt+Shift+Space')
  await expect(panel.getByRole('img', { name: 'Your screen snip' })).toBeVisible()
  await otty.ask(panel, 'What is this?')
  await expect(panel.getByText('A tiny picture.')).toBeVisible()

  await reopenDen(panel)
  await expect(panel.getByRole('button', { name: 'First snip', exact: true })).toBeVisible()
})

test('a ticked promise is fresh the next day, and nothing is said about it', { tag: ['@step-1243'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  await openDen(panel)
  const field = panel.getByRole('textbox', { name: 'A little promise for today' })
  await field.fill('A walk')
  await panel.getByRole('checkbox', { name: 'Every day' }).check()
  await field.press('Enter')
  const walk = panel.getByRole('checkbox', { name: /A walk/ })
  // A click, not check(): the box follows main's answer.
  await walk.click()
  await expect(walk).toBeChecked()
  await expect(basket(panel)).toHaveCount(1)

  await nextDay(otty)
  await reopenDen(panel)
  await expect(walk).not.toBeChecked()
  await expect(panel.getByRole('region', { name: 'Little promises' })).not.toContainText(/yesterday|missed/i)
})

test('switched off, the den is nowhere', { tag: ['@step-1244'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  await openDen(panel)
  await otty.settings(panel, 'You & Otty')
  await panel.getByRole('checkbox', { name: /^Otty’s den/ }).click()
  await panel.keyboard.press('Meta+1')
  await expect(panel.getByRole('button', { name: 'Visit the den' })).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Den', exact: true })).toHaveCount(0)
  await panel.keyboard.press('Meta+8')
  await expect(panel.getByRole('region', { name: 'Keepsakes' })).toHaveCount(0)
})

test('Our story lists dates, never what was said', { tag: ['@step-1245'] }, async ({ otty, world }) => {
  world.reply('my secret recipe', { say: 'Noted.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Where is my secret recipe')
  await expect(panel.getByText('Noted.')).toBeVisible()

  await openDen(panel)
  await panel.getByRole('button', { name: 'Our story' }).click()
  const story = panel.getByRole('dialog', { name: 'Our story' })
  await expect(story.getByRole('listitem').filter({ hasText: 'First hello' })).toBeVisible()
  await expect(story).not.toContainText('recipe')
  await panel.keyboard.press('Escape')
  await expect(story).toHaveCount(0)
})
