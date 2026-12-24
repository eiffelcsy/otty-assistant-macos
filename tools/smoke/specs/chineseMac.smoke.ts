// Traditional Chinese throughout (D-125, ROADMAP 5.5): a Mac set to it starts Otty in it.
import { expect, test } from '../fixtures'

test.use({ seed: null, languages: 'zh-Hant-HK' })

test('a Mac set to Traditional Chinese starts in Chinese: the first screen, the menu bar menu and the app menu', { tag: ['@step-1273'] }, async ({ otty }) => {
  const panel = await otty.view('panel')
  await expect(panel.getByText('你好，我是 Otty。')).toBeVisible()
  await expect.poll(() => otty.control((c) => c.tray())).toEqual(expect.arrayContaining(['打開對話', '設定…', '結束 Otty']))
  const menus = await otty.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.map((i) => i.label))
  expect(menus).toEqual(expect.arrayContaining(['檔案', '編輯', '顯示方式', '輔助說明']))
})
