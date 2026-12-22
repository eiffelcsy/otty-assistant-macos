// Text size and reaching things without a mouse (LAUNCH_READINESS 15.8).
import { expect, test } from '../fixtures'

test('Largest text grows the windows people read and not the otter, ⌘0’s menu item puts it back, and every screen says its name', { tag: ['@step-237'] }, async ({ otty }) => {
  const zoom = (view: string) =>
    otty.app.evaluate(({ BrowserWindow }, v) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(`view=${v}`))?.webContents.getZoomFactor(), view)
  const panel = await otty.openPanel()
  for (const name of ['Chat', 'Logbook', 'Notebook', 'Calendar']) {
    await otty.go(panel, name)
    await expect(panel.getByRole('main', { name })).toBeVisible()
    await expect(panel.getByRole('heading', { level: 1, name })).toHaveCount(1)
  }
  await otty.settings(panel, 'You & Otty')
  await panel.getByLabel('Text size').selectOption('Largest')
  await expect.poll(() => zoom('panel')).toBeCloseTo(1.3)
  expect(await zoom('bubble')).toBeCloseTo(1)
  // Nothing runs off the side of the smallest layout.
  expect(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await otty.app.evaluate(({ Menu }) => {
    const find = (menu: Electron.Menu): Electron.MenuItem | undefined => menu.items.flatMap((i) => (i.label === 'Usual text size' ? [i] : i.submenu ? [find(i.submenu)] : [])).find(Boolean)
    find(Menu.getApplicationMenu()!)!.click()
  })
  await expect.poll(() => zoom('panel')).toBeCloseTo(1)
})
