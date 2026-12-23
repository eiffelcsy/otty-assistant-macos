import { expect, test, type Page } from '@playwright/test'

// Every view and scene the UI preview has (tools/ui-preview/mock.ts), in both colour schemes.
const SCENES: Record<string, string[]> = {
  panel: ['chat', 'compose', 'empty', 'tray', 'settings', 'provider', 'page', 'proofread', 'memory', 'memories', 'tone', 'tone-menu', 'notebook-writing', 'phrasebook', 'phrasebook-practice', 'phrasebook-done', 'phrasebook-compact', 'math', 'code', 'drawing', 'chart', 'worked', 'cap', 'files', 'steps', 'steps-guide', 'steps-snip', 'steps-knowhow', 'steps-kept', 'joined', 'card-window', 'steps-replanned', 'logbook', 'logbook-wait', 'logbook-next', 'logbook-sent', 'logbook-changed', 'logbook-noted', 'logbook-empty', 'logbook-running', 'logbook-paused', 'logbook-entry', 'logbook-search', 'logbook-none', 'logbook-why', 'memory-why', 'rewind-day', 'rewind-done', 'history', 'history-meaning', 'recalled', 'find', 'onboarding-hello', 'onboarding-words', 'onboarding-key', 'onboarding-key-found', 'onboarding-key-error', 'onboarding-permission', 'onboarding-practice', 'onboarding-done', 'onboarding-hello-wide', 'onboarding-words-wide', 'onboarding-key-wide', 'onboarding-key-found-wide', 'onboarding-key-error-wide', 'onboarding-permission-wide', 'onboarding-practice-wide', 'onboarding-done-wide', 'settings-you', 'settings-care', 'home-ready', 'home-ready-changed', 'settings-keys', 'settings-privacy', 'settings-usage', 'settings-conn', 'settings-best', 'settings-best-local', 'settings-help', 'settings-feedback', 'settings-find', 'settings-retention', 'settings-backup', 'settings-restore', 'settings-broken', 'settings-recording', 'connections', 'connections-add', 'connections-mcp', 'connections-off', 'connection-writes', 'card-event', 'card-move', 'card-draft', 'card-draft-unusual', 'connect-card', 'confirm-read', 'confirm-always', 'confirm-open', 'confirm-search', 'confirm-reminder', 'confirm-unusual', 'settings-folders', 'card-files', 'card-files-write', 'card-folder-pick', 'receipts', 'rewind', 'noted', 'thinking', 'stopped', 'failed-key', 'failed-long', 'near', 'typography', 'paused', 'frame-menu', 'frame-pushed', 'frame-rail', 'frame-medium', 'frame-wide', 'frame-min', 'home', 'home-quiet', 'home-first', 'home-morning', 'home-running', 'home-paused', 'home-due', 'home-due-failed', 'calendar', 'calendar-list', 'calendar-empty', 'calendar-edit', 'calendar-note', 'calendar-loading', 'calendar-loading-list', 'confirm-event', 'pouch', 'pouch-list', 'pouch-empty', 'pouch-card', 'pouch-search', 'pouch-kinds', 'pouch-filter', 'pouch-refresh', 'work-running', 'work-deep', 'report-checked', 'answer-mismatch', 'work-waiting', 'work-done', 'work-strip', 'work-strip-waiting', 'doc-card', 'doc', 'doc-changes', 'doc-compact', 'doc-ask', 'doc-empty', 'doc-versions', 'doc-made', 'picture-made', 'picture-making', 'picture-setup', 'poster', 'poster-story', 'settings-pictures', 'deck', 'deck-compact', 'deck-changes', 'deck-ask', 'deck-narrow', 'sheet', 'sheet-compact', 'sheet-formula', 'sheet-changes', 'sheet-errors', 'sheet-askplans', 'plans-empty', 'plans-compact', 'goal', 'goal-behind', 'recipe', 'recipe-paused', 'card-recipe', 'card-goal', 'home-goals', 'home-brief', 'den', 'den-compact', 'den-roomy', 'den-night', 'den-story', 'den-new', 'den-promisesteach-card', 'teach-review', 'routine', 'feature-card', 'feature', 'feature-compact', 'feature-broken', 'features-settings', 'home-feature'],
  quick: ['chat', 'compose', 'page', 'tray', 'proofread', 'steps'],
  point: ['steps-numbers'],
  pickup: ['reading', 'nowords', 'failed'],
  viewer: ['picture', 'slides', 'doc', 'deck-present'],
  // D-87, Spec 14 Part 4: the pool's speech box.
  say: ['say', 'say-unusual', 'say-several', 'say-line', 'say-pick', 'say-why', 'teach-watching', 'say-care'],
  // Spec 13, Part 5: the pool (asleep is left out: the mock can't start Otty asleep without a change to the app).
  bubble: ['pool', 'pool-working', 'pool-waiting', 'pool-answer', 'pool-paused', 'pool-night']
}

/** Scenes with Chinese text, which each macOS draws a little differently (about 0.7% of the picture). A moved card is
 * still well over this. */
const CHINESE = new Set(['panel chat', 'panel find', 'panel work-strip', 'panel work-strip-waiting', 'panel work-deep', 'panel report-checked', 'panel answer-mismatch'])

/**
 * The page's media features, all pinned: the scheme under test, reduced motion, and the Mac's accessibility settings
 * off. CI's Mac reports Reduce transparency or Increase contrast on, which drew every cove scene solid. Playwright's
 * `emulateMedia` can't set transparency, so this goes through the DevTools protocol, which replaces every feature.
 */
