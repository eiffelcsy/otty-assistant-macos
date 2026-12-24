// Show me (D-94): a step names its control, Otty's helper finds it, and the paw points at it over the real app. The
// fake Mac answers for the helper; nothing is clicked or typed, and no osascript runs.
import type { Page } from '@playwright/test'
import type { ModelBody } from '../world/server'
import { expect, test, type Otty } from '../fixtures'

const streamed = (words: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(words)
const found = (x: number, y: number, extra: Record<string, unknown> = {}) => JSON.stringify({ found: { x, y, width: 80, height: 24, how: 'ax', ...extra } })

async function cardWith(otty: Otty, question: string, steps: Record<string, unknown>[]): Promise<Page> {
  otty.world.backgroundReply = 'Show me'
  otty.world.reply(streamed(question), { calls: [{ name: 'show_steps', args: { title: 'Do it', steps } }] }, { say: 'Here you go.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, question)
  return panel
}

/** The paw's window: shown or not, and whether it took the focus (it never may). */
const pointWindow = (otty: Otty) =>
  otty.app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=point'))
    return w ? { visible: w.isVisible(), focused: w.isFocused() } : null
  })

const helperCalls = async (otty: Otty) => (await otty.snapshot()).calls.filter((c) => c.kind === 'hands')

test('Show me points the paw at the step’s control, and nothing is pressed', { tag: ['@step-228'] }, async ({ otty }) => {
  await otty.mac({ hands: [found(400, 300)] })
  const panel = await cardWith(otty, 'how do I turn on night shift', [
    { text: 'Open Displays in System Settings', action: { kind: 'open', target: 'x-apple.systempreferences:com.apple.Displays-Settings.extension' } },
    { text: 'Turn on Night Shift', target: { label: 'Night Shift', role: 'switch', app: 'System Settings' } }
  ])
  // Only the step with a target offers it.
  await expect(panel.getByRole('button', { name: 'Show me' })).toHaveCount(1)
  await panel.getByRole('button', { name: 'Show me' }).click()
  const point = await otty.view('point')
  // Otty says the step beside the painted paw.
  await expect(point.getByRole('status')).toHaveText('Turn on Night Shift')
  await expect(point.locator('img.point__paw')).toBeVisible()
  expect(await pointWindow(otty)).toEqual({ visible: true, focused: false })
  const [call] = await helperCalls(otty)
  expect(call.detail[0]).toBe('locate')
  expect(JSON.parse(call.detail[1])).toMatchObject({ label: 'Night Shift', role: 'switch', app: 'System Settings' })
  expect((await otty.snapshot()).calls.filter((c) => c.kind === 'osascript')).toEqual([])
})

test('a menu path: the paw points at the menu to open, then at the item with its own shortcut', { tag: ['@step-229'] }, async ({ otty }) => {
  await otty.mac({ hands: [found(104, 0, { how: 'menu', level: 0 }), found(110, 40, { how: 'menu', level: 1, shortcut: '⌘E' })] })
  const panel = await cardWith(otty, 'how do I export this as a pdf', [{ text: 'Choose File › Export…', target: { label: 'Export…', role: 'menu item', menu: ['File', 'Export…'] } }])
  await panel.getByRole('button', { name: 'Show me' }).click()
  const point = await otty.view('point')
  await expect(point.getByRole('status')).toHaveText('Choose File › Export…⌘E')
  // The second call waited for the user to open level 0.
  const calls = await helperCalls(otty)
  expect(JSON.parse(calls[1].detail[1])).toMatchObject({ wait: 0 })
})

test('nothing to point at: the step says why and where it might be, and no paw shows', { tag: ['@step-230'] }, async ({ otty }) => {
  await otty.mac({ hands: ['{"found":null,"why":"not-found"}'] })
  const panel = await cardWith(otty, 'how do I export it', [{ text: 'Choose File › Export…', target: { label: 'Export…', menu: ['File', 'Export…'] } }])
  await panel.getByRole('button', { name: 'Show me' }).click()
  await expect(panel.getByText('I can’t spot “Export…” on your screen. It may be in the File menu.')).toBeVisible()
  expect((await pointWindow(otty))?.visible ?? false).toBe(false)
})

test('a control that can’t be taken back is ringed with a warning', { tag: ['@step-228'] }, async ({ otty }) => {
  await otty.mac({ hands: [found(50, 0, { how: 'menu', level: 1 })] })
  const panel = await cardWith(otty, 'how do I empty the trash', [{ text: 'Choose Finder › Empty Trash…', target: { label: 'Empty Trash…', menu: ['Finder', 'Empty Trash…'] } }])
  await panel.getByRole('button', { name: 'Show me' }).click()
  const point = await otty.view('point')
  await expect(point.getByRole('status')).toHaveText('Careful: Choose Finder › Empty Trash…')
})

test('Esc puts the paw away, and gives Esc back to the app in front', { tag: ['@step-231'] }, async ({ otty }) => {
  await otty.mac({ hands: [found(400, 300)] })
  const panel = await cardWith(otty, 'how do I turn on night shift', [{ text: 'Turn on Night Shift', target: { label: 'Night Shift', role: 'switch' } }])
  await panel.getByRole('button', { name: 'Show me' }).click()
  const point = await otty.view('point')
  await expect(point.getByRole('status')).toHaveText('Turn on Night Shift')
  await otty.press('Escape')
  // The paw ebbs away, then the window hides.
  await expect(point.locator('.point--leaving')).toHaveCount(1)
  await expect.poll(async () => (await pointWindow(otty))?.visible).toBe(false)
  expect((await otty.snapshot()).shortcuts).not.toContain('Escape')
})

test('an app that doesn’t name its controls: Otty reads the words in its window on this Mac, and warns by what they say', { tag: ['@step-232'] }, async ({ otty }) => {
  const panel = await cardWith(otty, 'how do I clear it', [{ text: 'Press Reset', target: { label: 'Reset', role: 'button' } }])
  // The window's picture: 800 × 600 points, with one button's words in it. The real helper reads it.
  const snip = await panel.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 1200
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#000'
    g.font = '48px Helvetica, sans-serif'
    g.fillText('Reset everything', 800, 640)
    return c.toDataURL('image/png')
  })
  await otty.mac({ snip, hands: ['{"found":null,"why":"not-found","window":{"id":7,"x":0,"y":0,"width":800,"height":600}}'] })
  await panel.getByRole('button', { name: 'Show me' }).click()
  const point = await otty.view('point')
  // The first read after installing loads Apple's text models.
  await expect(point.getByRole('status')).toHaveText('Careful: Press Reset', { timeout: 90_000 })
  const ring = (await point.locator('.point__ring').boundingBox())!
  expect(Math.abs(ring.x - 400)).toBeLessThan(20)
  expect(Math.abs(ring.y - 300)).toBeLessThan(20)

  // Without Screen Recording there's no picture to read, so the step says it can't be found.
  await otty.press('Escape')
  await otty.mac({ screen: false })
  await panel.getByRole('button', { name: 'Show me' }).click()
  await expect(panel.getByText('I can’t spot “Reset” on your screen. It may be on another tab, or further down.')).toBeVisible()
})

