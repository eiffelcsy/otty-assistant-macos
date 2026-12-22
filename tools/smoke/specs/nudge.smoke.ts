// The deadline nudge (D-97): once a day, from Canvas, asked from the pool, and only when it was chosen.
import { expect, test, ONBOARDED } from '../fixtures'

const DAY = 24 * 60 * 60_000

test.use({ seed: { ...ONBOARDED, deadlineNudge: 3 } })

test('the next morning Otty names what’s due and a free time, saves it when asked, and says no more that day', { tag: ['@step-235'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  await otty.settings(panel, 'Connections')
  await panel.getByRole('button', { name: /^Canvas/ }).click()
  await panel.getByLabel('Your school’s Canvas address').fill('canvas.example.edu')
  await panel.getByLabel('Token', { exact: true }).fill('canvas-token')
  await panel.getByRole('button', { name: 'Check and connect' }).click()
  await expect(panel.getByText('Connected as Sam Otter')).toBeVisible()

  const morning = new Date(Date.now() + DAY)
  morning.setHours(10, 5, 0, 0)
  const skip = (ms: number) =>
    otty.control((c, by) => {
      c.shiftClock(by)
      c.power('resume')
    }, ms)
  await skip(morning.getTime() - Date.now())
  const say = await otty.view('say')
  const ask = say.getByRole('alertdialog', { name: /^Due / })
  await expect(ask).toContainText('“Essay on kelp forests”')
  await ask.getByRole('button', { name: /^Save .* for it$/ }).click()
  await expect(say.getByRole('alertdialog')).toHaveCount(0)
  await otty.go(panel, 'Calendar')
  await expect(panel.getByText('Work on “Essay on kelp forests”').first()).toBeVisible()

  // One a day at most, and nothing about it went to the model.
  await skip(2 * 60 * 60_000)
  await expect(say.getByRole('alertdialog')).toHaveCount(0)
  expect(otty.world.turnRequests()).toEqual([])
})
