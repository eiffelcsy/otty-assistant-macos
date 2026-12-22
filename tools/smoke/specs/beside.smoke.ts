// Work beside me (D-96): started from the menu, quiet while it runs, one question at the end, and the answer in Today.
import { expect, test } from '../fixtures'

test('25 minutes beside the user: Otty asks how it went from the pool, and the answer goes in Today; stopped, it asks nothing', { tag: ['@step-234'] }, async ({ otty }) => {
  // The pool has to be on screen to be the one that asks.
  await expect.poll(() => otty.app.evaluate(({ BrowserWindow }) => Boolean(BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=bubble'))?.isVisible()))).toBe(true)
  await otty.control((c) => c.clickTray('For 25 minutes'))
  await expect.poll(() => otty.control((c) => c.tray().filter((l: string) => /beside/.test(l)))).toEqual([expect.stringMatching(/^Working beside you until /), 'Stop working beside me'])
  await otty.control((c) => {
    c.shiftClock(25 * 60_000)
    c.power('resume')
  })
  const say = await otty.view('say')
  await expect(say.getByRole('alertdialog', { name: 'How did it go?' })).toContainText('That’s 25 minutes of work.')
  await say.getByRole('button', { name: 'So-so' }).click()
  await expect(say.getByRole('status')).toHaveText('It’s in Today')

  const panel = await otty.openPanel()
  await panel.keyboard.press('Meta+1')
  await expect(panel.getByRole('region', { name: 'Today' })).toContainText('Worked beside Otty: so-so')

  await otty.control((c) => c.clickTray('For 50 minutes'))
  await otty.control((c) => c.clickTray('Stop working beside me'))
  await otty.control((c) => {
    c.shiftClock(50 * 60_000)
    c.power('resume')
  })
  await expect.poll(() => otty.control((c) => c.tray().includes('Work beside me'))).toBe(true)
  await expect(say.getByRole('alertdialog')).toHaveCount(0)
  expect(otty.world.turnRequests()).toEqual([])
})
