// D-103: Otty swims out of the cove as another screen comes, and back to exactly where he was.
import { expect, test } from '../fixtures'

test('Otty swims out and back to his place, even when called back half way', { tag: ['@step-1032'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  await panel.keyboard.press('Meta+1')
  const hero = panel.locator('.cove-otty:visible')
  const cove = panel.locator('.cove')
  await expect(hero).toBeVisible()
  const place = async () => {
    // Settled: the same box twice running.
    let last = ''
    await expect.poll(async () => {
      const now = JSON.stringify(await hero.boundingBox())
      const same = now === last
      last = now
      return same
    }, { intervals: [300] }).toBe(true)
    return (await hero.boundingBox())!
  }
  const was = await place()

  await panel.keyboard.press('Meta+3')
  await expect(cove).toHaveAttribute('data-otty', 'out')
  await expect(panel.locator('.cove__facing')).toBeAttached()
  await expect(cove).toHaveAttribute('data-otty', 'gone')
  await expect(panel.locator('.cove__facing')).toHaveCount(0)

  await panel.keyboard.press('Meta+1')
  await expect(cove).toHaveAttribute('data-otty', 'in')
  await expect(cove).toHaveAttribute('data-otty', 'here')
  const back = await place()
  expect(Math.abs(back.x - was.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(back.y - was.y)).toBeLessThanOrEqual(1)

  // Back again before he's gone: the new move takes over.
  await panel.keyboard.press('Meta+3')
  await expect(cove).toHaveAttribute('data-otty', 'out')
  await panel.keyboard.press('Meta+1')
  await expect(cove).toHaveAttribute('data-otty', 'here')
  const again = await place()
  expect(Math.abs(again.x - was.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(again.y - was.y)).toBeLessThanOrEqual(1)
})
