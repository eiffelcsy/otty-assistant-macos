// A window whose page stops comes back, and it's written down on this Mac: checklist steps 380 and 381.
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { expect, test, type Otty } from '../fixtures'
import type { World } from '../world/server'

const QUESTION = 'What is a fjord?'
const ANSWER = 'A long, narrow sea inlet carved by a glacier.'

async function ask(otty: Otty, world: World): Promise<void> {
  world.reply(QUESTION, { say: ANSWER })
  world.backgroundReply = 'Fjords'
  const panel = await otty.openPanel()
  await otty.ask(panel, QUESTION)
  await expect(panel.getByText(ANSWER)).toBeVisible()
}

/** Playwright's page is no good once crashed, so main reads and crashes the panel. '' while it's gone or loading. */
const panelText = (otty: Otty): Promise<string> =>
  otty.app.evaluate(async ({ BrowserWindow }) => {
    const panel = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=panel'))
    if (!panel || panel.webContents.isCrashed() || panel.webContents.isLoading()) return ''
    return panel.webContents.executeJavaScript('document.body.innerText') as Promise<string>
  })

const crashPanel = (otty: Otty): Promise<void> =>
  otty.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('view=panel'))!
      .webContents.forcefullyCrashRenderer()
  })

const crashes = (otty: Otty): string => {
  const file = join(otty.home, 'logs/crashes.log')
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

const dialogsAsked = async (otty: Otty): Promise<number> => (await otty.snapshot()).calls.filter((c) => c.kind === 'dialog' && c.detail[0] === 'message').length

/** Crashes the panel and waits for it to be written down and back with the chat. */
async function crashAndReturn(otty: Otty, times: number): Promise<void> {
  await crashPanel(otty)
  await expect.poll(() => crashes(otty).match(/The chat window/g)?.length ?? 0).toBe(times)
  await expect.poll(() => panelText(otty)).toContain(ANSWER)
}

test('a window whose page crashes comes back with the chat, and it’s written down', { tag: ['@step-380'] }, async ({ otty, world }) => {
  await ask(otty, world)
  await crashAndReturn(otty, 1)
  expect(await panelText(otty)).toContain(QUESTION)
  expect(crashes(otty)).not.toContain('fjord')
})

test('a window that keeps crashing is left, and Otty asks once', { tag: ['@step-380'] }, async ({ otty, world }) => {
  await ask(otty, world)
  for (let i = 1; i <= 3; i++) await crashAndReturn(otty, i)
  await crashPanel(otty)
  await expect.poll(() => dialogsAsked(otty)).toBe(1)
  expect(crashes(otty).match(/The chat window/g)).toHaveLength(4)
})

test('Copy diagnostics shows the last crash and none of the chat', { tag: ['@step-381'] }, async ({ otty, world }) => {
  // The report quotes the log, which is for Otty's team.
  otty.rawTextAllowed = true
  await ask(otty, world)
  await crashAndReturn(otty, 1)
  // A fresh page for Playwright.
  await otty.relaunch()
  const panel = await otty.openPanel()
  await otty.settings(panel, 'Help')
  await panel.getByRole('button', { name: /^Copy diagnostics/ }).click()
  const report = panel.getByLabel('Diagnostics')
  await expect(report).toContainText('Last crash:')
  await expect(report).toContainText('· The chat window ·')
  expect(await report.innerText()).not.toContain('fjord')
})
