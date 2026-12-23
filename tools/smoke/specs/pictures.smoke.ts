// Pictures and posters (D-120): a made picture from a fake service, the choice when there's none, a poster drawn by the
// hidden window, a hostile page that does nothing, and a model on this Mac.
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { ModelBody } from '../world/server'
import { expect, test } from '../fixtures'

const streamed = (words: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(words)
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const paint = { calls: [{ name: 'make_picture', args: { description: 'An otter at sunset', shape: 'wide' } }] }

test('a picture is made, says who made it, can be kept, and is there after a restart', { tag: ['@step-1161', '@step-1162'] }, async ({ otty, world }) => {
  world.picture = PNG
  world.reply(streamed('paint an otter'), paint, { say: 'First choose who makes pictures.' })
  world.reply(streamed('Make the picture now.'), paint, { say: 'Here’s your otter.' })
  world.backgroundReply = 'Otter picture'
  let panel = await otty.openPanel()
  await otty.ask(panel, 'paint an otter at sunset')

  // Nobody set up yet: the choice, never a dead end. Nothing has gone to a picture service.
  const setup = panel.getByRole('group', { name: 'Who should make pictures?' })
  await expect(setup).toBeVisible()
  expect(world.requests.filter((r) => r.url.includes('images/'))).toHaveLength(0)
  await setup.getByRole('button', { name: 'OpenAI' }).click()
  await panel.getByLabel('Key', { exact: true }).fill('sk-smoke-pictures')
  await panel.getByRole('button', { name: 'Save key' }).click()
  await expect(panel.getByText('Uses your OpenAI key.')).toBeVisible()

  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'Make the picture now.')
  const card = panel.locator('.drawing-card--image')
  await expect(card.getByRole('img', { name: 'An otter at sunset' }).first()).toBeVisible()
  await expect(card.getByText('Made by OpenAI · gpt-image-2.6-flare')).toBeVisible()
  const asked = world.requests.find((r) => r.url === 'https://api.openai.com/v1/images/generations')
  expect(asked?.authorization).toBe('Bearer sk-smoke-pictures')

  // The saved file says where it came from.
  const path = join(otty.home, 'otter.png')
  await otty.control((c, p) => c.nextSave(p), path)
  await card.getByRole('button', { name: 'Save PNG' }).click()
  await expect.poll(() => existsSync(path) && readFileSync(path).toString('latin1')).toContain('gpt-image-2.6-flare')

  await card.getByRole('button', { name: 'Keep' }).click()
  await expect(card.getByRole('button', { name: 'Kept' })).toBeVisible()

  await otty.relaunch()
  panel = await otty.openPanel()
  await otty.go(panel, 'Chats')
  await panel.getByText('Otter picture').first().click()
  await expect(panel.locator('.drawing-card--image').getByRole('img', { name: 'An otter at sunset' }).first()).toBeVisible()
})

test('a poster is drawn as a picture and saved as a PDF', { tag: ['@step-1163'] }, async ({ otty, world }) => {
  const page = 'size=square\n<div class="poster pal-sea"><p class="kicker">Friday</p><h1>Film night</h1><p class="foot">7pm</p></div>'
  world.reply(streamed('poster for film night'), { say: `Here’s a poster.\n\n\`\`\`page\n${page}\n\`\`\`` })
  world.backgroundReply = 'Film night poster'
  const panel = await otty.openPanel()
  await otty.ask(panel, 'make a poster for film night')

  const card = panel.locator('.drawing-card--page')
  const picture = card.getByRole('img', { name: 'A page Otty made' }).first()
  await expect(picture).toBeVisible()
  expect(await picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([2160, 2160])

  const path = join(otty.home, 'film.pdf')
  await otty.control((c, p) => c.nextSave(p), path)
  await card.getByRole('button', { name: 'Save PDF' }).click()
  await expect.poll(() => existsSync(path) && readFileSync(path).toString('latin1').startsWith('%PDF-')).toBe(true)
})

test('a hostile page loads nothing and runs nothing, even handed straight to the hidden window', { tag: ['@step-1164'] }, async ({ otty, world }) => {
  const hostile = [
    '<script>document.body.innerHTML = "ran"; fetch("https://evil.example/script")</script>',
    '<img src="https://evil.example/img"><iframe src="https://evil.example/frame"></iframe>',
    '<link rel="stylesheet" href="https://evil.example/css"><style>@import "https://evil.example/import"; body{background:url(https://evil.example/bg)}</style>',
    '<meta http-equiv="refresh" content="0;url=https://evil.example/refresh">',
    '<svg><image href="https://evil.example/svg"/></svg><img src="x" onerror="fetch(\'https://evil.example/onerror\')">'
  ].join('')
  world.reply(streamed('a sneaky poster'), { say: `Here.\n\n\`\`\`page\nsize=square\n<div class="poster"><h1>Hi</h1>${hostile}</div>\n\`\`\`` })
  world.backgroundReply = 'Sneaky'
  const panel = await otty.openPanel()
  await otty.ask(panel, 'make a sneaky poster')
  await expect(panel.locator('.drawing-card--page').getByRole('img', { name: 'A page Otty made' }).first()).toBeVisible()

  // Uncleaned, straight to the hidden window: it still draws, and still reaches nothing.
  const drawn = await panel.evaluate((html) => (window as unknown as { otty: { drawPage(h: string, s: string): Promise<{ width: number } | null> } }).otty.drawPage(html, 'square'), hostile)
  expect(drawn?.width).toBe(1080)
  await expect.poll(() => world.requests.filter((r) => r.url.includes('evil.example'))).toEqual([])
  // The only errors are the windows' own policy saying it blocked something, which is the point.
  expect(otty.pageErrors.filter((e) => !e.includes('Content Security Policy'))).toEqual([])
  otty.pageErrors.length = 0
})

test('with a model on this Mac no picture is made and nothing is sent', { tag: ['@step-1165'] }, async ({ otty, world }) => {
  world.picture = PNG
  world.reply(streamed('paint an otter'), paint, { say: 'I can’t paint with a model on this Mac.' })
  world.backgroundReply = 'Local'
  const panel = await otty.openPanel()
  await panel.evaluate(async () => {
    const api = (window as unknown as { otty: { saveSettings(u: object): Promise<unknown> } }).otty
    await api.saveSettings({ baseUrl: 'http://localhost:11434/v1', model: 'llama', picturesService: 'openai' })
  })
  await otty.ask(panel, 'paint an otter')
  await expect(panel.getByText('Otty is using a model on this Mac, so nothing goes online.')).toBeVisible()
  expect(world.requests.filter((r) => r.url.includes('images/'))).toEqual([])
})
