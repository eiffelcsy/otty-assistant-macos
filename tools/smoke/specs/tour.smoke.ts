// Show me around (D-129, Spec 15): checklist steps 377 to 379.
import type { Locator, Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'

const box = (panel: Page) => panel.getByRole('dialog', { name: 'Show me around' })

/** The paw's ring is on `target`. */
async function ringed(panel: Page, target: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const ring = await panel.locator('.tour .point__ring').boundingBox()
      const at = await target.boundingBox()
      return ring && at ? Math.max(Math.abs(ring.x - at.x), Math.abs(ring.y - at.y), Math.abs(ring.width - at.width), Math.abs(ring.height - at.height)) : null
    })
    // The ring grows in from a little larger than the control.
    .toBeLessThan(2)
}

async function tourPage(otty: Otty, panel: Page): Promise<void> {
  await otty.settings(panel, 'Show me around')
}

test('Start the tour points at Ask Otty and goes to the end by its own button, leaving every part seen', { tag: ['@step-377'] }, async ({ otty }) => {
  test.setTimeout(240_000)
  const panel = await otty.openPanel()
  await tourPage(otty, panel)
  await panel.getByRole('button', { name: 'Start the tour' }).click()
  await ringed(panel, panel.locator('[data-tour="askHotkey"]'))

  const title = box(panel).locator('.tour__title')
  let was = ''
  for (let n = 0; n < 60; n++) {
    await expect(title).not.toHaveText(was)
    was = await title.innerText()
    const primary = box(panel).locator('.tour__primary')
    const done = (await primary.innerText()) === 'Done'
    await primary.click()
    if (done) break
  }
  await expect(box(panel)).toHaveCount(0)
  await expect(panel.getByRole('heading', { name: 'Show me around' })).toBeVisible()
  await expect(panel.locator('.tour-page__seen')).toHaveCount(10)
})

test('in the floating window the paw waits on the screen menu, then on Home in it, and the tour goes on when it opens', { tag: ['@step-378'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  expect(await panel.evaluate(() => window.innerWidth)).toBeLessThan(640)
  await tourPage(otty, panel)
  await panel.locator('.set-row', { hasText: 'Your day at a glance' }).click()
  const menu = panel.getByRole('button', { name: /switch screen/ })
  await ringed(panel, menu)
  await menu.click()
  const home = panel.getByRole('menuitem', { name: /^Home/ })
  await ringed(panel, home)
  await home.click()
  await expect(box(panel)).toContainText('Your day in one line')
})

test('wandering off offers the way back, Esc ends the tour without closing the window, and Settings carries on from there', { tag: ['@step-379'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  await tourPage(otty, panel)
  await panel.locator('.set-row', { hasText: 'Your day at a glance' }).click()
  await box(panel).getByRole('button', { name: 'Open it' }).click()
  await expect(box(panel)).toContainText('Your day in one line')
  await panel.keyboard.press('Meta+3')
  await expect(box(panel)).toContainText('We were looking at Home.')
  await box(panel).getByRole('button', { name: 'Take me back' }).click()
  await expect(box(panel)).toContainText('Your day in one line')

  await panel.keyboard.press('Escape')
  await expect(box(panel)).toHaveCount(0)
  expect(await otty.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().includes('view=panel') && w.isVisible()))).toBe(true)

  await panel.reload()
  await tourPage(otty, panel)
  await expect(panel.getByRole('button', { name: 'Carry on from Home' })).toBeVisible()
})
