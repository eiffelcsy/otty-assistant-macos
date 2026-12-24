// The brain is a process of its own (D-90): it answers, is started again if it stops, and keeps everything over a quit.
import { readFileSync } from 'fs'
import { join } from 'path'
import { expect, test, type Otty } from '../fixtures'
import { lookEntry, openLogbook } from '../logbook'

const LOST = 'Otty had to start again. Your question is still here.'
const BRIEF = 'Find the current prices of the Japan Rail Pass and compare them.'
const RAIN = 'xychart-beta\n  title "Rainfall by month"\n  x-axis [Jan, Feb, Mar]\n  bar [120, 90, 70]'

/** The running brain's process id, once it has one (a new fork has none for a moment). */
async function brainPid(otty: Otty, not: number | null = null): Promise<number> {
  await expect.poll(async () => ((await otty.control((c) => c.brainPid())) ?? not) === not, { message: 'no new brain' }).toBe(false)
  return (await otty.control((c) => c.brainPid()))!
}

/** Stops the brain as a crash would, and waits for the next one. */
async function crashBrain(otty: Otty): Promise<void> {
  const before = await brainPid(otty)
  expect(await otty.control((c) => c.killBrain())).toBe(true)
  await brainPid(otty, before)
}

test('the brain is a process of its own, and an answer works', { tag: ['@step-1251', '@gate'] }, async ({ otty, world }) => {
  world.reply('What do otters eat?', { say: 'Otters mostly eat fish.' })
  world.backgroundReply = 'Otters and food'
  const panel = await otty.openPanel()
  await otty.ask(panel, 'What do otters eat?')
  await expect(panel.getByText('Otters mostly eat fish.')).toBeVisible()

  const main = await otty.app.evaluate(() => process.pid)
  const brain = await otty.control((c) => c.brainPid())
  expect(brain).not.toBeNull()
  expect(brain).not.toBe(main)
  const names = await otty.app.evaluate(({ app }) => app.getAppMetrics().map((m) => m.name ?? m.serviceName ?? ''))
  expect(names).toContain('Otty brain')
  expect(readFileSync(join(otty.home, 'logs/otty.log'), 'utf8')).toContain('brain ready')
})

test('a brain that stops mid-answer says so, keeps the chat, and Try again works', { tag: ['@step-1252'] }, async ({ otty, world }) => {
  world.reply('Tell me about otters', { say: 'Too late to be seen.', delayMs: 8_000 }, { say: 'Sea otters hold hands.' })
  world.backgroundReply = 'Otters'
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Tell me about otters')
  await expect.poll(() => world.turnRequests().length).toBe(1)

  await crashBrain(otty)
  await expect(panel.getByText(LOST)).toBeVisible()
  await expect(panel.getByText('Tell me about otters')).toBeVisible()
  await panel.getByRole('button', { name: 'Try again' }).click()
  await expect(panel.getByText('Sea otters hold hands.')).toBeVisible()
  await expect(panel.getByText(LOST)).toHaveCount(0)
})

test('a brain that keeps stopping is left stopped, and Otty says so', { tag: ['@step-1252'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  // Started again three times; the next stop is the last.
  for (let i = 0; i < 3; i++) await crashBrain(otty)
  await brainPid(otty)
  expect(await otty.control((c) => c.killBrain())).toBe(true)
  await expect(panel.getByText('Otty had to stop. Your chats are safe.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Reopen Otty' })).toBeVisible()
  expect(await otty.control((c) => c.brainPid())).toBeNull()
  // With no brain, what the panel still asks is refused. That, and nothing else, may be in its console.
  expect(otty.pageErrors.filter((e) => !e.includes('BrainGone'))).toEqual([])
  otty.pageErrors.length = 0
})

test('a look-up finishes though the brain stopped part way', { tag: ['@step-1253'] }, async ({ otty, world }) => {
  world.reply('Compare the rail passes', { calls: [{ name: 'start_job', args: { title: 'Japan rail passes', brief: BRIEF } }] }, { say: 'I’ll look into it.' })
  world.reply(BRIEF, { say: 'Too late to be seen.', delayMs: 8_000 }, { say: 'Report: the 7-day pass is 50,000 yen.' })
  world.backgroundReply = 'Rail passes'
  const panel = await otty.openPanel()
  await otty.ask(panel, 'Compare the rail passes')
  await panel.getByRole('button', { name: 'Start it' }).click()
  await expect.poll(() => world.turnRequests().filter((b) => JSON.stringify(b.messages).includes(BRIEF) && !JSON.stringify(b.messages).includes('Compare the rail passes')).length).toBe(1)

  await crashBrain(otty)
  await expect(panel.getByText('the 7-day pass is 50,000 yen').first()).toBeVisible({ timeout: 20_000 })
  await openLogbook(panel)
  await expect(lookEntry(panel, 'Japan rail passes')).toBeVisible()
})

test('chats, notes, the Pouch and settings are all there after a quit', { tag: ['@step-1254'] }, async ({ otty, world }) => {
  world.reply('Chart the rain for me', { say: `Rain falls most in January.\n\n\`\`\`mermaid\n${RAIN}\n\`\`\`` })
  world.backgroundReply = 'Coastal notes'
  let panel = await otty.openPanel()
  await otty.ask(panel, 'Chart the rain for me')
  const card = panel.locator('.drawing-card').first()
  await card.getByRole('button', { name: 'Keep' }).click()
  await expect(card.getByRole('button', { name: 'Kept' })).toBeVisible()
  await panel.evaluate(async () => {
    await window.otty.addMemory('I like short answers')
    await window.otty.setSetting('keepChats', '30d')
  })

  await otty.relaunch()
  panel = await otty.openPanel()
  const kept = await panel.evaluate(async () => ({
    chats: (await window.otty.listChats()).map((c) => c.title),
    notes: (await window.otty.listMemories()).map((m) => m.text),
    stones: (await window.otty.pouch()).length,
    keep: (await window.otty.getSettings()).keepChats
  }))
  expect(kept).toEqual({ chats: ['Coastal notes'], notes: ['I like short answers'], stones: 1, keep: '30d' })
})
