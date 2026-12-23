import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkScope, cleanScope, narrow, onSites, PRIVATE_TOOLS, privateScope, PUBLIC_SCOPE, ScopeError, type Scope } from '../scope'

const tool = fc.constantFrom('search_web', 'read_page', 'calendar_events', 'calculate', 'open_url')
const host = fc.constantFrom('a.com', 'x.a.com', 'b.org', 'com', 'nota.com')
const source = fc.constantFrom('apple', 'google', 'canvas')
const n = fc.integer({ min: 0, max: 30 })
const scope = fc.record({
  tools: fc.uniqueArray(tool),
  sites: fc.option(fc.uniqueArray(host), { nil: null }),
  sources: fc.uniqueArray(source),
  limits: fc.record({ rounds: n, lookups: n, workMs: n })
})

/** Every page `inner` allows, `outer` allows too. */
const within = (inner: Scope, outer: Scope): boolean =>
  inner.tools.every((t) => outer.tools.includes(t)) &&
  inner.sources.every((s) => outer.sources.includes(s)) &&
  (outer.sites === null || (inner.sites !== null && inner.sites.every((s) => onSites(new URL(`https://${s}`), outer.sites) && onSites(new URL(`https://y.${s}`), outer.sites)))) &&
  (['rounds', 'lookups', 'workMs'] as const).every((k) => inner.limits[k] <= outer.limits[k])

describe('narrowing a scope', () => {
  it('never comes out wider: it refuses instead, and gives exactly what was asked otherwise', async () => {
    await fc.assert(
      fc.asyncProperty(scope, fc.record({ tools: fc.uniqueArray(tool), sites: fc.option(fc.uniqueArray(host), { nil: null }), sources: fc.uniqueArray(source), limits: fc.record({ rounds: n, lookups: n, workMs: n }) }, { requiredKeys: [] }), async (parent, asked) => {
        let child: Scope
        try {
          child = narrow(parent, asked)
        } catch (err) {
          expect(err).toBeInstanceOf(ScopeError)
          return
        }
        expect(within(child, parent)).toBe(true)
        expect(child).toEqual({ ...parent, ...asked })
      }),
      { numRuns: 500 }
    )
  })

  it('refuses a tool, a site, a source or a limit the parent lacks', () => {
    const parent: Scope = { tools: ['read_page'], sites: ['a.com'], sources: [], limits: { rounds: 2, lookups: 2, workMs: 2 } }
    for (const asked of [{ tools: ['search_web'] }, { sites: ['b.org'] }, { sites: null }, { sources: ['apple'] }, { limits: { rounds: 3, lookups: 1, workMs: 1 } }]) {
      expect(() => narrow(parent, asked)).toThrow(ScopeError)
    }
    expect(narrow(parent, { sites: ['x.a.com'] }).sites).toEqual(['x.a.com'])
  })

  it('matches a host exactly or under it, never by its ending alone', () => {
    expect(['a.com', 'www.A.com', 'nota.com', 'a.com.evil.org'].map((h) => onSites(new URL(`https://${h}/`), ['a.com']))).toEqual([true, true, false, false])
  })
})

describe('what a scope may hold', () => {
  it('passes the public and private ones', () => {
    expect(() => checkScope(PUBLIC_SCOPE)).not.toThrow()
    expect(() => checkScope(privateScope())).not.toThrow()
    expect([...PRIVATE_TOOLS].sort()).toEqual(['calculate', 'calendar_events', 'calendar_free', 'canvas_announcements', 'canvas_due', 'find_files', 'list_folder', 'mail_read', 'mail_search', 'read_folder_file', 'reminders_due'])
    expect(privateScope(['calendar_free', 'search_web', 'notion_page'])).toMatchObject({ tools: ['calendar_free'], sites: [], sources: ['apple', 'google', 'microsoft'] })
  })

  it.each([
    [['calendar_events', 'search_web']],
    [['reminders_due', 'read_page']],
    [['create_reminder']],
    [['mystery']]
  ])('throws for %j', (tools) => {
    expect(() => checkScope({ ...PUBLIC_SCOPE, tools })).toThrow()
  })

  it('reads a damaged one as nothing', () => {
    expect(cleanScope(privateScope())).toEqual(privateScope())
    for (const bad of [null, 'x', {}, { ...PUBLIC_SCOPE, tools: 'all' }, { ...PUBLIC_SCOPE, sites: undefined }, { ...PUBLIC_SCOPE, limits: { rounds: -1, lookups: 1, workMs: 1 } }]) {
      expect(cleanScope(bad)).toBeNull()
    }
  })
})
