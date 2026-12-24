// Every line the Logbook shows, for every kind of row.
import { describe, expect, it } from 'vitest'
import type { SentItem } from '../../../shared/types'
import type { Job } from '../../jobs/types'
import type { ActionRow } from '../../ledger'
import {
  changeGlyph, changeState, changeWhy, dayKey, dayTitle, jobAction, jobControls, jobFirst, jobSecond, jobWhy, partState, pausedLine, plural, readingLine,
  sentLine, sentWhere, sentWhy, soonTime
} from '../words'

const NOW = new Date(2026, 10, 19, 15, 0).getTime()
const H = 3_600_000

const job = (over: Partial<Job> = {}): Job => ({ id: 'j', title: 'Trains', brief: '', status: 'done', seedUrls: [], denied: [], language: 'en', rounds: 0, lookups: 0, workedMs: 0, partial: false, createdAt: NOW, updatedAt: NOW, ...over })
const sent = (over: Partial<SentItem>): SentItem => ({ id: 1, at: NOW, kind: 'question', service: 'DeepSeek', host: 'api.deepseek.com', local: false, what: 'Hi', count: 1, ...over })
const act = (over: Partial<ActionRow> = {}): ActionRow => ({ id: 1, at: NOW, tool: 'create_reminder', chatId: 'c', answerId: 'a', summary: 's', undo: 'reminder', ref: 'R', status: 'done', ...over })

describe('times', () => {
  it('names days the way a person would', () => {
    const at = (days: number) => dayTitle(NOW + days * 24 * H, NOW)
    expect([at(0), at(-1), at(1)]).toEqual(['Today', 'Yesterday', 'Tomorrow'])
    expect(at(3)).toBe(new Date(NOW + 72 * H).toLocaleDateString(undefined, { weekday: 'long' }))
    expect(at(30)).toBe(new Date(NOW + 720 * H).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }))
    expect(dayKey(NOW)).toBe('2026-11-19')
  })

  it('says how soon a check runs', () => {
    expect(soonTime(job({ dueAt: NOW + 20 * 60_000 }), NOW)).toBe('in 20 min')
    expect(soonTime(job(), NOW)).toBe('in 1 min')
    expect(soonTime(job({ dueAt: NOW + 3 * H }), NOW)).toBe('in 3 h')
    expect(soonTime(job({ dueAt: NOW + 72 * H }), NOW)).toBe(new Date(NOW + 72 * H).toLocaleDateString(undefined, { weekday: 'short' }))
    const early = new Date(2026, 10, 19, 1, 0).getTime()
    expect(soonTime(job({ dueAt: early + 20 * H }), early)).toMatch(/9:00/)
    expect(soonTime(job({ repeat: { every: 'week' } as Job['repeat'] }), NOW)).toBe('weekly')
    expect(soonTime(job({ repeat: { every: 'day' } as Job['repeat'] }), NOW)).toBe('daily')
  })
})

