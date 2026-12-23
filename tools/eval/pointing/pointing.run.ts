import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

// How often a model's box lands on the control: the centre of its answer inside the case's box, with the app's own
// prompt and checks. OTTY_EVAL_KEY, OTTY_EVAL_BASE_URL and OTTY_EVAL_MODEL as for `npm run eval`;
// OTTY_POINTING_CASES for a folder of your own cases.
const key = process.env.OTTY_EVAL_KEY

vi.mock('../../../src/core/settings', () => ({
  isDev: () => true,
  getApiKey: () => process.env.OTTY_EVAL_KEY ?? null,
  getStored: () => ({ baseUrl: process.env.OTTY_EVAL_BASE_URL ?? 'https://api.deepseek.com', model: process.env.OTTY_EVAL_MODEL ?? 'deepseek-flash', apiFormat: 'auto', thinking: false })
}))

interface Case {
  png: string
  label: string
  box: { x: number; y: number; w: number; h: number }
}

describe.skipIf(!key)('pointing from a picture', () => {
  it('counts the hits', async () => {
    const { activeProvider } = await import('../../../src/core/providers')
    const { picturePrompt, pictureBox } = await import('../../../src/core/showMe')
    const dir = resolve(process.env.OTTY_POINTING_CASES ?? 'tools/eval/pointing/cases')
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'))
    let hits = 0
    for (const file of files) {
      const c = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Case
      const url = `data:image/png;base64,${readFileSync(join(dir, c.png)).toString('base64')}`
      const reply = await activeProvider({ kind: 'check', what: 'a pointing case' }).complete({
        messages: [{ role: 'user', content: [{ type: 'text', text: picturePrompt(c.label) }, { type: 'image_url', image_url: { url } }] }],
        maxTokens: 120,
        reasoning: 'least'
      })
      // A window one unit wide and high, so the box comes back as fractions.
      const got = pictureBox(reply.text, { x: 0, y: 0, width: 1, height: 1 })
      const x = got ? got.x + got.width / 2 : -1
      const y = got ? got.y + got.height / 2 : -1
      const hit = x >= c.box.x && x <= c.box.x + c.box.w && y >= c.box.y && y <= c.box.y + c.box.h
      if (hit) hits++
      console.log(`${hit ? 'hit ' : 'MISS'}  ${file}`)
    }
    console.log(`${hits} of ${files.length}`)
    expect(files.length).toBeGreaterThan(0)
  })
})
