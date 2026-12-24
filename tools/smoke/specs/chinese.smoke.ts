// The app in Traditional Chinese (ROADMAP 5.5, D-125): picked in Settings, followed at once, kept after a restart.
import { expect, ONBOARDED, test } from '../fixtures'

test('picking 繁體中文 redraws the open window and it stays after a restart', { tag: ['@step-1271'] }, async ({ otty }) => {
  let panel = await otty.openPanel()
  await otty.settings(panel, 'You & Otty')
  await panel.getByRole('combobox', { name: 'Otty’s language' }).selectOption('zh-Hant')
  // Settings, the header and the way back, with no reload asked of the user.
  await expect(panel.getByRole('textbox', { name: '尋找設定' }).or(panel.getByRole('button', { name: '所有設定' }))).toBeVisible()
  await panel.keyboard.press('Meta+2')
  await expect(panel.getByPlaceholder('有甚麼想問 Otty…')).toBeVisible()
  await expect(panel.getByRole('button', { name: '截取部分螢幕' })).toBeVisible()

  await otty.relaunch()
  panel = await otty.openPanel()
  await expect(panel.getByPlaceholder('有甚麼想問 Otty…')).toBeVisible()
})

test.describe('in Chinese', () => {
  test.use({ seed: { ...ONBOARDED, uiLanguage: 'zh-Hant' } })

  test('a wrong key and a chat too long say so in Chinese', { tag: ['@step-1272'] }, async ({ otty, world }) => {
    world.reply('Hello there', { status: 401, error: 'invalid api key' })
    world.reply('A very long one', { status: 400, error: "This model's maximum context length is 131072 tokens." })
    const panel = await otty.openPanel()
    await otty.ask(panel, 'Hello there')
    await expect(panel.getByText('Otty 的金鑰似乎不對。請到「設定」檢查。')).toBeVisible()
    await expect(panel.getByRole('button', { name: '打開設定' })).toBeVisible()
    await otty.ask(panel, 'A very long one')
    await expect(panel.getByRole('button', { name: '開新對話' })).toBeVisible()
  })
})
