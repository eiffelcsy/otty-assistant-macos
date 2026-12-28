#!/usr/bin/env node
// NFR-3: what Otty costs in each state, measured on the release build in out/ under the smoke harness's entry (own
// home, no network, fake Mac). Needs a real GPU-composited window, so it runs on a Mac: `caffeinate -i npm run perf`.
// One core = 100%. Builds nothing: run `npm run build:smoke` first.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { createServer } from 'http'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { judge, parsePs, parseTop, total } from './stats.mjs'

const root = resolve(fileURLToPath(import.meta.url), '../../..')
const entry = join(root, 'out-smoke/smoke.js')
const SETTLE_MS = 5_000
const SAMPLE_MS = Number(process.env.OTTY_PERF_SAMPLE_MS ?? 12_000)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

if (process.platform !== 'darwin') {
  console.log('Skipped: Otty’s CPU is only measured on a Mac.')
  process.exit(0)
}
// A locked or dark screen composites nothing, so every state would pass for the wrong reason.
if (/CGSSessionScreenIsLocked<\/key>\s*<true/.test(execFileSync('ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' }))) {
  console.log('Skipped: the screen is locked. Unlock it and run again.')
  process.exit(0)
}
if (!existsSync(entry)) throw new Error('No smoke build. Run `npm run build:smoke` first.')

const world = createServer((_req, res) => res.writeHead(404).end())
await new Promise((r) => world.listen(0, '127.0.0.1', r))
const home = mkdtempSync(join(tmpdir(), 'otty-perf-'))
writeFileSync(
  join(home, 'settings.json'),
  // Pool mode: the states set the pet themselves, so Otty never wanders off mid-sample.
  JSON.stringify({ onboarded: true, baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', homeLanguage: null, petMode: 'pool', apiKeys: {} })
)
const env = {}
for (const k of ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', '__CF_USER_TEXT_ENCODING']) if (process.env[k]) env[k] = process.env[k]

const app = await electron.launch({
  args: [entry],
  cwd: root,
  env: { ...env, LANG: 'en_US.UTF-8', OTTY_SMOKE_HOME: home, OTTY_SMOKE_WORLD: `http://127.0.0.1:${world.address().port}` }
})

const view = async (name) => {
  for (let i = 0; i < 100; i++) {
    const page = app.windows().find((w) => w.url().includes(`view=${name}`))
    if (page) return page
    await wait(100)
  }
  throw new Error(`no ${name} window`)
}

/** Runs in main: `fn(electron, arg)`. */
const main = (fn, arg) => app.evaluate(fn, arg)
const smoke = (name, ...args) => main((_e, [n, a]) => globalThis.__ottySmoke[n](...a), [name, args])

/** Dresses the pool's window as the pet would be: posture, and for a swim the window moving as the brain moves it. */
const pet = (posture) =>
  main(({ BrowserWindow }, posture) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=bubble'))
    clearInterval(globalThis.__perfSwim)
    const pool = posture === 'in-pool'
    globalThis.__perfHome ??= win.getBounds()
    const home = globalThis.__perfHome
    win.setBounds(pool ? home : { x: home.x - 300, y: home.y - 300, width: 144, height: 112 })
    win.webContents.send('pet:state', { posture, facing: 'right', swimSpeed: posture === 'swimming' ? 60 : 0, turn: 0, roaming: !pool })
    if (posture !== 'swimming') return
    let t = 0
    globalThis.__perfSwim = setInterval(() => win.setPosition(Math.round(home.x - 300 - 120 * Math.sin((t += 0.008))), home.y - 300), 16)
  }, posture)

const sample = () => parsePs(execFileSync('ps', ['-axo', 'pid=,ppid=,cputime='], { encoding: 'utf8' }), app.process().pid)

const results = []
const measure = async (state, shown) => {
  await wait(SETTLE_MS)
  const before = sample()
  const t0 = performance.now()
  await wait(SAMPLE_MS)
  const after = sample()
  const ms = performance.now() - t0
  const footprints = parseTop(execFileSync('top', ['-l', '1', '-stats', 'pid,mem'], { encoding: 'utf8' }))
  const row = { state, shown, ...total(before, after, ms, footprints) }
  results.push(row)
  if (process.env.OTTY_PERF_WHO) {
    const who = execFileSync('ps', ['-o', 'pid=,command=', '-p', [...after.keys()].join(',')], { encoding: 'utf8' }).split('\n')
    for (const line of who.filter(Boolean)) {
      const pid = Number(line.trim().split(' ')[0])
      const used = ((after.get(pid).time - (before.get(pid)?.time ?? 0)) / SAMPLE_MS) * 1000 * 100
      if (used > 0.1) console.log(`    ${used.toFixed(1)}% ${line.match(/--type=\S+(?: --utility-sub-type=\S+)?|[^/ ]+$/)?.[0]}`)
    }
  }
  console.log(`${state.padEnd(22)} ${row.cpu.toFixed(1).padStart(6)}% cpu  ${String(row.memoryMb).padStart(5)} MB`)
}

try {
  await view('bubble')
  await wait(4_000) // the greeting
  await measure('resting in the pool', true)
  await pet('perched')
  await measure('perched', true)
  await pet('swimming')
  await measure('swimming', true)
  await pet('in-pool')

  await smoke('clickTray', 'Open chat')
  const panel = await view('panel')
  await panel.locator('textarea').first().waitFor()
  await panel.keyboard.press('Meta+1')
  await panel.locator('.cove-otty:visible').waitFor()
  await measure('panel open on Home', true)
  // The pool goes the way the user puts it away: hidden behind Otty's back, it would come back as the panel closes.
  await panel.evaluate(() => window.otty.setSetting('showBubble', false))
  await panel.getByRole('button', { name: 'Close' }).click()
  await measure('hidden', false)
  await panel.evaluate(() => window.otty.setSetting('showBubble', true))
  await wait(1_000)
  await smoke('power', 'lock-screen')
  await measure('screen locked', false)
  await smoke('power', 'unlock-screen')
  await smoke('power', 'suspend')
  await measure('asleep', false)
  await smoke('power', 'resume')
} finally {
  await app.close().catch(() => {})
  world.close()
  rmSync(home, { recursive: true, force: true })
}

const out = process.env.OTTY_PERF_OUT ?? join(tmpdir(), 'otty-cpu.json')
writeFileSync(out, JSON.stringify(results, null, 2))
console.log(`Written to ${out}`)
const over = judge(results)
for (const line of over) console.error(`Over budget: ${line}`)
process.exit(over.length ? 1 : 0)
