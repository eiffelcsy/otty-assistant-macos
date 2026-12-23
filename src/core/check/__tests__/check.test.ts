import { describe, expect, it, vi } from 'vitest'
import { CHECK_CASES, type CheckCase } from '../../../../tools/eval/checkCases'
import { claims, pagesRead, type Page } from '../citations'
import { checkReport } from '..'
import { wrongNumbers } from '../numbers'

const pagesOf = (list: Page[]) => new Map(list.map((p) => [p.url, p]))

/** A judge that never agrees, and a reviser that changes nothing. */
const stubborn = (report: string) => vi.fn(async (prompt: string) => ({ text: prompt.startsWith('Does the passage') ? '{"holds": false}' : report, tokens: 10 }))
const run = (c: Pick<CheckCase, 'report' | 'pages'>, ask = stubborn(c.report), deep = false) =>
  checkReport(c.report, { pages: pagesOf(c.pages), deep, language: 'en', ask, now: new Date('2026-12-23T10:00:00') })

describe('the check, on planted and clean reports', () => {
  it.each(CHECK_CASES.filter((c) => c.plant))('lists what was planted in $id', async (c) => {
    const out = await run(c)
    expect(out.checked.unsure).toBeGreaterThan(0)
    expect(out.report).toContain('## Couldn’t confirm')
    // Inside the document, not after it.
    expect(out.report.trim().endsWith('```')).toBe(true)
  })

  it.each(CHECK_CASES.filter((c) => !c.plant))('says nothing about $id, and asks no model', async (c) => {
    const ask = stubborn(c.report)
    const out = await run(c, ask)
    expect(out.report).toBe(c.report)
    expect(ask).not.toHaveBeenCalled()
    expect(out.checked).toEqual({ numbers: 0, citations: 0, fixed: 0, unsure: 0, tokens: 0 })
  })

  it('takes one revision, and counts what it fixed', async () => {
    const c = CHECK_CASES[0]
    const ask = vi.fn(async () => ({ text: c.report.replace('22,620', '21,620'), tokens: 40 }))
    const out = await run(c, ask)
    expect(out.report).toContain('21,620')
    expect(out.report).not.toContain('Couldn’t confirm')
    expect(out.checked).toEqual({ numbers: 1, citations: 0, fixed: 1, unsure: 0, tokens: 40 })
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('keeps the report when the revision loses it', async () => {
    const c = CHECK_CASES[0]
    const out = await run(c, vi.fn(async () => ({ text: 'Done!', tokens: 1 })))
    expect(out.report).toContain('22,620')
    expect(out.report).toContain('Couldn’t confirm')
  })

  it('lets the second look clear a false alarm', async () => {
    const c = CHECK_CASES.find((x) => x.id === 'wrong-name-cited')!
    const ask = vi.fn(async () => ({ text: '{"holds": true}', tokens: 5 }))
    const out = await run(c, ask)
    expect(out.report).toBe(c.report)
    expect(out.checked.unsure).toBe(0)
  })

  it('asks about at most 8 claims', async () => {
    const lines = Array.from({ length: 12 }, (_, i) => `The fare is ¥${900 + i} ([source](https://a.example/p)).`).join('\n')
    const c = { report: `\`\`\`doc\n# R\n\n${lines}\n\`\`\``, pages: [{ url: 'https://a.example/p', title: 'P', text: 'nothing here' }] }
    const ask = stubborn(c.report)
    const out = await run(c, ask)
    expect(ask.mock.calls.filter(([p]) => p.startsWith('Does the passage'))).toHaveLength(8)
    expect(out.checked.unsure).toBe(12)
  })

  it('takes a search result’s own words, and leaves alone what it couldn’t have seen', async () => {
    const report = 'The pass costs ¥50,000 ([JR](https://jr.example/pass)).'
    const deps = { pages: new Map(), deep: false, language: 'en' as const }
    const ask = stubborn(report)
    expect((await checkReport(report, { ...deps, ask, searches: ['JR Pass: ¥50,000 for 7 days (https://jr.example/pass)'] })).checked.unsure).toBe(0)
    expect((await checkReport(report, { ...deps, ask, unseen: true })).checked.unsure).toBe(0)
    expect(ask).not.toHaveBeenCalled()
    expect((await checkReport(report, { ...deps, ask })).checked.unsure).toBe(1)
  })

  it('writes a deep look’s sources itself, from pages both read and cited', async () => {
    const pages = [
      { url: 'https://www.rail.example/times', title: 'Morning trains', text: 'Hayabusa 5 costs 11,410 yen.' },
      { url: 'https://unused.example/', title: 'Unused', text: 'x' }
    ]
    const report = "```doc\n# R\n\nHayabusa 5 costs 11,410 yen ([rail](https://www.rail.example/times)).\n\nA bus costs 4,000 yen.\n\n## What I couldn’t find\n\nBus times for 2027.\n\n## Sources\n\n- [made up](https://fake.example)\n```"
    const ask = stubborn(report)
    const out = await run({ report, pages }, ask, true)
    expect(out.report).toContain('## Sources\n\n- [Morning trains](https://www.rail.example/times) · rail.example · read 23 Dec 2026')
    expect(out.report).not.toContain('fake.example')
    expect(out.report).not.toContain('unused.example')
    // The claim with no link is sent back once, then listed.
    expect(ask.mock.calls[0][0]).toContain('A bus costs 4,000 yen.')
    expect(out.report).toContain('- A bus costs 4,000 yen.')
  })

  it('asks a deep look for its missing section, once', async () => {
    const report = '```doc\n# R\n\nNothing to say.\n```'
    const ask = vi.fn(async () => ({ text: report, tokens: 1 }))
    await run({ report, pages: [] }, ask, true)
    expect(ask).toHaveBeenCalledTimes(1)
    expect((ask.mock.calls[0] as unknown as [string])[0]).toContain('What I couldn’t find')
  })
})

describe('parsing', () => {
  it.each(['We open 9 - 5.', 'On 3/4 = three quarters', 'Chapters 3 - 5 = the hard part', '1.2k + 300 = 1.5k', '¥100 + $2 = $3', 'from 0 to 5, up 10%', '2 for $10 is a deal'])('leaves "%s" alone', (s) => {
    expect(wrongNumbers(s)).toEqual([])
  })

  it.each([
    ['12 + 30 = 45', '42'],
    ['The total is $1,200 × 3 = $3,500.', '$3,600'],
    ['10 ÷ 4 = 4', '2.5'],
    ['Sales fell 10% from 50 to 56', 'up 12%'],
    ['4 bottles for $10, $4 each', '$2.5'],
    ['由 50 升至 56，上升 20%', 'up 12%']
  ])('catches "%s"', (s, should) => {
    expect(wrongNumbers(s).map((w) => w.should)).toEqual([should])
  })

  it('reads pages from a job’s steps, under both addresses', () => {
    const pages = pagesRead([
      { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_page', arguments: '{"url":"https://a.example/x"}' } }] },
      { role: 'tool', tool_call_id: 'c1', content: '# Title\nSource: https://a.example/y\n\nBody' }
    ])
    expect(pages.get('https://a.example/x')?.text).toBe('Body')
    expect(pages.get('https://a.example/y')?.title).toBe('Title')
  })

  it('splits sentences around links', () => {
    expect(claims('Fast ([a](https://a.example/1.html)). Cheap: see https://b.example/2.').map((c) => c.urls.length)).toEqual([1, 1])
  })
})
