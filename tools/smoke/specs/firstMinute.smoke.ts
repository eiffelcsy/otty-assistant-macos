// The first minute (FIRST_RUN): onboarding asks for one permission and has the person try the hotkey on Otty's own
// sentence; Screen Recording is asked at the first snip instead.
import { expect, ONBOARDED, test } from '../fixtures'

test.describe('onboarding', () => {
  test.use({ seed: { ...ONBOARDED, onboarded: false } })

  test('the practice card: highlight the sentence, press the hotkey, and Otty answers at the pointer', { tag: ['@step-223'] }, async ({ otty, world }) => {
    world.backgroundReply = 'Hi there, friend'
    world.reply(/thermoregulation/, { say: 'Otters stay warm with thick fur that traps air.' })
    const panel = await otty.view('panel')
    await panel.getByRole('button', { name: 'Let’s get started' }).click()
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
    await expect(panel.getByText('That’s it. It works the same in any app.')).toBeVisible()
    // Roaming is introduced before it starts, and can be turned down (D-95).
    await panel.getByLabel('Let Otty swim around your screen').uncheck()
    await panel.getByRole('button', { name: 'Let’s go!' }).click()
    await expect(panel.getByText('Try it once')).toBeHidden()
    expect(await panel.evaluate(async () => (await window.otty.getSettings()).petMode)).toBe('pool')
  })
})

test('a snip without Screen Recording asks first, before the crosshair', { tag: ['@step-224'] }, async ({ otty }) => {
  await otty.mac({ screen: false })
  await otty.press('Alt+Shift+Space')
  const panel = await otty.view('panel')
  await expect(panel.getByText('Let Otty see your snips')).toBeVisible()
  await expect(panel.getByText('Otty can only see your wallpaper')).toBeHidden()
})
