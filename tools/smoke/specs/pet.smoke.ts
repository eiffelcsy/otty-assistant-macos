// Desktop-pet Otty (D-95, FR-28): mode & opt-in caret peek persist across restarts, and pool recall docks Otty cleanly.
import { expect, test } from '../fixtures'

test(
  'Desktop pet defaults to Roam screen with caret peek off, disables peek unless roaming, and persists across restarts',
  { tag: ['@step-220'] },
  async ({ otty }) => {
    let panel = await otty.openPanel()
    await otty.settings(panel, 'You & Otty')

    const mode = () => panel.getByRole('combobox', { name: 'Desktop pet' })
    const peek = () => panel.getByRole('checkbox', { name: /Peek while I type/ })

    await expect(mode()).toHaveValue('roam')
    await expect(peek()).not.toBeChecked()
    await expect(peek()).toBeEnabled()

    await mode().selectOption('pool')
    await expect(panel.getByText('Saved')).toBeVisible()
    await expect(peek()).toBeDisabled()

    await mode().selectOption('quiet')
    await expect(mode()).toHaveValue('quiet')
    await expect(peek()).toBeDisabled()

    await otty.relaunch()
    panel = await otty.openPanel()
    await otty.settings(panel, 'You & Otty')
    await expect(mode()).toHaveValue('quiet')
    await expect(peek()).toBeDisabled()
  }
)

test(
  'Recalling Otty to the pool keeps the floating bubble docked without errors',
  { tag: ['@step-221'] },
  async ({ otty }) => {
    const bubble = await otty.view('bubble')
    await expect(bubble.locator('.pool')).toBeVisible()

    await bubble.evaluate(() => window.otty.petRecall())

    await expect(bubble.locator('.pool--roaming')).toHaveCount(0)
    await expect
      .poll(() =>
        otty.app.evaluate(({ BrowserWindow }) => {
          const b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=bubble'))
          return b ? b.getContentSize() : null
        })
      )
      .toEqual([128, 96])
  }
)
