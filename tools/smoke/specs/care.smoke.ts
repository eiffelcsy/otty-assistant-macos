// Look after me, and prepared, not done (D-105b): silent when off, one suggestion with its reasons, an honest nudge,
// and things on Home that read their facts again before anything happens.
import type { Locator, Page } from '@playwright/test'
import { expect, test, ONBOARDED, type Otty } from '../fixtures'
import { type ModelBody } from '../world/server'

const DAY = 24 * 60 * 60_000
const OFF = { wellbeing: false, day: false, pushback: false, often: 'day' }

/** Local time, this many days from the real today. */
function at(days: number, hour: number, minute = 0): Date {
  const d = new Date(Date.now() + days * DAY)
  d.setHours(hour, minute, 0, 0)
  return d
}

/** A sleeping Mac waking then. */
async function wake(otty: Otty, when: Date): Promise<void> {
  const clock = (await otty.snapshot()).clockOffset
  await otty.control((c, by) => {
    c.shiftClock(by)
    c.power('resume')
  }, when.getTime() - Date.now() - clock)
}

const meeting = (title: string, start: Date, others = 0) => ({ title, start: start.toISOString(), end: new Date(start.getTime() + 60 * 60_000).toISOString(), allDay: false, others, calendar: 'Work' })
const calendar = (otty: Otty, ...events: ReturnType<typeof meeting>[]) => otty.mac({ calendar: { allowed: true, events, reminders: [] } })

async function connectApple(otty: Otty, panel: Page): Promise<void> {
  await otty.settings(panel, 'Connections')
  await panel.getByRole('button', { name: /^Apple Calendar and Reminders/ }).click()
  await panel.getByRole('button', { name: 'Allow access' }).click()
  await expect(panel.getByText('Connected. Ask “what’s on tomorrow?” to try it.')).toBeVisible()
}

async function signIn(otty: Otty, button: Locator, host: string): Promise<void> {
  await button.click()
  let url = ''
  await expect
    .poll(async () => (url = (await otty.snapshot()).calls.map((c) => c.detail[0]).filter((u) => u?.startsWith(`https://${host}/`)).at(-1) ?? ''))
    .not.toBe('')
  const asked = new URL(url)
  expect((await fetch(`${asked.searchParams.get('redirect_uri')}?code=smoke-code&state=${asked.searchParams.get('state')}`)).status).toBe(200)
}

const saying = async (otty: Otty): Promise<number> => {
  const open = otty.app.windows().find((w) => w.url().includes('view=say'))
  return open ? open.getByRole('alertdialog').count() : 0
}

test.describe('switched off', () => {
  test.use({ seed: { ...ONBOARDED, lookAfterMe: OFF } })

  test('nothing is said for a week, and no model is asked', { tag: ['@step-343'] }, async ({ otty, world }) => {
    const panel = await otty.openPanel()
    await connectApple(otty, panel)
    await calendar(otty, meeting('Dentist', at(1, 13)), meeting('Lunch', at(1, 13)))
    for (let day = 0; day < 8; day++) {
      await wake(otty, at(day, 16))
      await panel.waitForTimeout(300)
      expect(await saying(otty)).toBe(0)
    }
    expect(world.modelRequests()).toEqual([])
  })
})

test.describe('my day', () => {
  test.use({ seed: { ...ONBOARDED, lookAfterMe: { ...OFF, day: true } } })

  test('a clash tomorrow is brought up once, and says why', { tag: ['@step-344'] }, async ({ otty, world }) => {
    world.backgroundReply = '{"say":true,"line":"Two things collide tomorrow.","because":[0]}'
    const panel = await otty.openPanel()
    await connectApple(otty, panel)
    await calendar(otty, meeting('Dentist', at(2, 13)), meeting('Lunch', at(2, 13)))
    await wake(otty, at(1, 10, 5))
    const say = await otty.view('say')
    await expect(say.getByRole('alertdialog')).toContainText('Two things collide tomorrow.')
    await say.getByRole('button', { name: 'More' }).click()
    await expect.poll(() => otty.control((c, l) => c.clickMenu(l), 'Why this?')).toBe(true)
    await expect(say.getByRole('list', { name: 'Why this?' })).toContainText('overlap tomorrow')
    await say.getByRole('button', { name: 'Show me' }).click()
    await wake(otty, at(1, 12, 5))
    await panel.waitForTimeout(1_000)
    // Once: Settings lists the one thing it said.
    await otty.settings(panel, 'Look after me')
    await expect(panel.getByRole('button', { name: 'Why this?' })).toHaveCount(1)
  })
})

