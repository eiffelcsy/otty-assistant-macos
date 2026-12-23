// Recall: asking about an earlier chat, and History finding one by meaning (D-112), checklist steps 1151–1153. The
// meaning helper is the harness's fake, where words that mean the same share a vector.
import type { Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import type { World } from '../world/server'

async function turn(otty: Otty, panel: Page, world: World, q: string, say: string, title: string): Promise<void> {
  world.reply((text, body) => body.stream === true && text.includes(q), { say })
  world.reply((text, body) => !body.stream && text.includes(q), { say: title })
  await otty.ask(panel, q)
  await expect(panel.getByText(say)).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Send' })).toBeVisible()
  await expect.poll(() => world.modelRequests().some((b) => !b.stream && JSON.stringify(b.messages).includes(q))).toBe(true)
  await panel.getByRole('button', { name: 'New chat' }).click()
}

/** The model asks to recall, then answers. */
function recalls(world: World, q: string, say: string): void {
  world.reply((text, body) => body.stream === true && text.includes(q), { calls: [{ name: 'recall_chats', args: { question: q } }] }, { say })
  world.reply((text, body) => !body.stream && text.includes(q), { say: 'Looking back' })
}

const toolResult = (world: World) => JSON.stringify(world.modelRequests().flatMap((b) => b.messages ?? []).filter((m) => m.role === 'tool'))

test('asking about an earlier chat names it and its chip opens it; something never said is said so', { tag: ['@step-1151', '@step-1152'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await turn(otty, panel, world, 'Which sofa should I get?', 'The grey linen one, after you measure the door.', 'Sofa for the living room')

  recalls(world, 'what did I decide about the sofa?', 'In “Sofa for the living room” you chose the grey linen one.')
  await otty.ask(panel, 'what did I decide about the sofa?')
  await expect(panel.getByText('you chose the grey linen one')).toBeVisible()
  expect(toolResult(world)).toContain('Sofa for the living room')
  const chip = panel.getByRole('button', { name: /^Sofa for the living room · / })
  await chip.click()
  await expect(panel.getByText('The grey linen one, after you measure the door.')).toBeVisible()

  await panel.getByRole('button', { name: 'New chat' }).click()
  recalls(world, 'did we talk about car insurance?', 'I couldn’t find that in our chats.')
  await otty.ask(panel, 'did we talk about car insurance?')
  await expect(panel.getByText('I couldn’t find that in our chats.')).toBeVisible()
  await expect(panel.getByText('Nothing found in your chats')).toBeVisible()
  await expect(panel.locator('.tool-chip--source')).toHaveCount(0)
})

test('History finds a chat by meaning, under what the words found', { tag: ['@step-1153'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await turn(otty, panel, world, 'Where do cheap airline tickets come from?', 'Fly midweek and book early.', 'Saving on travel')
  await panel.keyboard.press('Meta+Shift+F')
  const search = panel.getByPlaceholder('Search your chats')
  // The index is built in the background, a while after the chat: search again until it has been.
  await expect
    .poll(
      async () => {
        await search.fill('')
        await search.fill('flight')
        await panel.waitForTimeout(1000)
        return panel.getByRole('heading', { name: 'Close in meaning' }).count()
      },
      { timeout: 45_000, intervals: [2000] }
    )
    .toBe(1)
  await expect(panel.getByRole('button', { name: /Saving on travel/ })).toBeVisible()
})
