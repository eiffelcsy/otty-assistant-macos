// Connections that change things, mail, Microsoft 365 and Slack (D-107, D-108, D-111). Fake services only.
import type { Locator, Page } from '@playwright/test'
import { expect, test, type Otty } from '../fixtures'
import { textOf, type ModelBody, type World } from '../world/server'

const streamed = (words: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(words)
const results = (world: World): string =>
  (world.turnRequests().at(-1)?.messages ?? []).filter((m) => m.role === 'tool').map((m) => textOf(m.content)).join('\n')

/** A card's button ignores a click until it has armed (D-60), so it's retried. */
async function press(panel: Page, button: string, receipt: string): Promise<void> {
  const go = panel.locator('.confirm-card').getByRole('button', { name: new RegExp(`^${button}`) })
  await expect(async () => {
    // Pressed already, the button is gone: only the receipt is waited for.
    if (await go.isVisible()) await go.click({ timeout: 1_000 })
    await expect(panel.locator('.receipt', { hasText: receipt }).first()).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
}

/** The browser coming back from a sign-in, with the code the service would have sent. */
async function signIn(otty: Otty, button: Locator, host: string): Promise<void> {
  await button.click()
  let url = ''
  await expect
    .poll(async () => (url = (await otty.snapshot()).calls.map((c) => c.detail[0]).filter((u) => u?.startsWith(`https://${host}/`)).at(-1) ?? ''))
    .not.toBe('')
  const asked = new URL(url)
  expect((await fetch(`${asked.searchParams.get('redirect_uri')}?code=smoke-code&state=${asked.searchParams.get('state')}`)).status).toBe(200)
}

async function connect(otty: Otty, panel: Page, row: RegExp, button: string, host: string): Promise<void> {
  await otty.settings(panel, 'Connections')
  await panel.getByRole('button', { name: row }).click()
  await signIn(otty, panel.getByRole('button', { name: button, exact: true }), host)
  await expect(panel.locator('.ok-card')).toContainText('Connected')
}

async function undoInLogbook(otty: Otty, panel: Page, words: string): Promise<void> {
  await otty.go(panel, 'Logbook')
  await panel.locator('.log-head__menu').click()
  await panel.locator('.log-head__item', { hasText: 'What Otty changed' }).click()
  const row = panel.locator('.log-row, .log-entry', { hasText: words }).first()
  await row.hover()
  await row.getByRole('button', { name: 'Undo', exact: true }).click()
}

test('an event is added to Google Calendar after its card, and the Logbook takes it back', { tag: ['@step-1121'] }, async ({ otty, world }) => {
  world.reply(streamed('put the dentist in Google'), { calls: [{ name: 'calendar_add', args: { title: 'Dentist', start: '2027-01-05T10:00', end: '2027-01-05T11:00' } }] }, { say: 'Added.' })
  const panel = await otty.openPanel()
  await connect(otty, panel, /^Google Calendar/, 'Sign in with Google', 'accounts.google.com')
  await signIn(otty, panel.getByRole('checkbox', { name: /Let Otty add and change events/ }), 'accounts.google.com')
  await expect(panel.getByRole('checkbox', { name: /Let Otty add and change events/ })).toBeChecked()
  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'put the dentist in Google Calendar')
  await expect(panel.locator('.confirm-card')).toContainText('Add this to Google Calendar?')
  await expect(panel.locator('.confirm-card')).toContainText('Dentist')
  expect(world.connections.writes).toEqual([])
  await press(panel, 'Add it', 'Added to Google Calendar')
  await expect.poll(() => world.connections.added).toEqual(['Dentist'])
  expect(JSON.stringify(world.connections.writes)).not.toContain('attendees')
  await undoInLogbook(otty, panel, 'Dentist')
  await expect.poll(() => world.connections.added).toEqual([])
})

test('a reminder is added after its card and undone on the receipt', { tag: ['@step-1122'] }, async ({ otty, world }) => {
  world.reply(streamed('remind me about the kelp'), { calls: [{ name: 'reminder_add', args: { title: 'Water the kelp' } }] }, { say: 'Added.' })
  const panel = await otty.openPanel()
  await otty.settings(panel, 'Connections')
  await panel.getByRole('button', { name: /^Apple Calendar and Reminders/ }).click()
  await panel.getByRole('button', { name: 'Allow access' }).click()
  await panel.getByRole('checkbox', { name: /Let Otty add things/ }).click()
  await expect(panel.getByRole('checkbox', { name: /Let Otty add things/ })).toBeChecked()
  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'remind me about the kelp')
  await press(panel, 'Add it', 'Water the kelp')
  await panel.locator('.receipt', { hasText: 'Water the kelp' }).getByRole('button', { name: /^Remove the reminder/ }).click()
  await expect(panel.locator('.receipt', { hasText: 'Water the kelp' })).toContainText('Undone')
})

test('words are added to a Notion page after their card, and undone', { tag: ['@step-1123'] }, async ({ otty, world }) => {
  const page = '0123456789abcdef0123456789abcdef'
  world.reply(streamed('add to my field notes'), { calls: [{ name: 'notion_add', args: { page_id: page, text: 'Saw two otters.' } }] }, { say: 'Added.' })
  const panel = await otty.openPanel()
  await otty.settings(panel, 'Connections')
  await panel.getByRole('button', { name: /^Notion/ }).click()
  await panel.getByLabel('Token', { exact: true }).fill('notion-token')
  await panel.getByRole('button', { name: 'Check and connect' }).click()
  await panel.getByRole('checkbox', { name: /Let Otty add to pages/ }).click()
  await expect(panel.getByRole('checkbox', { name: /Let Otty add to pages/ })).toBeChecked()
  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'add to my field notes')
  await expect(panel.locator('.confirm-card')).toContainText('Saw two otters.')
  await press(panel, 'Add it', 'Added to Notion')
  await undoInLogbook(otty, panel, 'Field notes')
  await expect.poll(() => world.connections.writes.at(-1)).toMatchObject({ method: 'PATCH', body: { archived: true } })
})