test.describe('honest nudges', () => {
  test.use({ seed: { ...ONBOARDED, lookAfterMe: { ...OFF, pushback: true } } })

  test('three postponements bring one honest question, and Let it go drops the goal', { tag: ['@step-345'] }, async ({ otty }) => {
    const day = (n: number) => {
      const d = at(n, 12)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    const panel = await otty.openPanel()
    await panel.keyboard.press('Meta+7')
    await panel.getByRole('button', { name: /^A goal/ }).click()
    await panel.getByLabel('What do you want to get done?').fill('Visa')
    await panel.getByLabel('What do you want to get done?').press('Enter')
    await panel.getByLabel('Add a step').fill('Book it')
    await panel.getByLabel('Add a step').press('Enter')
    for (const n of [10, 17, 24, 31]) {
      await panel.getByRole('button', { name: 'Change the date' }).click()
      await panel.getByLabel('Date', { exact: true }).fill(day(n))
      await panel.getByLabel('Date', { exact: true }).blur()
    }
    await wake(otty, at(1, 10, 5))
    const say = await otty.view('say')
    await expect(say.getByRole('alertdialog')).toContainText('moved three times')
    await say.getByRole('button', { name: 'Let it go' }).click()
    await expect(panel.getByRole('button', { name: /^Visa/ })).toHaveCount(0)
  })
})

test('a morning: the brief, a drafted reply and a clash are ready, and nothing has been done', { tag: ['@step-346', '@step-347'] }, async ({ otty, world }) => {
  world.connections.mailAsks = true
  world.reply((text: string) => text.includes('Draft a short, warm reply'), { say: 'Yes, confirmed.' })
  world.reply((text: string, body: ModelBody) => body.stream === true && text.includes('next meeting'), { say: 'Bring the notes.' }, { say: 'Bring the notes.' })
  const panel = await otty.openPanel()
  // Tomorrow morning already: a fake sign-in lasts an hour and can't be renewed.
  await wake(otty, at(1, 9, 30))
  await connectApple(otty, panel)
  await otty.settings(panel, 'Connections')
  await panel.getByRole('button', { name: /^Gmail/ }).click()
  await signIn(otty, panel.getByRole('button', { name: 'Sign in with Google', exact: true }), 'accounts.google.com')
  await expect(panel.locator('.ok-card')).toContainText('Connected')
  const events = [meeting('Stand-up', at(1, 10, 30), 2), meeting('Dentist', at(2, 15)), meeting('Lunch', at(2, 15))]
  await calendar(otty, ...events)

  await panel.keyboard.press('Meta+7')
  for (const [item, label, time] of [['Draft replies for me', 'Every day at', '10:00'], ['Brief me before meetings', '', '']]) {
    // The first is picked from the empty screen's choices, the next from the New menu.
    const choice = panel.getByRole('button', { name: new RegExp(`^${item}`) })
    const more = panel.getByRole('button', { name: 'New', exact: true })
    await expect(choice.or(more).first()).toBeVisible()
    if (await more.isVisible()) {
      await more.click()
      await panel.getByRole('menuitem', { name: item }).click()
    } else await choice.click()
    if (label) await panel.getByLabel(label).fill(time)
    await panel.getByRole('button', { name: 'Start it' }).click()
  }
  await wake(otty, at(1, 10, 16))
  await panel.keyboard.press('Meta+1')
  const ready = panel.getByRole('region', { name: 'Ready for you' })
  await expect(ready).toContainText('Brief for 10:30')
  await panel.waitForTimeout(3_000)
  await expect(ready).toContainText('Reply to Mei Wong, drafted')
  await expect(ready).toContainText('Two things at')
  await ready.getByRole('button', { name: 'See it' }).click()
  await expect(ready).toContainText('mei@studio.example')
  await expect(ready).toContainText('Yes, confirmed.')
  expect(world.connections.writes).toEqual([])

  // The meeting moves; the brief says so rather than showing what it was.
  await calendar(otty, meeting('Stand-up', at(1, 11, 30), 2), ...events.slice(1))
  await ready.getByRole('button', { name: 'Open' }).click()
  await expect(ready).toContainText('The meeting moved to 11:30')
  await expect(ready).not.toContainText('Bring the notes.')
})

test('the settings page says what Otty looks at, and where it stays', { tag: ['@step-348'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  await otty.settings(panel, 'Look after me')
  await expect(panel.getByRole('checkbox', { name: 'My day' })).not.toBeChecked()
  await expect(panel.getByText('What Otty looks at')).toBeVisible()
  await expect(panel.getByText('Stays on your Mac').first()).toBeVisible()
  await expect(panel.getByText('The titles go to DeepSeek to choose the words')).toBeVisible()
})
