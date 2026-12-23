// D-116: Why did you do that?, and Rewind. A change walks back to what was asked and the yes it got; Rewind lists what
// it can't undo first, follows a memory to what rests on it, and leaves what the user has changed since.
import type { Locator, Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import { entry, openEntry, openLogbook } from '../logbook'
import type { ModelBody, World } from '../world/server'

const turn = (needle: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(needle)
const ymd = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Presses a card's button once it has armed (D-60). */
async function press(panel: Page, name: RegExp | string, done: string): Promise<void> {
  await expect(async () => {
    const button = panel.locator('.confirm-card').getByRole('button', { name })
    if (await button.isVisible()) await button.click({ timeout: 1_000 })
    await expect(panel.locator('.msg--otty').last()).toContainText(done, { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

/** A chat that adds an event behind its card. */
async function plan(otty: Otty, world: World, panel: Page, question: string, title: string): Promise<void> {
  world.reply(turn(question), { calls: [{ name: 'plan_event', args: { title, start: `${ymd(1)}T14:00`, end: `${ymd(1)}T15:00` } }] }, { say: `Added ${title}.` })
  await otty.ask(panel, question)
  await press(panel, /^Add it/, `Added ${title}.`)
}

const sheet = (panel: Page): Locator => panel.getByRole('dialog')

async function rewind(otty: Otty, panel: Page): Promise<void> {
  await otty.hold(sheet(panel).getByRole('button', { name: 'Rewind', exact: true }))
  await expect(sheet(panel)).toContainText('Undid')
  await sheet(panel).getByRole('button', { name: 'Done' }).click()
}

/** The events Otty's calendar holds over the next week. */
const events = (panel: Page): Promise<string[]> =>
  panel.evaluate(async () => {
    const api = (window as unknown as { otty: { calendarRange(from: number, to: number): Promise<{ items: { title: string }[] }> } }).otty
    return (await api.calendarRange(Date.now(), Date.now() + 7 * 86_400_000)).items.map((e) => e.title)
  })

test('a row’s Why ends at what you asked, with the yes you gave', { tag: ['@step-1181'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await plan(otty, world, panel, 'Put the ferry in my calendar', 'Ferry')
  await openLogbook(panel, 'What Otty changed')
  const details = await openEntry(entry(panel, 'Ferry'))
  const why = details.getByRole('list', { name: 'Why' })
  await expect(why.getByRole('listitem').first()).toContainText('You asked in')
  await expect(why).toContainText('You pressed Add it')
  await why.getByRole('button', { name: /^Open: You asked/ }).click()
  await expect(panel.getByText('Added Ferry.')).toBeVisible()
})

test('a change let through by Always for this site says so', { tag: ['@step-1182'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  const open = async (n: number) => {
    world.reply(turn(`Open kelp page ${n}`), { calls: [{ name: 'open_url', args: { url: `https://kelp.example.net/page-${n}` } }] }, { say: `Opened page ${n}.` })
    await otty.ask(panel, `Open kelp page ${n}`)
  }
  await open(1)
  await press(panel, /^Open it/, 'Opened page 1.')
  await open(2)
  await press(panel, 'Always for this site', 'Opened page 2.')
  await open(3)
  await expect(panel.getByText('Opened page 3.')).toBeVisible()
  await openLogbook(panel, 'What Otty changed')
  const details = await openEntry(entry(panel, 'page-3'))
  await expect(details.getByRole('list', { name: 'Why' })).toContainText('You said always for kelp.example.net')
})

test('undoing one look-up stops it, from its own entry', { tag: ['@step-1183'] }, async ({ otty, world }) => {
  world.reply(turn('Check the ferry times later'), { calls: [{ name: 'schedule_job', args: { title: 'Ferry times', brief: 'Find the ferry times.', at: `${ymd(2)}T09:00` } }] }, { say: 'I’ll look then.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Check the ferry times later')
  await press(panel, /^(Start|Schedule)/, 'I’ll look then.')
  await openLogbook(panel, 'Everything')
  const details = await openEntry(entry(panel, 'Will look into “Ferry times”'))
  await details.getByRole('button', { name: 'Undo this and what came from it' }).click()
  await expect(sheet(panel)).toContainText('Started looking into “Ferry times”')
  await rewind(otty, panel)
  await expect(entry(panel, 'Will look into “Ferry times”')).toHaveCount(0)
})

test('Rewind this day lists what can’t be undone first, and undoes the rest', { tag: ['@step-1184'] }, async ({ otty, world }) => {
  world.reply(turn('Copy the word kelp'), { calls: [{ name: 'copy_to_clipboard', args: { text: 'kelp' } }] }, { say: 'Copied it.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Copy the word kelp')
  await expect(panel.getByText('Copied it.')).toBeVisible()
  await plan(otty, world, panel, 'Put the ferry in my calendar', 'Ferry')
  await openLogbook(panel, 'What Otty changed')
  await panel.getByRole('button', { name: /^Rewind this day/ }).click()
  const headings = sheet(panel).getByRole('heading', { level: 4 })
  await expect(headings.first()).toHaveText('Can’t be undone')
  await expect(headings.nth(1)).toHaveText('Will be undone (1)')
  await rewind(otty, panel)
  await expect.poll(() => events(panel)).toEqual([])
})

test('removing a memory removes what was built on it', { tag: ['@step-1185'] }, async ({ otty, world }) => {
  world.reply(turn('Remember that my ferry pier is Uno'), { calls: [{ name: 'remember', args: { text: 'Ferry pier is Uno' } }] }, { say: 'Noted that.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Remember that my ferry pier is Uno')
  await expect(panel.getByText('Noted that.')).toBeVisible()
  await plan(otty, world, panel, 'Plan my trip from the ferry pier', 'Ferry from Uno')
  await otty.settings(panel, 'Privacy')
  await panel.getByRole('button', { name: 'Open the Notebook' }).click()
  const row = panel.locator('li.memory').filter({ hasText: 'Ferry pier is Uno' })
  await row.getByRole('button', { name: 'Why Otty knows this' }).click()
  await expect(row.getByRole('list', { name: 'Why' })).toContainText('You asked in')
  await row.getByRole('button', { name: 'Remove it and what rests on it' }).click()
  await expect(sheet(panel)).toContainText('Ferry from Uno')
  await rewind(otty, panel)
  await expect(panel.locator('li.memory')).toHaveCount(0)
  await expect.poll(() => events(panel)).toEqual([])
})

test('an event you changed since is left', { tag: ['@step-1186'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await plan(otty, world, panel, 'Put the ferry in my calendar', 'Ferry')
  await otty.control((c) => c.shiftClock(5_000))
  await panel.evaluate(async () => {
    const api = (window as unknown as { otty: { calendarRange(from: number, to: number): Promise<{ items: { id: string; start: number; end: number }[] }>; saveEvent(e: object): Promise<unknown> } }).otty
    const [event] = (await api.calendarRange(Date.now(), Date.now() + 7 * 86_400_000)).items
    await api.saveEvent({ id: event.id, title: 'Ferry (the later one)', start: event.start, end: event.end, allDay: false })
  })
  await openLogbook(panel, 'What Otty changed')
  const details = await openEntry(entry(panel, 'Ferry'))
  await details.getByRole('button', { name: 'Undo this and what came from it' }).click()
  await expect(sheet(panel)).toContainText('Left as it is, because it’s changed since')
  await expect(sheet(panel).getByRole('button', { name: 'Rewind', exact: true })).toHaveCount(0)
  expect(await events(panel)).toContain('Ferry (the later one)')
})
