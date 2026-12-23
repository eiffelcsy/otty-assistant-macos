// Writing that sounds right, the mistakes that keep coming back and the phrasebook (ROADMAP 4.11, 5.6). The model is
// scripted, so these check Otty's side: the marks, what's copied, what's kept and when it comes back.
import type { Page } from '@playwright/test'
import type { ModelBody } from '../world/server'
import { expect, ONBOARDED, pbpaste, test, type Otty } from '../fixtures'

const streamed = (words: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(words)

const DRAFT = 'We need informations about teh trip, and I buyed a map.'
const FIXED = 'We need information about the trip, and I bought a map.'
const FIX = `\`\`\`fixed\n${FIXED}\n\`\`\`\n\nThree small fixes.`

const lastAnswer = (page: Page) => page.locator('.msg--otty').last()

async function highlight(otty: Otty, text: string): Promise<Page> {
  await otty.mac({ selection: text, front: { name: 'Mail', bundleId: 'com.apple.mail' } })
  await otty.press('Alt+Space')
  const quick = await otty.view('quick')
  await expect(quick.getByText('Highlighted')).toBeVisible()
  return quick
}

async function proofreadAndCopy(otty: Otty): Promise<void> {
  const quick = await highlight(otty, DRAFT)
  await quick.getByRole('button', { name: 'check writing' }).click()
  const card = lastAnswer(quick).locator('.fixed-card')
  await card.getByRole('button', { name: 'Copy fixed text' }).click()
  await expect.poll(pbpaste).toBe(FIXED)
  await quick.keyboard.press('Escape')
}

async function notebook(otty: Otty): Promise<Page> {
  const panel = await otty.openPanel()
  await otty.go(panel, 'Notebook')
  await expect(panel.getByRole('heading', { name: 'What Otty knows about you' })).toBeVisible()
  return panel
}

test.describe('writing', () => {
  test.use({ seed: { ...ONBOARDED } })

  test('a firmer rewrite shows its reasons, and copies the mix you chose', { tag: ['@step-1091'] }, async ({ otty, world }) => {
    const before = 'Hi Sam, could you maybe send the report when you get a chance?'
    world.reply(streamed('make it firmer'), {
      say: '```fixed\nHi Sam, please send the report by Friday?\n```\n\n```why\n“could you maybe” → “please”: asks straight\n“when you get a chance” → “by Friday”: gives a date\n```'
    })
    const quick = await highlight(otty, before)
    await quick.getByRole('button', { name: 'Change how it sounds' }).click()
    await quick.getByRole('menuitem', { name: 'Firmer' }).click()
    const card = lastAnswer(quick).locator('.fixed-card')
    await expect(card.locator('ins')).toContainText(['please'])
    await card.getByText('Why these changes').click()
    await expect(card.getByText('gives a date')).toBeVisible()

    await card.locator('.change__mark').last().click()
    await card.getByRole('menuitemradio', { name: 'Keep mine' }).click()
    await card.getByRole('button', { name: 'Copy text' }).click()
    await expect.poll(pbpaste).toBe('Hi Sam, please send the report when you get a chance?')
  })

  test('the same fixes twice show under Writing', { tag: ['@step-1092'] }, async ({ otty, world }) => {
    world.reply(streamed('Check my writing. Reply in this shape'), { say: FIX }, { say: FIX })
    await proofreadAndCopy(otty)
    await proofreadAndCopy(otty)
    const panel = await notebook(otty)
    await expect(panel.getByText('What Otty has fixed for you more than once.')).toBeVisible()
    await expect(panel.getByText('“informations” → “information”')).toBeVisible()
  })

  test.describe('with learning off', () => {
    test.use({ seed: { ...ONBOARDED, learn: false } })

    test('nothing is kept', { tag: ['@step-1095'] }, async ({ otty, world }) => {
      world.reply(streamed('Check my writing. Reply in this shape'), { say: FIX }, { say: FIX })
      await proofreadAndCopy(otty)
      await proofreadAndCopy(otty)
      const panel = await notebook(otty)
      await expect(panel.getByText('What Otty has fixed for you more than once.')).toHaveCount(0)
      expect(await panel.evaluate(() => window.otty.listSlips())).toEqual([])
    })
  })

  test('a saved word is there after a restart, and is practised by keyboard', { tag: ['@step-1093', '@step-1094'] }, async ({ otty, world }) => {
    world.reply(streamed('what is caching'), { say: 'It keeps a copy close by, called a [cache](#explain).' })
    // The explain card's own request isn't streamed.
    world.reply((text, body) => !body.stream && text.includes('Explain "cache"'), { say: 'A cache is a handy shelf. It saves trips.' })
    let panel = await otty.openPanel()
    await otty.ask(panel, 'what is caching')
    await panel.getByRole('button', { name: 'cache', exact: true }).click()
    await panel.getByRole('button', { name: 'Save to your phrasebook' }).click()
    await expect(panel.getByRole('button', { name: 'Remove from your phrasebook' })).toBeVisible()

    await otty.relaunch()
    panel = await notebook(otty)
    await panel.getByRole('button', { name: 'Phrasebook', exact: true }).click()
    await expect(panel.getByRole('button', { name: /cache.*A cache is a handy shelf\./ })).toBeVisible()

    await panel.getByRole('button', { name: 'Practise 1' }).focus()
    await panel.keyboard.press('Enter')
    await expect(panel.getByRole('button', { name: /^Show/ })).toBeVisible()
    await panel.keyboard.press(' ')
    await expect(panel.getByRole('button', { name: /Got it/ })).toBeVisible()
    await panel.keyboard.press('2')
    await expect(panel.getByText('That’s all for today.')).toBeVisible()
    await panel.getByRole('button', { name: 'Back to the phrasebook' }).click()
    await expect(panel.getByRole('button', { name: /^Practise/ })).toHaveCount(0)
  })
})
