// The Best model (D-25): a look-up is asked of it, while the chat stays on the usual service.
import { expect, ONBOARDED, test } from '../fixtures'
import { textOf, type World } from '../world/server'

const plain = (key: string) => ({ enc: Buffer.from(key).toString('base64'), plain: true })
test.use({ seed: { ...ONBOARDED, apiKeys: { ...(ONBOARDED.apiKeys as object), openai: plain('sk-openai-smoke-0000') } } })

const QUESTION = 'Compare the Japan rail passes for me across several sites'
const BRIEF = 'Find the current prices of the Japan Rail Pass on several sites and compare them.'

/** Which hosts the chat's turns and the look-up's requests went to. */
function hosts(world: World) {
  const turns = world.requests.filter((r) => r.url.endsWith('/chat/completions') && (r.body as { stream?: boolean }).stream)
  const of = (job: boolean) => [
    ...new Set(
      turns
        .filter((r) => (r.body as { messages: { role: string; content: unknown }[] }).messages.some((m) => m.role === 'user' && textOf(m.content as string).includes(BRIEF)) === job)
        .map((r) => new URL(r.url).host)
    )
  ]
  return { chat: of(false), lookUp: of(true) }
}

function script(world: World): void {
  world.backgroundReply = 'Japan rail passes'
  world.reply(QUESTION, { calls: [{ name: 'start_job', args: { title: 'Japan rail passes', brief: BRIEF } }] }, { say: 'I’ll look into it.' })
  world.reply(BRIEF, { say: 'Report: the 7-day pass is 50,000 yen.' })
}

test('with a Best model, a look-up is asked of it and the chat stays put', { tag: ['@step-1021'] }, async ({ otty, world }) => {
  const panel = await otty.openPanel()
  await otty.settings(panel, 'Connection')
  await panel.getByRole('button', { name: /Best model/ }).click()
  await panel.getByRole('radio', { name: /^OpenAI/ }).check()
  await panel.getByLabel('Model').fill('gpt-5')
  await panel.getByRole('button', { name: 'Save' }).click()
  await expect(panel.getByRole('button', { name: /Best model/ })).toContainText('OpenAI · gpt-5')

  script(world)
  await otty.go(panel, 'Chat')
  await otty.ask(panel, QUESTION)
  await panel.getByRole('button', { name: 'Start it' }).click()
  await expect(panel.getByText('Report: the 7-day pass is 50,000 yen.').first()).toBeVisible()
  expect(hosts(world)).toEqual({ chat: ['api.deepseek.com'], lookUp: ['api.openai.com'] })
})

test.describe('set back to Same as above', () => {
  test.use({
    seed: { ...ONBOARDED, apiKeys: { ...(ONBOARDED.apiKeys as object), openai: plain('sk-openai-smoke-0000') }, bestModel: { baseUrl: 'https://api.openai.com/v1', apiFormat: 'auto', model: 'gpt-5' } }
  })

  test('every request goes to the usual one', { tag: ['@step-1022'] }, async ({ otty, world }) => {
    const panel = await otty.openPanel()
    await otty.settings(panel, 'Connection')
    await panel.getByRole('button', { name: /Best model/ }).click()
    await panel.getByRole('button', { name: 'Same as above' }).click()
    await expect(panel.getByRole('button', { name: /Best model/ })).toContainText('Same as above')

    script(world)
    await otty.go(panel, 'Chat')
    await otty.ask(panel, QUESTION)
    await panel.getByRole('button', { name: 'Start it' }).click()
    await expect(panel.getByText('Report: the 7-day pass is 50,000 yen.').first()).toBeVisible()
    expect(hosts(world)).toEqual({ chat: ['api.deepseek.com'], lookUp: ['api.deepseek.com'] })
  })
})
