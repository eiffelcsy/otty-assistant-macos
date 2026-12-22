// Talk to Otty (D-98): hold the shortcut and speak, and the words wait in the box. The fake Mac answers for the helper
// that listens; nothing spoken is ever sent.
import { expect, test } from '../fixtures'

test('the words land in the message box after what’s typed, nothing is sent, and hearing nothing says so', { tag: ['@step-236'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  const box = panel.locator('textarea')
  await box.fill('About my essay:')
  await otty.mac({ voice: '{"text":"make the ending shorter"}' })
  await otty.press('Control+Alt+T')
  await expect(box).toHaveValue('About my essay: make the ending shorter')
  const heard = (await otty.snapshot()).calls.filter((c) => c.kind === 'voice')
  expect(heard).toHaveLength(1)
  // Only while the shortcut's own keys are down, and never a language macOS would send away for.
  expect(JSON.parse(heard[0].detail[0])).toMatchObject({ locales: expect.arrayContaining(['en-US']), keys: ['Control', 'Alt'] })

  await otty.mac({ voice: '{"why":"nothing"}' })
  await otty.press('Control+Alt+T')
  await expect(panel.getByText('I didn’t catch that')).toBeVisible()
  await expect(box).toHaveValue('About my essay: make the ending shorter')
  expect(otty.world.turnRequests()).toEqual([])
})