describe('what left the Mac', () => {
  it.each([
    [{}, 'Asked DeepSeek: Hi'],
    [{ what: '' }, 'Asked DeepSeek'],
    [{ local: true }, 'Asked the model on this Mac: Hi'],
    [{ local: true, kind: 'title', what: '' }, 'Used the model on this Mac'],
    [{ kind: 'job' }, 'Looked into something with DeepSeek: Hi'],
    [{ kind: 'title' }, 'Asked DeepSeek for a chat title'],
    [{ kind: 'morning' }, 'Asked DeepSeek to plan your morning note'],
    [{ kind: 'picture' }, 'Sent DeepSeek a description for a picture'],
    [{ kind: 'feature' }, 'Asked DeepSeek for your feature Hi'],
    [{ kind: 'feature', what: '' }, 'Asked DeepSeek to build a feature'],
    [{ kind: 'explain' }, 'Asked DeepSeek to explain “Hi”'],
    [{ kind: 'check' }, 'Checked the connection to DeepSeek'],
    [{ kind: 'search' }, 'Searched DeepSeek for “Hi”'],
    [{ kind: 'search', what: '' }, 'DeepSeek searched the web'],
    [{ kind: 'page', host: 'DeepSeek', what: '' }, 'Read DeepSeek'],
    [{ kind: 'page', service: 'a.com', host: 'a.com', what: 'a.com/x' }, 'Read a.com/x'],
    [{ kind: 'page' }, 'Read Hi through DeepSeek'],
    [{ kind: 'page', what: '' }, 'Read a page through DeepSeek'],
    [{ kind: 'connection', service: 'Notion' }, 'Hi from Notion'],
    [{ kind: 'connection', service: 'Notion', what: '', local: true }, 'Read something from Notion']
  ] as [Partial<SentItem>, string][])('%j reads “%s”', (over, first) => expect(sentLine(sent(over)).first).toBe(first))

  it('says where it went and why, for every kind', () => {
    expect(sentWhere(sent({ local: true }))).toBe('nothing left your Mac')
    expect(sentWhere(sent({ kind: 'search', count: 2 }), 'Trip')).toBe('DeepSeek search · 2 rounds · Trip')
    expect(sentWhere(sent({ kind: 'job', host: 'DeepSeek', count: 3 }))).toBe('DeepSeek · 3 requests')
    expect(sentWhere(sent({}))).toBe('api.deepseek.com')
    expect(sentWhy(sent({}), job())).toBe('Your look-up “Trains” needed it.')
    for (const kind of ['question', 'search', 'page', 'picture'] as const) {
      expect(sentWhy(sent({ kind }), undefined, 'Trip')).toContain('“Trip”')
      expect(sentWhy(sent({ kind }))).not.toContain('“')
    }
    for (const kind of ['explain', 'title', 'feature', 'morning', 'check', 'job', 'connection'] as const) expect(sentWhy(sent({ kind }))).toMatch(/\.$/)
    expect(sentWhy(sent({ kind: 'feature', what: '' }))).toBe('You asked Otty to build a feature.')
  })
})

describe('what Otty changed', () => {
  it.each([
    ['rewind', 'time-past'], ['remember', 'notebook'], ['create_reminder', 'alarm-clock'], ['start_job', 'lookup'], ['schedule_job', 'lookup'],
    ['change_files', 'folder'], ['copy_to_clipboard', 'copy-alt'], ['open_url', 'globe'], ['step:menu', 'list-check'], ['plan_event', 'check-circle']
  ])('%s has the %s mark', (tool, glyph) => expect(changeGlyph(act({ tool }))).toBe(glyph))

  it('says what happened and why it was allowed', () => {
    const states = [{ status: 'failed' }, { status: 'denied' }, { status: 'running' }, { undoneAt: NOW }, { undo: 'none' }, { ref: undefined }, {}]
    expect(states.map((s) => changeState(act(s as Partial<ActionRow>)))).toEqual(['didn’t work', 'you said no', 'didn’t finish', 'undone', 'can’t be undone', 'can’t be undone', ''])
    expect(changeWhy(act({ tool: 'rewind' }))).toBe('You pressed Rewind.')
    expect(changeWhy(act({ tool: 'forget' }), 'Trip')).toContain('from what you said in “Trip”')
    expect(changeWhy(act({ tool: 'step:menu' }))).toBe('You pressed a step’s button.')
    expect(changeWhy(act(), 'Trip')).toBe('You said yes on a card in “Trip”.')
  })
})

