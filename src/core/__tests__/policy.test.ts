import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { decide, grantFor, permit, type PolicyRun } from '../policy'
import { JOB_TOOLS, SAFETY } from '../toolSafety'

const NUS = 'https://www.nus.edu.sg/calendar'
const run = (over: Partial<PolicyRun> = {}): PolicyRun => ({ allowed: new Set(Object.keys(SAFETY)), knownUrl: () => false, ...over })
const granted: PolicyRun['granted'] = (tool, host) => tool === 'read_page' && host === 'www.nus.edu.sg'
const both = { private: true, outside: true }

describe('one decision for every tool call', () => {
  it('refuses a tool this work wasn’t given, or that nobody has labelled', () => {
    expect(decide('open_url', run({ allowed: JOB_TOOLS }), NUS)).toBe('refuse')
    expect(decide('mystery', run({ allowed: new Set(['mystery']) }))).toBe('refuse')
  })

  it('asks as the table says', () => {
    for (const [name, s] of Object.entries(SAFETY)) {
      expect(decide(name, run({ taint: { private: true, outside: false } })), name).toBe(s.asks === 'always' || s.asks === 'address' ? 'ask' : 'allow')
      expect(decide(name, run({ taint: both })), name).toBe(s.asks === 'never' ? 'allow' : 'ask')
    }
  })

  it('anything whose change or words can’t be taken back asks, unless it only reads, copies or uses a known address', () => {
    const quiet = Object.entries(SAFETY).filter(([, s]) => s.asks === 'never' && (s.leaves || s.changes === 'lasting')).map(([n]) => n)
    // `delegate` (D-100) sends a job's own words to the same model the job already talks to.
    expect(quiet).toEqual(['copy_to_clipboard', 'delegate'])
  })

  it('reads an address Otty knows, and refuses one the user already said no to, granted or not', () => {
    expect(decide('read_page', run({ knownUrl: () => true, taint: both }), NUS)).toBe('allow')
    expect(decide('read_page', run({ denied: () => true, knownUrl: () => true, granted }), NUS)).toBe('refuse')
  })
})

describe('“Always for this site”', () => {
  it('covers that tool on that site and nothing near it', () => {
    expect(decide('read_page', run({ granted }), NUS)).toBe('allow')
    expect(decide('read_page', run({ granted, allowed: JOB_TOOLS }), NUS)).toBe('allow')
    expect(decide('open_url', run({ granted }), NUS)).toBe('ask')
    for (const url of ['https://nus.edu.sg/', 'https://www.nus.edu.sg.evil.com/', 'https://www.nus.edu.sg@evil.com/', 'https://www.nus.edu.sg:8443/', 'http://www.nus.edu.sg/', 'https://evil.com/?u=https://www.nus.edu.sg/']) {
      expect(decide('read_page', run({ granted }), url), url).toBe('ask')
    }
  })

  it('never counts once private data and outside words have met, because an address can carry words out', () => {
    expect(decide('read_page', run({ granted: () => true, taint: both }), `${NUS}?q=my+secret`)).toBe('ask')
  })

  it('never opens a page in the user’s own browser once a page has been read', () => {
    expect(decide('open_url', run({ granted: () => true, taint: { private: false, outside: false } }), NUS)).toBe('allow')
    expect(decide('open_url', run({ granted: () => true, taint: { private: false, outside: true } }), NUS)).toBe('ask')
  })

  it('is only ever about reading and opening pages, in plain letters', () => {
    expect(grantFor('search_web', NUS)).toBeNull()
    expect(grantFor('create_reminder', undefined)).toBeNull()
    expect(grantFor('read_page', 'https://xn--80ak6aa92e.com/')).toBeNull()
    for (const name of Object.keys(SAFETY)) if (SAFETY[name as keyof typeof SAFETY].asks === 'always' && name !== 'open_url') expect(decide(name, run({ granted: () => true }), NUS), name).toBe('ask')
  })
})

it('permit shows the card only when asked to, and a refusal shows none', async () => {
  const confirm = vi.fn(async () => true)
  const card = () => ({ kind: 'read' as const, title: '', yes: '' })
  expect(await permit('read_page', { ...run({ denied: () => true }), confirm }, card, NUS)).toBe(false)
  expect(await permit('read_page', { ...run({ granted }), confirm }, card, NUS)).toBe(true)
  expect(confirm).not.toHaveBeenCalled()
  expect(await permit('read_page', { ...run(), confirm }, card, NUS)).toBe(true)
  expect(confirm).toHaveBeenCalledExactlyOnceWith(card(), NUS)
})

it('no tool asks by itself: `permit` is the only place that shows a card', () => {
  const main = join(import.meta.dirname, '..')
  const asking = readdirSync(main, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.includes('__tests__') && f !== 'policy.ts')
    .filter((f) => /ctx\.confirm\(/.test(readFileSync(join(main, f), 'utf8')))
  expect(asking).toEqual([])
})
