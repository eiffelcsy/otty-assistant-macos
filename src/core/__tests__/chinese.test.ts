// ROADMAP 5.5 (D-125): with the app in Traditional Chinese, nothing Otty words itself comes out in English. The menus,
// Home, the Logbook, every confirm card and every friendly error are built from made-up Chinese data, and any English
// word left that isn't a name is a line someone forgot.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { setUiLanguage } from '../../shared/i18n'
import type { PublicSettings, SentItem, SentKind } from '../../shared/types'
import type { Job } from '../jobs/types'
import type { ActionRow } from '../ledger'

const stored = vi.hoisted(() => ({ askHotkey: 'Alt+Space', snapHotkey: 'Alt+Shift+Space', screenHotkey: 'Command+Alt+Shift+Space', showBubble: true, petMode: 'roam', workPaused: false, workPausedUntil: null as number | null }))
vi.mock('electron', () => ({ app: {}, globalShortcut: {}, Menu: {}, Tray: class {} }))
vi.mock('../settings', () => ({ getStored: () => stored as Partial<PublicSettings>, update: vi.fn(), setTakenHotkeys: vi.fn() }))
vi.mock('../../main/captureRoute', () => ({ askAboutSelection: vi.fn(), openChat: vi.fn(), snapWholeScreen: vi.fn(), snipScreen: vi.fn(), talk: vi.fn() }))
vi.mock('../../main/brain', () => ({ brain: {} }))
vi.mock('../../main/shell', () => ({ onWatching: vi.fn(), watchingCount: () => null }))
vi.mock('../../main/scheduler', () => ({ scheduler: { register: vi.fn(), poke: vi.fn() } }))
vi.mock('../../main/notify', () => ({ answerPool: vi.fn(), onAsking: vi.fn(), askedNow: () => ({ title: '問題', detail: '詳情', answers: ['好'] }) }))
vi.mock('../../main/trayIcon', () => ({ trayIcon: vi.fn() }))
vi.mock('../../main/roomy', () => ({ setAppMenu: vi.fn() }))
vi.mock('../../main/windows', () => ({ expandPanel: vi.fn(), getPanel: () => null, getBubble: () => null, getQuick: () => null, openSettings: vi.fn(), shrinkPanel: vi.fn() }))

import { appMenuTemplate, dockMenuTemplate, menuTemplate } from '../../main/controls'
import * as cards from '../cards'
import { connectionWords } from '../connections/words'
import { home, type HomeSources } from '../home'
import { entryDetails, logbook } from '../logbook'
import { friendlyConnection, friendlyStatus } from '../providers/errors'
import type { Profile } from '../providers/profiles'

beforeAll(() => setUiLanguage('zh-Hant'))
afterAll(() => setUiLanguage('en'))

/** Names that are the same in both languages, and the made-up data's own addresses. */
const NAMES = /Otty|DeepSeek|Mac|Google|Canvas|Notion|Ollama|LM Studio|AI|Alt|Space|Command|Shift|x\.example|https?:\/\//g
/** Keys that hold values, not words. */
const VALUES = new Set(['id', 'glyph', 'kind', 'state', 'tone', 'chatId', 'date', 'view', 'type', 'unusual', 'role', 'accelerator', 'host', 'rest', 'folderId', 'waitUrl', 'chat'])

function english(value: unknown, path = ''): string[] {
  if (typeof value === 'string') return /[a-z]{2,}/i.test(value.replace(NAMES, '')) ? [`${path}: ${value}`] : []
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) => (VALUES.has(k) ? [] : english(v, `${path}.${k}`)))
}

const NOW = new Date(2026, 10, 19, 15, 0).getTime()
const H = 3_600_000
const statuses: Job['status'][] = ['scheduled', 'queued', 'working', 'waiting', 'paused', 'done', 'failed']
const job = (status: Job['status'], n: number): Job => ({
  id: `j${n}`,
  title: '火車時間',
  brief: '查',
  status,
  seedUrls: [],
  denied: [],
  language: 'zh-HK',
  rounds: 1,
  lookups: 2,
  workedMs: 0,
  partial: true,
  createdAt: NOW - 2 * H,
  updatedAt: NOW - H,
  sourceThread: 'c1',
  ...(status === 'scheduled' ? { dueAt: NOW + 2 * H, repeat: { every: 'week', day: 1 } as const } : {}),
  ...(status === 'waiting' ? { waitUrl: 'https://x.example/' } : {}),
  ...(status === 'paused' ? { error: 'You’ve reached this month’s limit of 5 questions. Run it anyway?' } : {}),
  ...(status === 'failed' ? { error: 'You stopped this.' } : {})
})
const kinds: SentKind[] = ['question', 'job', 'title', 'explain', 'check', 'search', 'page', 'connection', 'morning', 'picture', 'feature']
const sent: SentItem[] = kinds.map((kind, n) => ({ id: n, at: NOW - H, kind, service: 'DeepSeek', host: 'x.example', local: false, what: '資料', count: 2, chatId: 'c1' }))
const changes: ActionRow[] = (['done', 'failed', 'denied', 'running'] as const).flatMap((status, n) =>
  ['remember', 'create_reminder', 'rewind', 'step:paste'].map((tool, i): ActionRow => ({ id: n * 10 + i, at: NOW - H, tool, chatId: 'c1', summary: '已記下', undo: 'reminder', ref: 'R1', status }))
)
const sources: HomeSources = {
  now: NOW,
  jobs: statuses.map(job),
  held: false,
  pausedUntil: null,
  overCap: false,
  sent,
  changes,
  chats: new Map([['c1', '旅行']]),
  cards: [{ threadId: 'c1', heading: '加入提醒嗎？' }],
  stopped: [{ id: 's1', title: '查價', why: '停了', at: NOW - H }],
  remembered: true,
  webOff: false,
  service: 'DeepSeek',
  asked: true,
  events: [{ id: 'e1', title: '開會', start: NOW + H, end: NOW + 2 * H, allDay: false, source: 'Otty', readOnly: false }]
}