describe('look-ups', () => {
  const kinds = (j: Job, held = false, overCap = false) => jobControls(j, held, overCap).map((c) => c.label)

  it.each([
    ['scheduled', 'Will look into “Trains”', 'Reading…'],
    ['queued', 'Waiting its turn: “Trains”', 'Waiting its turn'],
    ['working', 'Looking into “Trains”', 'Reading…'],
    ['paused', 'Waiting for you: “Trains”', 'Paused'],
    ['done', 'Looked into “Trains”', 'Done'],
    ['failed', 'Couldn’t finish “Trains”', 'Couldn’t finish'],
    ['waiting', 'Waiting: read a page?', 'Needs your OK']
  ] as const)('%s reads “%s”', (status, first, part) => {
    expect(jobFirst(job({ status }), false).first).toBe(first)
    expect(partState(job({ status }))).toBe(part)
  })

  it('names the page it waits on, a repeat, and a hold', () => {
    expect(jobFirst(job({ status: 'waiting', waitUrl: 'https://a.com/x' }), false).strong).toBe('a.com')
    expect(jobFirst(job({ status: 'waiting', waitUrl: 'nonsense' }), false).strong).toBe('a page')
    expect(jobFirst(job({ status: 'scheduled', repeat: { every: 'day' } as Job['repeat'] }), false).first).toBe('Checks “Trains”')
    expect(jobFirst(job({ status: 'working' }), true).first).toBe('Paused: “Trains”')
  })

  it('offers only the buttons its state allows', () => {
    expect(kinds(job({ status: 'waiting' }))).toEqual(['Allow', 'Don’t allow', 'Stop'])
    expect(kinds(job({ status: 'waiting', sourceThread: 't' }))).toEqual(['Open chat', 'Stop'])
    expect(kinds(job({ status: 'queued' }), true)).toEqual(['Carry on', 'Stop'])
    expect(kinds(job({ status: 'paused' }))).toEqual(['Keep going', 'Stop'])
    expect(kinds(job({ status: 'paused' }), false, true)).toEqual(['Run it anyway', 'Stop'])
    expect(kinds(job({ status: 'failed' }))).toEqual(['Try again'])
    expect(kinds(job({ resultThread: 't' }))).toEqual(['Open the report'])
    expect(kinds(job({ status: 'scheduled' }))).toEqual(['Cancel'])
    expect(kinds(job({ status: 'scheduled', repeat: { every: 'day' } as Job['repeat'] }))).toEqual(['Stop repeating'])
  })

  it('carries one action on its line', () => {
    const action = (over: Partial<Job>, held = false) => jobAction(job(over), held)?.label
    expect(action({ status: 'waiting', sourceThread: 't' })).toBe('Open chat')
    expect(action({ status: 'waiting' })).toBe('Decide')
    expect(action({ status: 'paused' })).toBe('Decide')
    expect(action({ status: 'working' }, true)).toBeUndefined()
    expect(action({ status: 'scheduled' })).toBe('Cancel')
    expect(action({ status: 'scheduled', repeat: { every: 'day' } as Job['repeat'] })).toBe('Stop')
    expect(action({})).toBeUndefined()
  })

  it('says how far it got and why it exists', () => {
    const repeat = { every: 'day' } as Job['repeat']
    expect(jobSecond(job({ status: 'scheduled', dueAt: NOW + H }), NOW)).toMatch(/^Today/)
    expect(jobSecond(job({ status: 'scheduled', dueAt: NOW + H, repeat }), NOW)).toContain('· next')
    expect(jobSecond(job({ status: 'waiting' }), NOW)).toBe('Part of “Trains”')
    expect(jobSecond(job({ error: 'Lost.' }), NOW)).toBe('Lost.')
    expect(jobSecond(job({ status: 'working' }), NOW)).toBe('Nothing read yet')
    expect(jobSecond(job({ lookups: 1, partial: true, ranLate: true, dueAt: NOW - H }), NOW)).toMatch(/^1 page read · only part of the answer · a little late/)
    expect(jobSecond(job({ status: 'queued', lookups: 2 }), NOW)).toBe('2 pages read')
    expect(jobWhy(job({ status: 'waiting' }), undefined, NOW)).toContain('needs your OK')
    expect(jobWhy(job({ status: 'paused', error: 'Over your limit.' }), undefined, NOW)).toBe('Over your limit.')
    expect(jobWhy(job({ scope: null }), undefined, NOW)).toContain('public pages')
    expect(jobWhy(job({ scope: {} as Job['scope'] }), undefined, NOW)).toContain('changes nothing')
    expect(jobWhy(job({ seriesId: 's' }), undefined, NOW)).toContain('regular check')
    expect(jobWhy(job({ status: 'scheduled', dueAt: NOW + H }), 'Trip', NOW)).toContain('in “Trip”. It looks')
    expect(jobWhy(job(), 'Trip', NOW)).toContain('on a card in “Trip”')
  })

  it('counts and pauses in plain words', () => {
    expect([plural(1, 'page'), plural(2, 'match', 'matches')]).toEqual(['1 page', '2 matches'])
    expect([readingLine(1), readingLine(3)]).toEqual(['Reading 1 thing at once', 'Reading 3 things at once'])
    expect(pausedLine(null, NOW)).toContain('until you let it carry on')
    expect(pausedLine(NOW + H, NOW)).toContain('paused until')
  })
})
