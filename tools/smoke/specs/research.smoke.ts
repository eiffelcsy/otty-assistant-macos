// Long work that doesn't run out of room, a second look before "done", and deep looks (ROADMAP 1.7, 1.8, 4.6).
import type { Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import { textOf, type World } from '../world/server'

const TITLE = 'Ferry fares'
const BRIEF = 'Find what the ferries to Penghu cost.'
const QUESTION = 'Look into ferry fares for me'

const site = (n: number) => `https://ferry.example/page${n}`
const addPage = (world: World, n: number, body: string) => world.read(site(n), { title: `Fares ${n}`, content: body })
const read = (n: number) => ({ calls: [{ name: 'read_page', args: { url: site(n) } }] })
const report = (body: string) => `Here is the short answer.\n\n\`\`\`doc\n# ${TITLE}\n\n${body}\n\`\`\``
const linked = (n: number) => `(from [the fare page](${site(n)}))`

/** Asks for the look-up, with the pages it may read named by the user, and starts it. */
async function start(otty: Otty, world: World, pages: number, args: object = {}): Promise<Page> {
  const panel = await otty.openPanel()
  const named = Array.from({ length: pages }, (_, n) => site(n)).join(' ')
  world.reply(QUESTION, { calls: [{ name: 'start_job', args: { title: TITLE, brief: `${BRIEF} ${named}`, ...args } }] }, { say: 'On it.' })
  await otty.ask(panel, `${QUESTION} ${named}`)
  await panel.getByRole('button', { name: 'Start it' }).click()
  return panel
}

const reportCard = (panel: Page) => panel.locator('.doc-card')

test('a look-up that reads 30 long pages finishes', { tag: ['@step-1201'] }, async ({ otty, world }) => {
  const turns = []
  for (let n = 0; n < 30; n++) {
    addPage(world, n, `Sailing ${n}. ${'The ferry sails when the weather allows. '.repeat(500)}`)
    // The model stops at its round limit, so the pages come five at a time.
    if (n % 5 === 0) turns.push({ calls: [0, 1, 2, 3, 4].map((i) => ({ name: 'read_page', args: { url: site(n + i) } })) })
  }
  world.reply(BRIEF, ...turns)
  // Thirty pages is the limit, so it's told to write up what it has.
  world.reply('all the looking up there’s room for', { say: report('The ferries sail when the weather allows.') })
  const panel = await start(otty, world, 30)
  await expect(reportCard(panel)).toBeVisible({ timeout: 60_000 })
  const sent = world.turnRequests().filter((b) => (b.messages ?? []).some((m) => textOf(m.content).includes('[Read earlier: "Fares 0"')))
  expect(sent.length).toBeGreaterThan(0)
})

test('a wrong total is put right or listed', { tag: ['@step-1202'] }, async ({ otty, world }) => {
  addPage(world, 0, 'A ticket is 900 dollars and the port fee is 100 dollars.')
  const wrong = report(`Together 900 + 100 = 1,100 dollars ${linked(0)}.`)
  world.reply(BRIEF, read(0), { say: wrong })
  // The one revision keeps the mistake, so it's listed.
  world.reply('A check found problems', { say: wrong })
  const panel = await start(otty, world, 1)
  await expect(reportCard(panel)).toContainText('Couldn’t confirm', { timeout: 30_000 })
  await expect(panel.getByText('Checked')).toBeVisible()
})

test('a citation the page does not support is listed', { tag: ['@step-1203'] }, async ({ otty, world }) => {
  addPage(world, 0, 'A ticket is 900 dollars.')
  const wrong = report(`A ticket is 450 dollars ${linked(0)}.`)
  world.reply(BRIEF, read(0), { say: wrong })
  world.reply('Does the passage', { say: '{"holds": false}' })
  world.reply('A check found problems', { say: wrong })
  const panel = await start(otty, world, 1)
  await expect(reportCard(panel)).toContainText('Couldn’t confirm', { timeout: 30_000 })
  await expect(reportCard(panel)).toContainText('A ticket is 450 dollars')
})

test('a deep look splits into parts and ends with one report with its sources', { tag: ['@step-1204'] }, async ({ otty, world }) => {
  const parts = [
    { title: 'Times', brief: `When the ferries sail, from ${site(0)}.` },
    { title: 'Prices', brief: `What the ferries cost, from ${site(1)}.` }
  ]
  addPage(world, 0, 'The ferry sails at 9:00.')
  addPage(world, 1, 'A ticket is 900 dollars.')
  world.reply(parts[0].brief, { ...read(0), delayMs: 4_000 }, { say: `Sails at 9:00 ${linked(0)}.` })
  world.reply(parts[1].brief, { ...read(1), delayMs: 4_000 }, { say: `Costs 900 dollars ${linked(1)}.` })
  const body = `The ferry sails at 9:00 ${linked(0)}. A ticket is 900 dollars ${linked(1)}.\n\n## What I couldn’t find\n\nWinter times.`
  world.reply(BRIEF, { calls: [{ name: 'delegate', args: { parts } }] }, { say: report(body) })
  const panel = await start(otty, world, 2, { depth: 'deep' })
  await expect(panel.getByRole('group', { name: TITLE })).toContainText('Reading 2 things at once')
  await expect(reportCard(panel)).toContainText('What I couldn’t find', { timeout: 60_000 })
  await expect(reportCard(panel)).toContainText('Sources')
  await expect(reportCard(panel)).toContainText('ferry.example')
})

test('the same page is not fetched twice', { tag: ['@step-1205'] }, async ({ otty, world }) => {
  addPage(world, 0, 'A ticket is 900 dollars.')
  world.reply(BRIEF, read(0), read(0), { say: report('A ticket is 900 dollars.') })
  const panel = await start(otty, world, 1)
  await expect(reportCard(panel)).toBeVisible({ timeout: 30_000 })
  expect(world.requests.filter((r) => r.url.endsWith('/tools/fetch'))).toHaveLength(1)
})
