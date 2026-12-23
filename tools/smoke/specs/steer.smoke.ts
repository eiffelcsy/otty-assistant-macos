// D-115: what's sent while Otty is answering or guiding joins it, and it can read the window in front after a card.
// The fake Mac answers for Otty's helper.
import type { ModelBody } from '../world/server'
import { expect, test } from '../fixtures'

const streamed = (words: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(words)

test('a correction sent while Otty is answering joins it, and the answer changes course', { tag: ['@step-1191'] }, async ({ otty }) => {
  otty.world.backgroundReply = 'A day out'
  otty.world.reply(streamed('plan my day'), { say: 'A day in Rome.', delayMs: 8000 })
  otty.world.reply(streamed('make it Milan'), { say: 'A day in Milan.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'plan my day')
  await expect.poll(() => otty.world.turnRequests().length).toBe(1)
  await otty.ask(panel, 'make it Milan')
  await expect(panel.getByText('A day in Milan.')).toBeVisible()
  await expect(panel.getByText('Added', { exact: true })).toBeVisible()
  const last = otty.world.turnRequests().at(-1)!
  expect(JSON.stringify(last)).toContain('plan my day')
})

test('a correction during a guide changes the steps still to do', { tag: ['@step-1192'] }, async ({ otty }) => {
  otty.world.backgroundReply = 'Exporting'
  // `{}` for a watch means it can't be watched, so the paw stays put.
  await otty.mac({ hands: ['{"found":{"x":400,"y":300,"width":80,"height":24,"how":"ax"}}', '{}'] })
  const steps = (...text: string[]) => ({ name: 'show_steps', args: { title: 'Export', steps: text.map((s) => ({ text: s, target: { label: s.split(' ').at(-1) } })) } })
  otty.world.reply(streamed('how do I export'), { calls: [steps('Open the File menu', 'Press Save')] }, { say: 'Here you go.' })
  otty.world.reply(streamed('the other window'), { calls: [steps('Switch to the other window')] })
  otty.world.reply(streamed('the other window'), { say: 'Changed.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'how do I export')
  await panel.getByRole('button', { name: 'Guide me' }).click()
  await otty.ask(panel, 'no, the other window')
  await expect(panel.getByText('Switch to the other window')).toBeVisible()
  await expect(panel.getByText('Press Save')).toHaveCount(0)
})

const window = (extra: Record<string, unknown> = {}) => JSON.stringify({ pid: 9, app: 'Safari', bundle: 'com.apple.Safari', title: 'Inbox - Example Mail', ...extra })

test('Otty reads the window in front only after its card, and answers from it', { tag: ['@step-1193'] }, async ({ otty }) => {
  otty.world.backgroundReply = 'Mail'
  await otty.mac({ hands: [window(), window({ text: 'Picnic moved to Sunday.\nYour code is 482913', url: 'https://mail.example.com/inbox' })] })
  otty.world.reply(streamed('what does this say'), { calls: [{ name: 'read_window', args: {} }] }, { say: 'The picnic is on Sunday.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'what does this say')
  await expect(panel.getByText('Read your Safari window?', { exact: true })).toBeVisible()
  // Nothing of the window has been read before the yes.
  expect(JSON.stringify(otty.world.turnRequests())).not.toContain('Picnic')
  await panel.getByRole('button', { name: 'Read it: Inbox - Example Mail' }).click()
  await expect(panel.getByText('The picnic is on Sunday.')).toBeVisible()
  const sent = JSON.stringify(otty.world.turnRequests().at(-1))
  expect(sent).toContain('Picnic moved to Sunday.')
  expect(sent).not.toContain('482913')
  expect(otty.world.requests.filter((r) => r.url.includes('mail.example.com'))).toEqual([])
})

test('a window with a password field is never pictured, and nothing of it is sent', { tag: ['@step-1194'] }, async ({ otty }) => {
  otty.world.backgroundReply = 'Sign in'
  await otty.mac({ hands: [window({ windowId: 7 }), window({ windowId: 7, text: '', secure: true })] })
  otty.world.reply(streamed('help me sign in'), { calls: [{ name: 'read_window', args: {} }] }, { say: 'I couldn’t read it.' })
  const panel = await otty.openPanel()
  await otty.ask(panel, 'help me sign in')
  await panel.getByRole('button', { name: 'Read it: Inbox - Example Mail' }).click()
  await expect(panel.getByText('I couldn’t read it.')).toBeVisible()
  expect(JSON.stringify(otty.world.turnRequests().at(-1))).toContain('Nothing in that window could be read')
})