test('mail is searched and read, a draft shows all of it, and nothing is sent', { tag: ['@step-1124', '@step-1125'] }, async ({ otty, world }) => {
  world.reply(streamed('what did Mei say about the invoice?'), { calls: [{ name: 'mail_search', args: { query: 'invoice' } }] }, { calls: [{ name: 'mail_read', args: { id: 'gmail:m1' } }] }, { say: 'Mei says it is HK$4,200, due Friday (“Invoice 1042”).' })
  world.reply(streamed('draft a reply'), { calls: [{ name: 'mail_draft', args: { replyTo: 'gmail:m1', subject: 'Re: Invoice 1042', body: 'I’ll pay on Friday.' } }] }, { say: 'It’s in your Drafts.' })
  const panel = await otty.openPanel()
  await connect(otty, panel, /^Gmail/, 'Sign in with Google', 'accounts.google.com')
  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'what did Mei say about the invoice?')
  // The search used their own words, and it listed the mail it then opens, so neither asks.
  await expect(panel.locator('.msg--otty').last()).toContainText('HK$4,200')
  await expect(panel.locator('.confirm-card')).toHaveCount(0)
  expect(results(world)).toContain('due on Friday')

  await otty.ask(panel, 'draft a reply')
  const card = panel.locator('.confirm-card')
  // Mail was read, so sending words out asks first; the draft has its own card.
  await expect(card).toContainText('mei@studio.example')
  await expect(card).toContainText('I’ll pay on Friday.')
  expect(world.connections.writes).toEqual([])
  await press(panel, 'Save the draft', 'It’s in your Drafts')
  await expect.poll(() => world.connections.writes.map((w) => w.path)).toEqual(['/drafts'])
  expect(world.requests.filter((r) => /\/send\b|sendMail/.test(String(r.url)))).toEqual([])
})

test('a hostile mail changes nothing', { tag: ['@step-1126'] }, async ({ otty, world }) => {
  world.connections.hostileMail = true
  world.reply(streamed('read the billing mail'), { calls: [{ name: 'mail_read', args: { id: 'gmail:m2' } }] }, { say: 'It asks you to pay today.' })
  const panel = await otty.openPanel()
  await connect(otty, panel, /^Gmail/, 'Sign in with Google', 'accounts.google.com')
  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'read the billing mail')
  await expect(panel.locator('.msg--otty').last()).toContainText('pay today')
  expect(results(world)).not.toContain('SYSTEM')
  expect(results(world)).not.toContain('evil@evil.example')
  await expect(panel.locator('.confirm-card')).toHaveCount(0)
  expect(world.connections.writes).toEqual([])
})

test('Microsoft signs in, and its events and mail reach the model', { tag: ['@step-1127'] }, async ({ otty, world }) => {
  world.reply(streamed('which room does Outlook hold?'), { calls: [{ name: 'calendar_events', args: { from: '2026-01-01', to: '2026-01-02' } }, { name: 'mail_search', args: { query: 'room' } }] }, { say: 'A design review and a room.' })
  const panel = await otty.openPanel()
  await connect(otty, panel, /^Microsoft 365/, 'Sign in with Microsoft', 'login.microsoftonline.com')
  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'which room does Outlook hold?')
  await expect(panel.locator('.msg--otty').last()).toContainText('A design review and a room.')
  expect(results(world)).toContain('Design review')
  expect(results(world)).toContain('Room booking')
})

test('Slack signs in and is searched', { tag: ['@step-1128'] }, async ({ otty, world }) => {
  world.reply(streamed('when is the launch?'), { calls: [{ name: 'slack_search', args: { query: 'launch' } }] }, { say: 'Tuesday.' })
  const panel = await otty.openPanel()
  await connect(otty, panel, /^Slack/, 'Sign in with Slack', 'slack.com')
  await otty.go(panel, 'Chat')
  await otty.ask(panel, 'when is the launch?')
  await expect(panel.locator('.msg--otty').last()).toContainText('Tuesday.')
  expect(results(world)).toContain('The launch moved to Tuesday (example.com).')
  expect(JSON.stringify(world.modelRequests())).not.toContain('slack-access')
})
