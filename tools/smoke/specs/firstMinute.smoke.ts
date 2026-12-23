// The first minute (FIRST_RUN): onboarding asks for one permission and has the person try the hotkey on Otty's own
// sentence; Screen Recording is asked at the first snip instead.
import { expect, ONBOARDED, test } from '../fixtures'

test.describe('onboarding', () => {
  test.use({ seed: { ...ONBOARDED, onboarded: false } })

  test('the practice card: highlight the sentence, press the hotkey, and Otty answers at the pointer', { tag: ['@step-223'] }, async ({ otty, world }) => {
    world.backgroundReply = 'Hi there, friend'
    world.reply(/thermoregulation/, { say: 'Otters stay warm with thick fur that traps air.' })
    const panel = await otty.view('panel')
    await panel.getByRole('button', { name: 'Show me' }).click()
    await panel.getByRole('button', { name: 'Skip' }).click()
    await panel.getByRole('button', { name: 'Save & test' }).click()
    await panel.getByRole('button', { name: 'Next' }).click()
    await expect(panel.getByText('One quick permission')).toBeVisible()
    await expect(panel.getByText('Screen Recording', { exact: true })).toBeHidden()
    await panel.getByRole('button', { name: 'Next' }).click()

    // Not highlighted yet: a nudge, and nothing opens.
    await expect(panel.getByText('Try it once')).toBeVisible()
    await otty.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=panel'))?.focus())
    await otty.press('Alt+Space')
    await expect(panel.getByText('Highlight the sentence first')).toBeVisible()

    await panel.locator('.practice').selectText()
    await otty.press('Alt+Space')
    const quick = await otty.view('quick')
    await expect(quick.getByText(/thermoregulation/).first()).toBeVisible()
    await expect(panel.getByText(/^Now press ↵ in the little window/)).toBeVisible()
    await quick.keyboard.press('Enter')
    await expect(quick.getByText('Otters stay warm')).toBeVisible()
    await expect(panel.getByText('It works in any app.', { exact: true })).toBeVisible()
    // Roaming is introduced before it starts, and can be turned down (D-95).
    await panel.getByLabel('Let Otty swim around your screen').uncheck()
    await panel.getByRole('button', { name: 'Let’s go!' }).click()
    await expect(panel.getByText('Try it once')).toBeHidden()
    expect(await panel.evaluate(async () => (await window.otty.getSettings()).petMode)).toBe('pool')
    await expect(panel.getByText('Try it on something you’re reading.')).toBeVisible()
  })
})

test.describe('the first run of a new person', () => {
  // No key and nothing chosen.
  test.use({ seed: { onboarded: false } })
  const KEY = 'sk-0123456789abcdef0123456789abcdef'

  test('reaches the first answer with only what is on screen', { tag: ['@step-1261'] }, async ({ otty, world }) => {
    world.backgroundReply = 'Hi there, friend'
    world.reply(/thermoregulation/, { say: 'Otters stay warm with thick fur that traps air.' })
    await otty.mac({ ocr: ['Otter Week'] })
    const panel = await otty.view('panel')
    await panel.getByRole('button', { name: 'Show me' }).click()
    // Words from a picture before anything is asked of them: nothing to choose, no key.
    await expect(panel.getByRole('radio')).toHaveCount(0)
    await panel.getByRole('button', { name: 'Pick up its words' }).click()
    const pickup = await otty.view('pickup')
    await expect(pickup.getByText('Otter Week')).toBeAttached()
    await pickup.getByRole('button', { name: 'Copy all' }).click()
    await expect(pickup.getByText('Copied')).toBeVisible()
    await pickup.getByRole('button', { name: 'Close' }).click()
    await panel.getByRole('button', { name: 'Next' }).click()
    await panel.getByLabel('Your key').fill(KEY)
    await panel.getByRole('button', { name: 'Save & test' }).click()
    await expect(panel.getByText('Connected.')).toBeVisible()
    await panel.getByRole('button', { name: 'Next' }).click()
    await panel.getByRole('button', { name: 'Next' }).click()
    await panel.locator('.practice').selectText()
    await otty.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=panel'))?.focus())
    await otty.press('Alt+Space')
    const quick = await otty.view('quick')
    await expect(quick.getByText(/thermoregulation/).first()).toBeVisible()
    await quick.keyboard.press('Enter')
    await expect(quick.getByText('Otters stay warm')).toBeVisible()
    await expect(panel.getByText('It works in any app.', { exact: true })).toBeVisible()
  })

  test('offers the copied key on the way back', { tag: ['@step-1262'] }, async ({ otty, world }) => {
    world.backgroundReply = 'Hi there, friend'
    const panel = await otty.view('panel')
    await panel.getByRole('button', { name: 'Show me' }).click()
    await panel.getByRole('button', { name: 'Skip' }).click()
    await expect(panel.getByRole('button', { name: 'Paste the key you copied' })).toBeHidden()
    // Copied on the service's page, then back to Otty.
    await otty.app.evaluate(({ clipboard }, key) => clipboard.writeText(key), KEY)
    await panel.evaluate(() => window.dispatchEvent(new Event('focus')))
    await panel.getByRole('button', { name: 'Paste the key you copied' }).click()
    await expect(panel.getByText('Connected.')).toBeVisible()
    expect(world.requests.some((r) => r.authorization === `Bearer ${KEY}`)).toBe(true)
  })

  test('Later on each step still ends at a working Home', { tag: ['@step-1263'] }, async ({ otty }) => {
    await otty.mac({ accessibility: false })
    const panel = await otty.view('panel')
    await panel.getByRole('button', { name: 'Show me' }).click()
    await panel.getByRole('button', { name: 'Skip' }).click()
    await panel.getByRole('button', { name: 'Later' }).click()
    await panel.getByRole('button', { name: 'Later' }).click()
    await expect(panel.locator('.home__column')).toBeVisible()
    expect(await panel.evaluate(async () => (await window.otty.getSettings()).onboarded)).toBe(true)
    await otty.go(panel, 'Calendar')
    await expect(panel.locator('.cal-mday, .cal-day, .cal').first()).toBeVisible()
  })

  test('carries on where it stopped after a relaunch', { tag: ['@step-1264'] }, async ({ otty }) => {
    const panel = await otty.view('panel')
    await panel.getByRole('button', { name: 'Show me' }).click()
    await panel.getByRole('button', { name: 'Skip' }).click()
    await expect(panel.getByText('Connect a model')).toBeVisible()
    await otty.relaunch()
    await expect((await otty.view('panel')).getByText('Connect a model')).toBeVisible()
  })
})

test('a snip without Screen Recording asks first, before the crosshair', { tag: ['@step-224'] }, async ({ otty }) => {
  await otty.mac({ screen: false })
  await otty.press('Alt+Shift+Space')
  const panel = await otty.view('panel')
  await expect(panel.getByText('Let Otty see your snips')).toBeVisible()
  await expect(panel.getByText('Otty can only see your wallpaper')).toBeHidden()
})
