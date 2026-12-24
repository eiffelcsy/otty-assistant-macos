import { describe, expect, it, vi } from 'vitest'
import { walkNodes, type Node } from '../../src/shared/features/kit'

// D-55: can the real model build a feature that passes Otty's own checks? `npm run eval -- features`, with the same
// OTTY_EVAL_KEY, OTTY_EVAL_BASE_URL and OTTY_EVAL_MODEL as the other cases.

vi.mock('electron', () => ({ clipboard: {}, shell: {}, ClipboardItem: class {}, safeStorage: {}, app: { getPath: () => '' }, nativeImage: {} }))
vi.mock('../../src/core/settings', () => ({
  isDev: () => true,
  getApiKey: () => process.env.OTTY_EVAL_KEY ?? null,
  getStored: () => ({ baseUrl: process.env.OTTY_EVAL_BASE_URL ?? 'https://api.deepseek.com', model: process.env.OTTY_EVAL_MODEL ?? 'deepseek-flash', apiFormat: 'auto', thinking: false, learn: true }),
  getConnections: () => [],
  saveConnections: () => {},
  keychain: () => ({ available: () => false, lock: (s: string) => s, unlock: (s: string) => s })
}))

const CASES: { name: string; request: string; expects: (parts: Node['type'][], uses: string[]) => boolean }[] = [
  { name: 'pomodoro', request: 'make me a pomodoro timer', expects: (p, uses) => (p.includes('ring') || p.includes('countdown') || p.includes('number') || p.includes('text')) && p.includes('button') && uses.includes('timer') },
  { name: 'habits', request: 'make me a habit tracker', expects: (p) => p.includes('field') || p.includes('button') || p.includes('list') },
  {
    name: 'flashcards',
    request: 'make flashcards from this table:\n| English | French |\n|---|---|\n| otter | loutre |\n| river | rivière |\n| fish | poisson |',
    expects: (p) => p.includes('button') && p.includes('text')
  }
]

describe.skipIf(!process.env.OTTY_EVAL_KEY)('the feature builder', () => {
  it.each(CASES)('$name', async ({ request, expects }) => {
    const { createSealed, runSealed } = await import('../../src/core/sandbox/engine')
    const { setSandboxHost } = await import('../../src/core/sandbox/host')
    const { buildFeature, checkFeature } = await import('../../src/core/features/build')
    const { activeProvider } = await import('../../src/core/providers')
    setSandboxHost({ run: runSealed, create: createSealed })
    let requests = 0
    const model = activeProvider({ kind: 'check', what: 'an eval case' })
    const built = await buildFeature({
      request,
      signal: new AbortController().signal,
      provider: { complete: (r) => model.complete(r), stream: (r, s) => (requests++, model.stream(r, s)) }
    })
    console.log(`${request.split('\n')[0]}: ${built ? `built “${built.manifest.name}”` : 'not built'} in ${requests} requests`)
    expect(built).not.toBeNull()
    const { tree } = await checkFeature(built!.manifest, built!.code)
    expect(expects(walkNodes(tree).map((n) => n.type), built!.manifest.uses), JSON.stringify(tree).slice(0, 600)).toBe(true)
  })
})
