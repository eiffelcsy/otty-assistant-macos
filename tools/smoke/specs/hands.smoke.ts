// D-113, D-114: one way in (⌥Space works out what's meant), Guide me's numbers, kept checklists, know-how and the look
// at a window. The fake Mac answers for the helper, Finder and screencapture; nothing is clicked, typed or captured.
import { writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Page } from '@playwright/test'
import type { ModelBody } from '../world/server'
import { expect, test, type Otty } from '../fixtures'

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const PAGES = { name: 'Pages', bundleId: 'com.apple.Pages' }
const streamed = (words: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(words)
const found = (x: number, y: number) => JSON.stringify({ found: { x, y, width: 80, height: 24, how: 'ax', pid: 4242 } })
const many = (x: number, y: number) => JSON.stringify({ i: 0, found: { x, y, width: 80, height: 24, how: 'ax' } })
const STEPS = [
  { text: 'Open Share', target: { label: 'Share' } },
  { text: 'Choose Export', target: { label: 'Export' } }
]

const quickShown = (otty: Otty) =>
  otty.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().includes('view=quick') && w.isVisible()))
const trayClick = (otty: Otty, label: string) => otty.control((c, l) => c.clickTray(l), label)

/** A step card for a question asked about words highlighted in Pages. */
async function cardIn(otty: Otty, question: string, steps: Record<string, unknown>[]): Promise<Page> {
  otty.world.backgroundReply = 'Steps'
  otty.world.reply(streamed(question), { calls: [{ name: 'show_steps', args: { title: 'Export a PDF', steps } }] }, { say: 'Here you go.' })
  await otty.mac({ selection: 'My report', front: PAGES })
  await trayClick(otty, 'Ask about highlighted text')
  const panel = await otty.view('panel')
  await expect(panel.getByText('In Pages').last()).toBeVisible()
  await otty.ask(panel, question)
  await expect(panel.getByText('Here you go.').last()).toBeVisible()
  return panel
}

test('⌥Space asks about selected words, else draws a box, and twice takes the whole screen', { tag: ['@step-1061'] }, async ({ otty }) => {
  const quick = await otty.view('quick')
  await expect(quick.locator('textarea')).toBeAttached()

  await otty.mac({ selection: 'Sea otters hold hands.', front: PAGES })
  await otty.press('Alt+Space')
  await expect(quick.getByText('Sea otters hold hands.')).toBeVisible()
  await quick.keyboard.press('Escape')

  await otty.mac({ selection: null, snip: PIXEL })
  await otty.press('Alt+Space')
  await expect(quick.locator('.capture__image, .quick__box img').first()).toBeVisible()
  await quick.keyboard.press('Escape')

  // Twice, before the box is up: the whole screen, and no box.
  await otty.mac({ snip: null, screenImage: PIXEL })
  await otty.control((c) => {
    c.press('Alt+Space')
    c.press('Alt+Space')
  })
  await expect.poll(() => quickShown(otty)).toBe(true)
  await expect(quick.getByText(/whole screen/i).first()).toBeVisible()
})

test('⌥Space in Finder attaches the selected files', { tag: ['@step-1062'] }, async ({ otty }) => {
  const file = join(tmpdir(), `otty-smoke-notes-${Date.now()}.txt`)
  writeFileSync(file, 'Otters hold hands.')
  await otty.mac({ selection: null, front: { name: 'Finder', bundleId: 'com.apple.finder' }, finder: [file] })
  await otty.press('Alt+Space')
  const panel = await otty.view('panel')
  await expect(panel.getByText(/otty-smoke-notes/)).toBeVisible()
})

test('Guide me numbers the controls still to use', { tag: ['@step-1063'] }, async ({ otty }) => {
  const panel = await cardIn(otty, 'how do I export a PDF', STEPS)
  // The helper's answers in order: the control, the ones after it, then "can't watch", so the paw stays.
  await otty.mac({ hands: [found(100, 100), many(300, 100), '{"state":"failed"}', found(300, 100), '{"state":"failed"}'] })
  await panel.getByRole('button', { name: 'Guide me' }).click()
  const point = await otty.view('point')
  await expect(point.locator('.point__mark')).toHaveText(['1', '2'])
  await panel.getByRole('checkbox', { name: 'Step 1: not done' }).click()
  await expect(point.locator('.point__mark')).toHaveCount(0)
})

