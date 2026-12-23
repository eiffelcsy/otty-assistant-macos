// Several look-ups at once, and one that splits its work (D-100).
import type { Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import { lookEntry, openLogbook } from '../logbook'
import { textOf, type World } from '../world/server'

const LOOKS = ['Ferries to Penghu', 'Trains to Hualien', 'Buses to Kenting'].map((title) => ({
  title,
  question: `Look into ${title.toLowerCase()} for me`,
  brief: `Find the times and prices: ${title}.`,
  report: `Here is what I found on ${title.toLowerCase()}.`
}))

/** Long enough that a look-up is still under way while the test looks. */
const SLOW = 120_000

const nowCards = (panel: Page) => panel.locator('.log-now')
/** How many times a look-up asked the model. */
const asked = (world: World, brief: string) =>
  world.turnRequests().filter((b) => (b.messages ?? []).some((m) => m.role === 'user' && textOf(m.content).includes(brief))).length

/** Three look-ups asked for in one chat, each one slow to answer the first time. */
async function startThree(otty: Otty, world: World): Promise<Page> {
  const panel = await otty.openPanel()
  for (const look of LOOKS) {
    world.reply(look.brief, { say: 'Too slow to be seen.', delayMs: SLOW }, { say: look.report })
    world.reply(look.question, { calls: [{ name: 'start_job', args: { title: look.title, brief: look.brief } }] }, { say: `On to ${look.title}.` })
    await otty.ask(panel, look.question)
    await panel.getByRole('button', { name: 'Start it' }).last().click()
    await expect(panel.getByText(`On to ${look.title}.`)).toBeVisible()
  }
  await expect.poll(() => LOOKS.map((l) => asked(world, l.brief))).toEqual([1, 1, 1])
  return panel
}

async function eachReportOnce(panel: Page): Promise<void> {
  for (const look of LOOKS) await expect(panel.getByText(look.report)).toHaveCount(1, { timeout: 20_000 })
}

test('three look-ups run at once; Pause everything stops them and Carry on finishes them', { tag: ['@step-1001', '@step-1002'] }, async ({ otty, world }) => {
  const panel = await startThree(otty, world)
  await openLogbook(panel)
  // The Logbook draws two, and counts the rest.
  await expect(nowCards(panel)).toHaveCount(2)
  await expect(panel.getByText('and 1 more')).toBeVisible()

  await panel.getByRole('button', { name: 'Pause everything' }).click()
  await panel.getByRole('menuitem', { name: 'Until I say' }).click()
  for (const look of LOOKS.slice(0, 2)) await expect(nowCards(panel).filter({ hasText: look.title })).toContainText('Paused')

  await panel.getByRole('status').getByRole('button', { name: 'Carry on' }).click()
  await expect(nowCards(panel)).toHaveCount(0, { timeout: 20_000 })
  await otty.go(panel, 'Chat')
  await eachReportOnce(panel)
})

test('quit in the middle of three: all carry on, each report once', { tag: ['@step-1004'] }, async ({ otty, world }) => {
  await startThree(otty, world)
  await otty.relaunch()
  await expect.poll(() => LOOKS.map((l) => asked(world, l.brief)), { timeout: 20_000 }).toEqual([2, 2, 2])
  const panel = await otty.openPanel()
  await openLogbook(panel)
  await expect(nowCards(panel)).toHaveCount(0, { timeout: 20_000 })
  for (const look of LOOKS) await expect(panel.locator('li.log-entry').filter({ hasText: `Looked into “${look.title}”` })).toHaveCount(1)
})

test('a look-up that splits its work says so, and ends with one report', { tag: ['@step-1003'] }, async ({ otty, world }) => {
  const trip = { question: 'Plan the whole trip to Tainan for me', title: 'Tainan trip', brief: 'Plan a day in Tainan: getting there and where to eat.' }
  const parts = [
    { title: 'Getting there', brief: 'How to get from Taipei to Tainan.' },
    { title: 'Where to eat', brief: 'Good places to eat in Tainan.' }
  ]
  for (const p of parts) world.reply(p.brief, { say: `${p.title}: found.`, delayMs: 8_000 })
  world.reply(trip.brief, { calls: [{ name: 'delegate', args: { parts } }] }, { say: 'One plan for Tainan.' })
  world.reply(trip.question, { calls: [{ name: 'start_job', args: { title: trip.title, brief: trip.brief } }] }, { say: 'On it.' })

  const panel = await otty.openPanel()
  await otty.ask(panel, trip.question)
  await panel.getByRole('button', { name: 'Start it' }).click()
  await expect(panel.getByRole('group', { name: trip.title })).toContainText('Reading 2 things at once')
  await expect(panel.getByText('One plan for Tainan.')).toHaveCount(1, { timeout: 30_000 })
  // The parts have no rows of their own.
  await openLogbook(panel)
  await expect(lookEntry(panel, parts[0].title)).toHaveCount(0)
})