describe('nothing of Otty’s own is left in English', () => {
  it('in the menu bar, pool, app and Dock menus, paused or not', () => {
    for (const workPaused of [false, true]) {
      Object.assign(stored, { workPaused, workPausedUntil: workPaused ? NOW : null })
      expect(english([menuTemplate(), appMenuTemplate(), dockMenuTemplate()])).toEqual([])
    }
  })

  it('on Home', () => {
    for (const s of [sources, { ...sources, held: true }, { ...sources, jobs: [], sent: [], changes: [], cards: [], stopped: [] }]) expect(english(home(s))).toEqual([])
  })

  it('in the Logbook, every view and every entry', () => {
    for (const view of ['wait', 'next', 'all', 'sent', 'changed', 'noted'] as const) {
      const page = logbook(sources, view)
      expect(english(page)).toEqual([])
      for (const e of page.days.flatMap((d) => d.entries)) expect(english(entryDetails(sources, e.id))).toEqual([])
    }
    expect(english(logbook({ ...sources, held: true }, 'all', '火車'))).toEqual([])
  })

  it('on every card and receipt', () => {
    const all = [
      cards.pageCard('read', 'https://x.example/'),
      cards.pageCard('open', 'https://x.example/'),
      cards.searchCard('天氣', 'DeepSeek'),
      cards.reminderCard('買菜', new Date(NOW)),
      cards.eventCard('開會', '明天'),
      cards.jobCard('查價', '查價', '詳情', true, true),
      cards.jobCard('查價', '查價', '詳情', false, false),
      cards.pictureCard('DeepSeek', '海獺'),
      cards.windowCard('地圖', ''),
      cards.recipeCard('準備', { when: '每天', looks: '日曆', puts: '主頁', asks: '甚麼' } as never),
      cards.goalCard({ title: '跑步', steps: [] } as never),
      cards.goalChangeCard('跑步', ['改期']),
      cards.teachCard(),
      cards.connectionCard('Notion', '筆記', '內容'),
      cards.connectionCard('Notion', '筆記', '內容', true),
      cards.windowPictureCard('地圖', '儲存', 'DeepSeek'),
      cards.folderCard('文件'),
      cards.allowChangesCard('f', '文件'),
      cards.filesCard('文件', '整理', { steps: [{ kind: 'move', path: '乙', from: '甲' }, { kind: 'trash', path: '丙' }, { kind: 'create', path: '丁' }], folders: ['戊'] } as never)
    ]
    expect(english(all)).toEqual([])
    expect(english(all.flatMap((c) => (// windowPictureCard has no `service`, so its receipt says “undefined” in English too.
      c.kind === 'write' || !('service' in c) && c.kind === 'use' ? [] : [cards.receiptFor(c, false), cards.receiptFor(c, true)])).filter((r) => r.verb !== 'Started'))).toEqual([])
  })

  it('in every friendly error', () => {
    const profile = { id: 'deepseek', label: 'DeepSeek', topUp: 'https://x.example/' } as Profile
    const local = { ...profile, id: 'local' } as Profile
    const errors = [
      ...[401, 402, 404, 413, 418, 429, 500].map((s) => friendlyStatus(s, '', profile)),
      friendlyStatus(404, '', local),
      friendlyStatus(400, 'image', profile),
      friendlyConnection(profile),
      friendlyConnection(local)
    ].map((e) => e.message)
    const connections = [
      'Otty can’t reach x.example. Check the address and your connection.',
      'Google’s sign-in ran out. Sign in again.',
      'Notion is busy just now. Try again in a little while.',
      'Notion didn’t answer as expected (error 500). Try again later.',
      'Sign-in was cancelled.'
    ].map(connectionWords)
    expect(english([errors, connections])).toEqual([])
  })
})
