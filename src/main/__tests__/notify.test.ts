import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActivityItem, PublicSettings } from '../../shared/types'

const sent = vi.hoisted(() => ({
  bubble: [] as [string, unknown][],
  panel: [] as [string, unknown][],
  quick: [] as [string, unknown][],
  showSay: vi.fn(),
  sayAsk: vi.fn(),
  bubbleVisible: true,
  notes: [] as string[],
  panelVisible: true,
  workPaused: false,
  notifyDone: false
}))

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  Notification: Object.assign(
    class {
      constructor(private o: { body: string }) {}
      on() {}
      show() {
        sent.notes.push(this.o.body)
      }
    },
    { isSupported: () => true }
  )
}))
vi.mock('../../core/settings', () => ({
  getStored: () => ({ workPaused: sent.workPaused, notifyDone: sent.notifyDone })
}))
vi.mock('../windows', () => ({
  getBubble: () => ({ isDestroyed: () => false, isVisible: () => sent.bubbleVisible, webContents: { send: (c: string, v: unknown) => sent.bubble.push([c, v]) } }),
  getPanel: () => ({ isDestroyed: () => false, isVisible: () => sent.panelVisible, webContents: { send: (c: string, v: unknown) => sent.panel.push([c, v]) } }),
  getQuick: () => ({ isDestroyed: () => false, isVisible: () => false, webContents: { send: (c: string, v: unknown) => sent.quick.push([c, v]) } }),
  openPanel: vi.fn(),
  poolOn: () => sent.bubbleVisible,
  showSay: sent.showSay,
  sayAsk: sent.sayAsk,
  whenPanelShownOrHidden: vi.fn()
}))

import { currentOttyMood, onOttyMoodChange, signalOtty } from '../mood'
import { answerPool, askedNow, askFromPool, busyAsking, celebrate, dropQuestion, forward, onAsking, setQuiet, tellActivity, tellSettings } from '../notify'

beforeEach(() => {
  vi.useFakeTimers()
  sent.bubble = []
  sent.panel = []
  sent.quick = []
  sent.panelVisible = true
  sent.workPaused = false
  sent.showSay.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('notify & mood arbiter bridge', () => {
  it('forwards turn lifecycle to bubble and panel, clearing celebrate after 2.5 s', () => {
    forward({ type: 'start', id: 'm1' })
    expect(currentOttyMood().mood).toBe('thinking')
    expect(sent.bubble.some(([c, v]) => c === 'otty:mood' && (v as { mood: string }).mood === 'thinking')).toBe(true)
    expect(sent.panel.some(([c, v]) => c === 'otty:mood' && (v as { mood: string }).mood === 'thinking')).toBe(true)

    vi.advanceTimersByTime(7_000)
    forward({ type: 'done', id: 'm1' })
    expect(currentOttyMood().mood).toBe('happy')
    vi.advanceTimersByTime(2_500)
    expect(currentOttyMood().mood).toBe('idle')

    forward({ type: 'tool', id: 'm2', callId: 't1', label: 'Search', status: 'error' })
    forward({ type: 'error', id: 'm2', message: 'failed' })
    expect(currentOttyMood().mood).toBe('oops')
    vi.advanceTimersByTime(2_500)
    expect(currentOttyMood().mood).toBe('idle')

    forward({ type: 'load', messages: [], streaming: 'm3' })
    expect(currentOttyMood().mood).toBe('thinking')
    forward({ type: 'reset' })
    expect(currentOttyMood().mood).toBe('idle')
  })

  it('tracks feed-drop munching and sleep wake startle timers', () => {
    signalOtty({ kind: 'interact', action: 'feed-drop' })
    expect(currentOttyMood().munching).toBe(true)
    vi.advanceTimersByTime(900)
    expect(currentOttyMood().munching).toBe(false)

    signalOtty({ kind: 'afk', asleep: true })
    expect(currentOttyMood().asleep).toBe(true)
    signalOtty({ kind: 'interact', action: 'pat' })
    expect(currentOttyMood().startled).toBe(true)
    vi.advanceTimersByTime(900)
    expect(currentOttyMood().startled).toBe(false)
  })

  it('broadcasts activity transitions, settings pause, and celebrate', () => {
    sent.panelVisible = false
    const job = (state: ActivityItem['state']): ActivityItem => ({ id: 'j1', kind: 'job', title: 'Job', state, pages: 1, unseen: true })
    tellActivity([job('working')], false)
    expect(currentOttyMood().mood).toBe('working')
    expect(sent.panel.some(([c]) => c === 'otty:mood')).toBe(false)

    tellActivity([job('done')], true)
    tellActivity([job('failed')], false)
    sent.workPaused = true
    tellSettings({ workPaused: true } as PublicSettings)
    expect(currentOttyMood().paused).toBe(true)
    sent.workPaused = false
    tellSettings({ workPaused: false } as PublicSettings)
    expect(currentOttyMood().paused).toBe(false)

    celebrate('happy')
    vi.advanceTimersByTime(2_500)
  })

  it('notifies main-process mood subscribers via onOttyMoodChange and cleans up on unsubscribe', () => {
    const seen: { mood: string; asleep: boolean }[] = []
    const off = onOttyMoodChange((next) => seen.push({ mood: next.mood, asleep: next.asleep }))
    signalOtty({ kind: 'turn-start' })
    expect(seen).toEqual([{ mood: 'thinking', asleep: false }])

    off()
    signalOtty({ kind: 'turn-reset' })
    expect(seen).toHaveLength(1)
  })
})

describe('the pool asks (D-96, D-97)', () => {
  const question = { title: 'How did it go?', detail: 'That’s 25 minutes of work.', answers: ['Went well', 'So-so'] }

  it('asks once, answers once, and tells the menu bar both times', () => {
    const answer = vi.fn()
    const menu = vi.fn()
    onAsking(menu)
    askFromPool(question, 'Time’s up', answer)
    expect(sent.sayAsk).toHaveBeenLastCalledWith(question)
    expect(askedNow()).toEqual(question)
    expect(busyAsking()).toBe(true)
    answerPool(1)
    answerPool(0)
    expect(answer).toHaveBeenCalledExactlyOnceWith(1)
    expect(sent.sayAsk).toHaveBeenLastCalledWith(null)
    expect(busyAsking()).toBe(false)
    expect(menu).toHaveBeenCalled()
  })

  it('taken back by Pause everything, it’s nobody’s answer', () => {
    const answer = vi.fn()
    askFromPool(question, 'Time’s up', answer)
    dropQuestion()
    answerPool(0)
    expect(answer).not.toHaveBeenCalled()
    setQuiet(true)
    expect(busyAsking()).toBe(true)
    setQuiet(false)
  })

  it('with the pool hidden, macOS says it instead and there’s nothing to answer', () => {
    sent.bubbleVisible = false
    askFromPool(question, 'Time’s up', vi.fn())
    sent.bubbleVisible = true
    expect(sent.notes).toEqual(['Time’s up'])
    expect(askedNow()).toBeNull()
  })
})
