// Home (D-66, Spec 06): one sentence on how things stand, only the blocks with something in them, and deciding a
// waiting item does what the Logbook's card does.
import type { Locator } from '@playwright/test'
import { expect, ONBOARDED, test } from '../fixtures'

const LOOK = {
  question: 'Compare the Japan rail passes for me across several sites',
  title: 'Japan rail passes',
  brief: 'Find the current prices of the Japan Rail Pass on several sites and compare them.',
  after: 'I’ll look into the rail passes in the background.'
}
const BLOG = 'https://travel-blog.example/rail-pass-review'

test('first open: the greeting, nothing left the Mac, things to try that fill the box, and no empty blocks', { tag: ['@step-161'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  await panel.keyboard.press('Meta+1')
  const home = panel.getByRole('main', { name: 'Home' })
  await expect(home.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/)
  await expect(home.getByText('Nothing needs you. Ask me anything.')).toBeVisible()
  await expect(home.getByText('Nothing has left your Mac today.')).toBeVisible()
  await expect(home.getByRole('region', { name: 'Needs you' })).toHaveCount(0)
  await expect(home.getByRole('region', { name: 'Today' })).toHaveCount(0)
  const first = home.getByRole('region', { name: 'Try asking' }).getByRole('button').first()
  const words = (await first.textContent())!.trim()
  await first.click()
  await expect(panel.getByRole('textbox', { name: 'Ask Otty' })).toHaveValue(words)
  expect(otty.world.turnRequests()).toEqual([])
})

test('a look-up waiting on a page: Home says one thing needs you, Open chat goes to its card, and once read the item goes', { tag: ['@step-160'] }, async ({ otty, world }) => {
  world.reply(LOOK.question, { calls: [{ name: 'start_job', args: { title: LOOK.title, brief: LOOK.brief } }] }, { say: LOOK.after })
  world.reply(LOOK.brief, { calls: [{ name: 'read_page', args: { url: BLOG } }] }, { say: 'Report: the blog says 50,000 yen.' })
  world.read(BLOG, { title: 'Rail pass review', content: 'The 7-day pass is 50,000 yen.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, LOOK.question)
  await panel.getByRole('button', { name: 'Start it' }).click()
  await expect(panel.getByText(LOOK.after)).toBeVisible()

  await panel.keyboard.press('Meta+1')
  const home = panel.getByRole('main', { name: 'Home' })
  await expect(home.getByText(/^One thing needs you\./)).toBeVisible({ timeout: 20_000 })
  const needs = home.getByRole('region', { name: 'Needs you' })
  await expect(needs).toContainText('Waiting: read travel-blog.example?')
  await expect(needs).toContainText(BLOG)
  // Home sends the question to its card in the chat that asked (D-87), where it's answered.
  await needs.getByRole('button', { name: 'Open chat' }).click()
  await panel.getByRole('group', { name: LOOK.title }).getByRole('button', { name: 'Read it' }).click()
  await panel.keyboard.press('Meta+1')
  await expect(home.getByRole('region', { name: 'Needs you' })).toHaveCount(0, { timeout: 20_000 })
  await expect(home.getByRole('region', { name: 'Today' })).toContainText(LOOK.title)
  await expect(home.getByText(/left your Mac/)).toBeVisible()
})

test('the living cove: Home and the empty chat show the painting for the hour full bleed, every layer drawn, and Otty on the water', { tag: ['@step-174'] }, async ({ otty }) => {
  const panel = await otty.openPanel()
  // The cove is the frame's backdrop (D-74): it fills the main column, behind the header, and Otty is in the screen's hero.
  const coveIn = async (screen: Locator) => {
    const cove = panel.locator('.frame__main--full > .cove--full')
    await expect(cove).toBeVisible()
    await expect(cove).toHaveAttribute('data-time', /^(dawn|day|golden|night)$/)
    const [c, main] = await Promise.all([cove.boundingBox(), panel.locator('.frame__main').boundingBox()])
    expect(c).toEqual(main)
    // Each painting loads under the built app's CSP: a picture that didn't would have no width.
    const otty = screen.getByRole('button', { name: 'Otty' })
    for (const imgs of [cove.locator('img'), otty.locator('img')]) {
      await expect.poll(() => imgs.evaluateAll((all) => all.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true)
    }
    await expect(otty).toBeVisible()
  }
  await coveIn(panel.locator('.empty'))
  await panel.keyboard.press('Meta+1')
  const home = panel.getByRole('main', { name: 'Home' })
  await coveIn(home)
  await home.getByRole('button', { name: 'Otty' }).click()
  await expect(home.getByRole('heading', { level: 1 })).toBeVisible()
})

test.describe('the morning note (D-93)', () => {
  test.use({ seed: { ...ONBOARDED, morningNote: '08:00' } })

  test('at the chosen time it writes the day’s note as a chat of its own, and Home opens it', { tag: ['@step-224'] }, async ({ otty }) => {
    const panel = await otty.openPanel()
    // Tomorrow at 8:05, as a Mac waking up: the note is due once, before noon.
    await otty.control((c) => {
      const d = new Date()
      c.shiftClock(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 8, 5).getTime() - Date.now())
      c.power('resume')
    })
    await panel.keyboard.press('Meta+1')
    const home = panel.getByRole('main', { name: 'Home' })
    const card = home.getByRole('button', { name: /^Morning note · / })
    await expect(card).toBeVisible({ timeout: 20_000 })
    await card.click()
    await expect(panel.getByText(/^Good morning! Nothing on your calendar today/)).toBeVisible()
    // An empty day needs no model: nothing was asked.
    expect(otty.world.turnRequests()).toEqual([])
  })

  test('with something to plan around, Otty plans the day: what matters, why, and a first step to start', { tag: ['@step-224'] }, async ({ otty, world }) => {
    world.backgroundReply = 'Otter thesis'
    world.reply(
      (text: string, body: { stream?: boolean }) => Boolean(body.stream) && text.includes('I’m writing my thesis on sea otters'),
      { calls: [{ name: 'remember', args: { text: 'Is writing a thesis on sea otters', kind: 'goal', confidence: 0.9 } }] },
      { say: 'Good luck with it!' }
    )
    world.reply(/Plan the user's day/, {
      say: '{"hello":"A clear day for the thesis.","focus":[{"what":"Draft the methods section","why":"Nothing else is booked, and it’s the part you said was stuck.","refs":["g1"]}],"first":{"step":"Open the methods draft","minutes":5}}'
    })
    const panel = await otty.openPanel()
    await otty.ask(panel, 'I’m writing my thesis on sea otters')
    await expect(panel.getByText('Noted: Is writing a thesis on sea otters')).toBeVisible()
    await otty.control((c) => {
      const d = new Date()
      c.shiftClock(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 8, 5).getTime() - Date.now())
      c.power('resume')
    })
    await panel.keyboard.press('Meta+1')
    await panel.getByRole('main', { name: 'Home' }).getByRole('button', { name: /^Morning note · / }).click({ timeout: 20_000 })
    await expect(panel.getByText('What matters today')).toBeVisible()
    await expect(panel.getByText(/Nothing else is booked.*\(free /)).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Start the first one · 5 min' })).toBeVisible()
  })
})