async function media(page: Page, scheme: 'light' | 'dark'): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: scheme },
      { name: 'prefers-reduced-motion', value: 'reduce' },
      { name: 'prefers-reduced-transparency', value: 'no-preference' },
      { name: 'prefers-contrast', value: 'no-preference' }
    ]
  })
}

/** The mock's sample chats are dated from now, so the clock is fixed for "2 hours ago" to stay the same. */
const NOW = new Date('2026-11-17T10:00:00+08:00')

/** What a Pouch scene ends on: until it's there, there's nothing to wait for the drawings of. */
const LATE: Record<string, string> = { pouch: '.stone', 'pouch-list': '.stone', 'pouch-card': '.pouch-card', 'pouch-search': '.pouch-ok', 'pouch-kinds': '.stone', 'pouch-filter': '.pouch-kind .menu', 'pouch-refresh': '.pouch-card__versions', 'steps-kept': '.pouch-card' }

/** Drawings on screen that haven't appeared yet. Mermaid is large, so on a busy runner they come well after the rest; a
 * stone further down is only drawn once it's scrolled to, so it doesn't count. */
const undrawn = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const waiting = [...document.querySelectorAll('.stone__pic:empty, .pouch-card__pic:empty, .drawing-card__wait')]
    const seen = waiting.map((el) => new Promise<boolean>((done) => new IntersectionObserver(([e]) => done(e.isIntersecting)).observe(el)))
    return (await Promise.all(seen)).filter(Boolean).length
  })

for (const scheme of ['light', 'dark'] as const) {
  for (const [view, scenes] of Object.entries(SCENES)) {
    for (const scene of scenes) {
      test(`${view} ${scene} ${scheme}`, async ({ page }) => {
        const scrolled = () => page.evaluate(() => [...document.querySelectorAll('*')].map((e) => e.scrollTop).join())
        await media(page, scheme)
        await page.clock.setFixedTime(NOW)
        // The frame's wide scenes, and the screens drawn in a 900 window (the calendar's week, the Pouch's wall), need room for the
        // window itself (D-64), or the screenshot crops it.
        if (scene.startsWith('frame-') || /^onboarding-.*-wide$/.test(scene) || (/^(den|calendar|pouch|deck(?!-present)|doc-?(changes|compact|ask|empty|versions)?$|sheet(-(formula|changes|errors|ask))?$|steps-kept|plans|teach-review|goal$|recipe$|feature$|feature-broken|home-feature)/.test(scene) && !scene.endsWith('-list') && scene !== 'plans-compact')) await page.setViewportSize({ width: 1340, height: 800 })
        await page.goto(`/?view=${view}&scene=${scene}`)
        // The mock plays its events over the first few hundred ms; drawings render lazily after that, and the chat
        // glides to its last message at its own pace.
        await page.waitForLoadState('networkidle')
        await page.waitForTimeout(800)
        if (LATE[scene]) await page.locator(LATE[scene]).first().waitFor()
        await expect.poll(() => undrawn(page), { timeout: 15_000 }).toBe(0)
        let last = ''
        await expect.poll(async () => last === (last = await scrolled()), { intervals: [250], timeout: 5_000 }).toBe(true)
        // Every control says what it is to VoiceOver.
        for (const role of ['button', 'link', 'textbox', 'checkbox', 'switch', 'combobox'] as const) await expect.soft(page.getByRole(role, { name: /^$/ })).toHaveCount(0)
        await expect(page).toHaveScreenshot(`${view}-${scene}-${scheme}.png`, CHINESE.has(`${view} ${scene}`) ? { maxDiffPixelRatio: 0.01 } : {})
      })
    }
  }
}

// D-74 (Spec 07): the cove, full bleed, at the floating, medium and roomy widths, for each painting in light mode and
// the night in dark (`&time=` pins the painting), then Home scrolled past its greeting.
const COVE_SIZES: [w: number, h: number, state: string][] = [
  [420, 640, ''],
  [980, 660, '&state=roomy'],
  [1280, 800, '&state=roomy']
]
const COVE_TIMES: [time: string, scheme: 'light' | 'dark'][] = [
  ['dawn', 'light'],
  ['day', 'light'],
  ['golden', 'light'],
  ['night', 'light'],
  ['night', 'dark']
]
for (const scene of ['home', 'empty', 'home-scrolled']) {
  for (const [w, h, state] of scene === 'home-scrolled' ? COVE_SIZES.slice(1, 2) : COVE_SIZES) {
    for (const [time, scheme] of scene === 'home-scrolled' ? COVE_TIMES.slice(1, 2) : COVE_TIMES) {
      test(`cove ${scene} ${w} ${time} ${scheme}`, async ({ page }) => {
        await media(page, scheme)
        await page.clock.setFixedTime(NOW)
        await page.setViewportSize({ width: Math.max(w + 60, 480), height: h + 60 })
        await page.goto(`/?view=panel&scene=${scene === 'home-scrolled' ? 'home' : scene}&w=${w}&h=${h}${state}&time=${time}`)
        await page.waitForLoadState('networkidle')
        await page.waitForTimeout(800)
        if (scene === 'home-scrolled') await page.locator('.home').evaluate((el) => el.scrollTo(0, el.scrollHeight))
        await page.waitForTimeout(300)
        await expect(page).toHaveScreenshot(`cove-${scene}-${w}-${time}-${scheme}.png`)
      })
    }
  }
}