test('a kept step card is in the Pouch, and its ticks last a relaunch', { tag: ['@step-1064'] }, async ({ otty }) => {
  let panel = await cardIn(otty, 'how do I export a PDF', STEPS)
  await panel.getByRole('button', { name: 'Keep in your Pouch' }).click()
  await expect(panel.getByRole('button', { name: 'Kept in your Pouch. Take it out' })).toBeVisible()
  const open = async () => {
    await panel.keyboard.press('Meta+6')
    await panel.getByRole('button', { name: /^Export a PDF, Checklist/ }).click()
    return panel.getByRole('dialog', { name: 'Export a PDF' })
  }
  const first = (await open()).getByRole('checkbox', { name: 'Open Share' })
  await first.click()
  await expect(first).toBeChecked()
  await otty.relaunch()
  panel = await otty.openPanel()
  const card = await open()
  await expect(card.getByRole('checkbox', { name: 'Open Share' })).toBeChecked()
  await card.getByRole('button', { name: 'Do it with me' }).click()
  await expect(panel.getByText('Here are the steps you kept.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Show me' })).toHaveCount(2)
})

test('a how-to a guide got through says so the next time', { tag: ['@step-1065'] }, async ({ otty, world }) => {
  const panel = await cardIn(otty, 'how do I export a PDF', STEPS)
  await otty.mac({ hands: [found(100, 100), many(300, 100), '{"state":"done"}', found(300, 100), '{"state":"done"}'] })
  await panel.getByRole('button', { name: 'Guide me' }).click()
  await expect(panel.getByRole('checkbox', { name: 'Step 2: done' })).toBeVisible()
  await panel.keyboard.press('Meta+n')
  // Put away, so the next highlight is read from Pages rather than ignored as Otty's own window.
  await otty.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=panel'))?.hide())
  await cardIn(otty, 'how can I export this as PDF', STEPS)
  await expect(panel.getByText('Worked here before · Pages')).toBeVisible()
  expect(JSON.stringify(world.modelRequests())).toContain('Steps that worked before in Pages')
})

test('a button nobody can name: nothing leaves with the switch off; with it on, a card, one picture, "about here"', { tag: ['@step-1066'] }, async ({ otty, world }) => {
  const nameless = JSON.stringify({ found: null, why: 'not-found', window: { id: 7, x: 0, y: 0, width: 800, height: 600, app: 'Photoshop', bundle: 'com.adobe.Photoshop' } })
  const panel = await cardIn(otty, 'how do I export it', [{ text: 'Press Export As', target: { label: 'Export As' } }])
  await otty.mac({ hands: [nameless], snip: PIXEL })
  const pictures = () => world.modelRequests().filter((b) => JSON.stringify(b).includes('This is a picture of one app window')).length
  await panel.getByRole('button', { name: 'Show me' }).click()
  await expect(panel.getByText(/I can’t spot “Export As”/)).toBeVisible()
  await expect(panel.getByRole('button', { name: /^Send one picture/ })).toHaveCount(0)
  expect(pictures()).toBe(0)

  await panel.evaluate(() => window.otty.setSetting('pointPicture', true))
  world.reply((text) => text.includes('This is a picture of one app window'), { say: '{"x":0.4,"y":0.4,"w":0.1,"h":0.05,"confidence":0.9}' })
  await panel.getByRole('button', { name: 'Show me' }).click()
  await panel.getByRole('button', { name: /^Send one picture/ }).click()
  const point = await otty.view('point')
  await expect(point.getByRole('status')).toHaveText('about here: Export As')
  expect(pictures()).toBe(1)
  await expect(panel.getByRole('button', { name: 'Press it for me' })).toHaveCount(0)
})

test('menus say Snip', { tag: ['@step-1067'] }, async ({ otty }) => {
  const items = await otty.control((c) => c.tray())
  expect(items).toContain('Snip part of my screen')
  expect(items.filter((i) => /snap|captur/i.test(i))).toEqual([])
})