test('Press it for me presses the control the paw is on, once, asks twice when it can’t be taken back, and the Logbook says so', { tag: ['@step-233'] }, async ({ otty }) => {
  const control = { name: 'Night Shift', role: 'AXCheckBox', pid: 77, press: true }
  // After pointing, Otty waits a while for the user to use the control themselves.
  const waited = '{"state":"timeout"}'
  await otty.mac({ hands: [found(400, 300, control), waited, '{"pressed":true}', found(400, 300, { ...control, name: 'Reset all settings' }), waited, '{"pressed":false,"why":"changed"}'] })
  const panel = await cardWith(otty, 'how do I turn on night shift', [
    { text: 'Turn on Night Shift', target: { label: 'Night Shift', role: 'switch' } },
    { text: 'Press Reset', target: { label: 'Reset' } }
  ])
  const press = panel.getByRole('button', { name: 'Press it for me' })
  await expect(press).toHaveCount(0)
  await panel.getByRole('button', { name: 'Show me' }).first().click()
  await press.click()
  await expect(panel.getByText('Otty pressed “Night Shift”.')).toBeVisible()
  await expect(panel.getByRole('checkbox', { name: 'Step 1: done' })).toBeVisible()
  const calls = await helperCalls(otty)
  expect(calls.map((c) => c.detail[0])).toEqual(['locate', 'watch', 'press'])
  // The very control the paw was on: its app, its words and its kind.
  expect(JSON.parse(calls[2].detail[1])).toMatchObject({ pid: 77, was: { name: 'Night Shift', role: 'AXCheckBox' } })

  // A control that can't be taken back asks again, and one that changed isn't pressed.
  await panel.getByRole('button', { name: 'Show me' }).click()
  await press.click()
  expect((await helperCalls(otty)).filter((c) => c.detail[0] === 'press')).toHaveLength(1)
  await panel.getByRole('button', { name: 'Sure? Press it' }).click()
  await expect(panel.getByText(/That button changed since Otty pointed at it/)).toBeVisible()
  await expect(panel.getByRole('checkbox', { name: 'Step 2: not done' })).toBeVisible()

  await otty.go(panel, 'Logbook')
  await expect(panel.getByText(/Pressed “Night Shift”/).first()).toBeVisible()
})

