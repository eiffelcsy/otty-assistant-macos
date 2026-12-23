// Recipes and goals (D-110): made from a card or from Plans, run by the one scheduler, read-only, through the real app.
import type { Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import { type ModelBody, type World } from '../world/server'

const DAY = 24 * 60 * 60_000
const turn = (needle: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(needle)

/** A sleeping Mac waking `days` from now at this time. */
async function wakeAt(otty: Otty, days: number, hour: number, minute = 0): Promise<void> {
  const clock = (await otty.snapshot()).clockOffset
  const d = new Date(Date.now() + days * DAY)
  d.setHours(hour, minute, 0, 0)
  await otty.control((c, by) => {
    c.shiftClock(by)
    c.power('resume')
  }, d.getTime() - Date.now() - clock)
}

const plans = async (panel: Page) => {
  await panel.keyboard.press('Meta+7')
  await expect(panel.getByRole('heading', { name: 'Plans' }).first()).toBeVisible()
}

/** The chat asks, the model drafts, and the card is answered. */
async function agree(otty: Otty, world: World, panel: Page, question: string, name: string, args: Record<string, unknown>, yes: string): Promise<void> {
  world.reply(turn(question), { calls: [{ name, args }] }, { say: 'All set.' })
  await otty.ask(panel, question)
  await panel.getByRole('button', { name: new RegExp(`^${yes}`) }).click()
  await expect(panel.getByText('All set.').last()).toBeVisible()
}

async function newFromPlans(panel: Page, label: string): Promise<void> {
  await panel.getByRole('button', { name: 'New', exact: true }).first().click()
  await panel.getByRole('menuitem', { name: label }).click()
}

async function connectApple(otty: Otty, panel: Page): Promise<void> {
  await otty.settings(panel, 'Connections')
  await panel.getByRole('button', { name: /^Apple Calendar and Reminders/ }).click()
  await panel.getByRole('button', { name: 'Allow access' }).click()
  await expect(panel.getByText('Connected. Ask “what’s on tomorrow?” to try it.')).toBeVisible()
}

test('watch this page: a card, silence while nothing changes, told when the price does', { tag: ['@step-1141', '@step-1144'] }, async ({ otty, world }) => {
  const PAGE = 'https://shop.example.com/tent'
  const price = (n: number) => `<html><title>Tent</title><body><p>Two-person tent</p><p>Price: USD ${n}</p></body></html>`
  world.page(PAGE, price(100))
  world.backgroundReply = '{"matters":true,"line":"The tent is now cheaper.","detail":""}'
  const panel = await otty.openPanel()
  await agree(otty, world, panel, `Watch ${PAGE} for the price`, 'make_recipe', { title: 'Tent price', brief: 'The price of the tent', repeat: 'daily', time: '09:00', watch_url: PAGE, needs: ['web'] }, 'Start it')
  await plans(panel)
  const row = panel.getByRole('button', { name: /^Tent price/ })
  await expect(row).toContainText('last looked today')

  // Unchanged the next day: looked, nothing said.
  await wakeAt(otty, 1, 9, 5)
  await row.click()
  const runs = panel.getByRole('list', { name: 'Last few times' })
  await expect(runs.getByRole('listitem')).toHaveCount(2)
  await expect(runs).not.toContainText('Told you')

  // Restarted, days late, and the price has changed: one look, and it says so.
  world.page(PAGE, price(80))
  await otty.relaunch()
  await wakeAt(otty, 4, 11)
  const again = await otty.openPanel()
  await plans(again)
  await again.getByRole('button', { name: /^Tent price/ }).click()
  await expect(again.getByRole('list', { name: 'Last few times' })).toContainText('Told you')
  await again.getByRole('button', { name: 'Open its chat' }).click()
  await expect(again.getByText('The tent is now cheaper.')).toBeVisible()
})

test('Monday prep reads the calendar and reminders, and is offered nothing else', { tag: ['@step-1142'] }, async ({ otty, world }) => {
  world.reply(turn('ready for the week'), { say: 'Swim practice, and return the library books.' })
  const panel = await otty.openPanel()
  await connectApple(otty, panel)
  await plans(panel)
  await newFromPlans(panel, 'Prepare for my week')
  await panel.getByRole('button', { name: 'Start it' }).click()
  await panel.getByRole('button', { name: /^Monday prep/ }).click()
  await expect(panel.getByText('Your calendar, reminders')).toBeVisible()

  await panel.getByRole('button', { name: 'Run now' }).click()
  await expect(panel.getByRole('list', { name: 'Last few times' })).toContainText('Told you')
  const offered = JSON.stringify(world.turnRequests()[0].tools)
  expect(offered).toContain('reminders_due')
  expect(offered).not.toContain('search_web')
  expect(offered).not.toContain('read_page')
  expect(offered).not.toContain('open_url')
})

test('three failures stop it, and Needs you says so', { tag: ['@step-1143'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await agree(otty, world, panel, 'Check the news every day', 'make_recipe', { title: 'News', brief: 'Today’s otter news', repeat: 'daily', time: '09:00', needs: ['web'] }, 'Start it')
  world.reply(turn('Today’s otter news'), { say: '' }, { say: '' }, { say: '' })
  await plans(panel)
  await panel.getByRole('button', { name: /^News/ }).click()
  const runs = panel.getByRole('list', { name: 'Last few times' })
  for (let n = 1; n <= 3; n++) {
    await panel.getByRole('button', { name: 'Run now' }).click()
    await expect(runs.getByRole('listitem')).toHaveCount(n)
  }
  await expect(panel.getByRole('switch', { name: 'Keep doing “News”' })).not.toBeChecked()
  await panel.keyboard.press('Meta+1')
  await expect(panel.getByText('“News” didn’t work three times, so Otty stopped it.')).toBeVisible()
})

test('a goal: agreed on a card, shown in Plans, ticked, brought up once when it slips, then dropped', { tag: ['@step-1145', '@step-1146', '@step-1147'] }, async ({ otty, world }) => {
  const day = (n: number) => {
    const d = new Date(Date.now() + n * DAY)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const panel = await otty.openPanel()
  await agree(otty, world, panel, 'Help me get my visa sorted', 'plan_goal', { title: 'Visa', steps: [{ title: 'Fill in the form', who: 'user', due: day(1) }, { title: 'Take the photo', who: 'user', due: day(2) }] }, 'Start')
  await plans(panel)
  await panel.getByRole('button', { name: /^Visa/ }).click()
  await panel.getByRole('checkbox', { name: 'Fill in the form' }).click()
  await expect(panel.getByRole('progressbar', { name: '1 of 2' })).toBeVisible()

  await wakeAt(otty, 4, 10, 5)
  const say = await otty.view('say')
  await expect(say.getByRole('alertdialog')).toContainText('Take the photo')
  await say.getByRole('button', { name: 'Move it a week' }).click()
  await expect(panel.getByText('Behind')).toHaveCount(0)

  await panel.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  await otty.hold(panel.getByRole('button', { name: 'Drop' }))
  await expect(panel.getByRole('button', { name: /^Visa/ })).toHaveCount(0)
})

test('Pause everything holds a recipe until it’s undone', { tag: ['@step-1148'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await agree(otty, world, panel, 'Check the news every day', 'make_recipe', { title: 'News', brief: 'Today’s otter news', repeat: 'daily', time: '09:00', needs: ['web'] }, 'Start it')
  world.reply(turn('Today’s otter news'), { say: 'Otters are well.' })
  const before = world.turnRequests().length
  await plans(panel)
  await panel.getByRole('button', { name: 'Pause everything' }).first().click()
  await panel.getByRole('menuitem').last().click()
  await wakeAt(otty, 1, 9, 5)
  await panel.getByRole('button', { name: /^News/ }).click()
  await expect(panel.getByRole('list', { name: 'Last few times' }).getByRole('listitem')).toHaveCount(0)
  expect(world.turnRequests()).toHaveLength(before)
})

test('brief me before meetings: the card is on Home fifteen minutes before', { tag: ['@step-1149'] }, async ({ otty, world }) => {
  world.reply(turn('next meeting'), { say: 'Stand-up.\nRoom 2.\nBring the notes.' })
  const panel = await otty.openPanel()
  await connectApple(otty, panel)
  const at = new Date(Date.now() + DAY)
  at.setHours(10, 30, 0, 0)
  await otty.mac({ calendar: { allowed: true, events: [{ title: 'Stand-up', start: at.toISOString(), end: new Date(at.getTime() + 30 * 60_000).toISOString(), allDay: false, others: 2, calendar: 'Work' }], reminders: [] } })
  await plans(panel)
  await newFromPlans(panel, 'Brief me before meetings')
  await panel.getByRole('button', { name: 'Start it' }).click()
  await wakeAt(otty, 1, 10, 16)
  await panel.keyboard.press('Meta+1')
  const ready = panel.getByRole('region', { name: 'Ready for you' })
  await expect(ready).toContainText('Brief for 10:30')
  await ready.getByRole('button', { name: 'Open' }).click()
  await expect(ready).toContainText('Bring the notes.')
})
