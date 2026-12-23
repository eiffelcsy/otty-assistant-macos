// Long work stays in its chat (D-87, Spec 14): the look-up's card under the answer that started it, its question asked
// there (or in the pool's speech box when no window shows the chat), and the report as a doc at the end of the same chat.
import type { Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import { openLogbook } from '../logbook'
import { textOf, type World } from '../world/server'

const LOOK = {
  question: 'Look into the Saturday trains from Tokyo to Sendai for me',
  title: 'Trains to Sendai',
  brief: 'Find the Saturday morning trains from Tokyo to Sendai, the fastest and the cheapest.',
  after: 'I’ll look into the trains in the background.'
}
const TIMES = 'https://jreast.example/timetable'
const BLOG = 'https://train-blog.example/sendai-tips'
const REPORT = 'The fastest is the 8:36 Hayabusa.\n\n```doc\n# Trains to Sendai on Saturday\n\nTake the **8:36 Hayabusa**: it reaches Sendai at 10:07.\n\nSources: [JR East](https://jreast.example/timetable)\n```'

/** The look-up's card, by its title. */
const card = (panel: Page) => panel.getByRole('group', { name: LOOK.title })

/** The chat asks for a look-up and the user starts it; `rounds` script the look-up's own model turns. */
async function start(otty: Otty, world: World, panel: Page, ...rounds: Parameters<World['reply']>[1][]): Promise<void> {
  world.search('Sendai', [{ title: 'JR East timetable', url: TIMES, summary: '8:36 Hayabusa, 10:07 in Sendai' }])
  world.read(BLOG, { title: 'Sendai tips', content: 'Saturday reserved seats sell out by Thursday.' })
  world.reply(LOOK.brief, ...rounds)
  world.reply(LOOK.question, { calls: [{ name: 'start_job', args: { title: LOOK.title, brief: LOOK.brief } }] }, { say: LOOK.after })
  await otty.ask(panel, LOOK.question)
  await panel.getByRole('button', { name: 'Start it' }).click()
  await expect(panel.getByText(LOOK.after)).toBeVisible()
}

const search = { calls: [{ name: 'search_web', args: { query: 'Tokyo Sendai Saturday trains' } }] }
const readBlog = { say: 'Notes so far.', calls: [{ name: 'search_web', args: { query: 'Tokyo Sendai Saturday trains' } }, { name: 'read_page', args: { url: BLOG } }] }

test('the card stays under its answer and the report arrives as a doc at the end of the same chat', { tag: ['@step-216'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await start(otty, world, panel, search, { say: REPORT })

  await expect(card(panel)).toContainText('Looked into it', { timeout: 20_000 })
  await expect(card(panel)).toContainText('the report is below')
  const doc = panel.locator('.doc-card')
  await expect(doc).toContainText('Trains to Sendai on Saturday')
  await expect(doc).toContainText('1 source')
  // The report is in this chat: there's no second one.
  await otty.go(panel, 'Chats')
  await expect(panel.getByText(LOOK.title, { exact: true })).toHaveCount(0)
  await otty.go(panel, 'Chat')

  await doc.getByRole('button', { name: 'Read it all' }).first().click()
  const viewer = await otty.view('viewer')
  await expect(viewer.getByText('it reaches Sendai at 10:07')).toBeVisible()
  await viewer.close()

  // A follow-up carries the report in its history, after everything that was sent before.
  world.reply('Is there a later one?', { say: 'The 9:36 is the next fast one.' })
  await otty.ask(panel, 'Is there a later one?')
  await expect(panel.getByText('The 9:36 is the next fast one.')).toBeVisible()
  const sent = (world.turnRequests().at(-1)?.messages ?? []).map((m) => textOf(m.content)).join('\n')
  expect(sent).toContain('Its report follows.')
  expect(sent).toContain('8:36 Hayabusa')
})

test('a page it hasn’t seen is asked inside its card; the Logbook sends you to the card', { tag: ['@step-217'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await start(otty, world, panel, readBlog, { say: REPORT })
  await expect(card(panel)).toContainText('Read this page?', { timeout: 20_000 })
  await expect(card(panel)).toContainText('train-blog.example')

  // The Logbook doesn't ask a second time: it opens the chat at the card.
  await openLogbook(panel, 'Needs you')
  await panel.locator('li.log-entry').filter({ hasText: 'train-blog.example' }).getByRole('button', { name: 'Open chat' }).click()
  await expect(card(panel)).toBeVisible()

  await card(panel).getByRole('button', { name: 'Read it' }).click()
  await expect(card(panel)).toContainText('Looked into it', { timeout: 20_000 })
  await expect(panel.locator('.doc-card')).toBeVisible()
})

test('with no window on the chat, the pool asks in its speech box, Read it carries the look-up on, and Otty says when it’s done', { tag: ['@step-218', '@step-225'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  // D-105: at night the pool’s line about the report waits, so the run is by day.
  await otty.control((c) => {
    const h = new Date().getHours()
    if (h >= 21 || h < 8) c.shiftClock((36 - h) * 3_600_000)
  })
  // Asleep while the card is answered, so the look-up only meets the page once the panel has closed.
  await otty.control((c) => c.power('suspend'))
  await start(otty, world, panel, readBlog, { say: REPORT })
  await panel.keyboard.press('Escape')
  await otty.control((c) => c.power('resume'))

  const say = await otty.view('say')
  await expect(say.getByRole('alertdialog')).toContainText('Can I read this page?', { timeout: 20_000 })
  await expect(say.getByRole('alertdialog')).toContainText(`for “${LOOK.title}”`)

  // Otty swims, and the question stays over his head (D-95).
  const gap = () =>
    otty.app.evaluate(({ BrowserWindow }) => {
      const at = (view: string) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(`view=${view}`))!.getBounds()
      return { x: at('say').x - at('bubble').x, y: at('say').y - at('bubble').y }
    })
  const moved = () =>
    otty.app.evaluate(({ BrowserWindow }) => {
      const b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=bubble'))!
      const { x, y } = b.getBounds()
      b.setPosition(x - 300, y - 60)
    })
  await moved()
  const before = await gap()
  await moved()
  await expect.poll(gap).toEqual(before)
  await say.getByRole('button', { name: 'Read it' }).click()

  // D-91: the report lands in a chat no window shows, so the pool says so, and the line goes by itself.
  await expect(say.getByRole('status')).toContainText(`I finished looking into “${LOOK.title}”`, { timeout: 20_000 })

  const again = await otty.openPanel()
  await expect(card(again)).toContainText('Looked into it', { timeout: 20_000 })
  await expect(again.locator('.doc-card')).toBeVisible()
})