test('Guide me: the paw goes from step to step as each is done, a step with nowhere to point waits for the user, and Stop ends it', { tag: ['@step-238'] }, async ({ otty }) => {
  const done = '{"state":"done"}'
  // One answer per call: find and watch the first step, find the second, whose watch then says nothing it knows.
  await otty.mac({ hands: [found(400, 300, { name: 'Displays', role: 'AXButton', pid: 4242 }), done, found(500, 340, { name: 'Night Shift…', role: 'AXButton', pid: 4242 })] })
  const panel = await cardWith(otty, 'how do I turn on night shift', [
    { text: 'Click Displays', target: { label: 'Displays', role: 'button' } },
    { text: 'Click Night Shift…', target: { label: 'Night Shift…', role: 'button' } },
    { text: 'Pick a schedule you like' }
  ])
  await panel.getByRole('button', { name: 'Guide me' }).click()
  const point = await otty.view('point')
  await expect(panel.getByRole('checkbox', { name: 'Step 1: done' })).toBeVisible()
  await expect(point.getByRole('status')).toHaveText('Click Night Shift…')
  await expect(panel.getByText('Otty is guiding you. You do the steps.')).toBeVisible()
  const watched = (await helperCalls(otty)).filter((c) => c.detail[0] === 'watch')
  expect(JSON.parse(watched[0].detail[1])).toMatchObject({ pid: 4242, was: { name: 'Displays', role: 'AXButton', x: 400, y: 300 } })
  // Otty never presses while it guides.
  expect((await helperCalls(otty)).some((c) => c.detail[0] === 'press')).toBe(false)

  await panel.getByRole('checkbox', { name: 'Step 2: not done' }).click()
  await expect.poll(async () => (await pointWindow(otty))?.visible).toBe(false)
  await expect(panel.getByText('Otty is guiding you. You do the steps.')).toBeVisible()
  await panel.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(panel.getByText('Otty is guiding you. You do the steps.')).toHaveCount(0)
})

test('Otty’s own window moves aside when it covers the control', { tag: ['@step-238'] }, async ({ otty }) => {
  const panel = await cardWith(otty, 'how do I turn on night shift', [{ text: 'Turn on Night Shift', target: { label: 'Night Shift', role: 'switch' } }])
  const bounds = () => otty.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=panel'))!.getBounds())
  const was = await bounds()
  const at = { x: was.x + 60, y: was.y + 60 }
  await otty.mac({ hands: [found(at.x, at.y)] })
  await panel.getByRole('button', { name: 'Show me' }).click()
  await otty.view('point')
  await expect.poll(async () => {
    const b = await bounds()
    return at.x + 80 <= b.x || at.x >= b.x + b.width
  }).toBe(true)
})
