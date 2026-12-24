// D-44 / LAUNCH_READINESS 10.5: main checks everything a window sends. Every handler goes through `handle` or `on` in
// src/main/ipc/check.ts, and the preload uses only channels its table lists.
import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { findIn, mainFiles, read, sourceFiles } from './source'

const registered = new Map<string, (e: unknown, ...args: unknown[]) => unknown>()
vi.mock('electron', () => ({
  app: { isPackaged: false },
  ipcMain: {
    handle: (channel: string, fn: (e: unknown, ...a: unknown[]) => unknown) => registered.set(channel, fn),
    on: (channel: string, fn: (e: unknown, ...a: unknown[]) => unknown) => registered.set(channel, fn)
  }
}))
const { CHANNELS, SETTABLE, handle, on, setView } = await import('../../main/ipc/check')
const { EVENTS, plain } = await import('../../shared/api')
type Channel = keyof typeof CHANNELS

const channels = Object.keys(CHANNELS) as Channel[]

describe('IPC goes through one checked table', () => {
  it('registers no handler outside ipc/check.ts', () => {
    const found = mainFiles()
      .filter((f) => f !== 'src/main/ipc/check.ts')
      .flatMap((f) => findIn(f, /ipcMain\.(handle|on|handleOnce|once)\(/g))
    expect(found, 'register through handle() or on() from ipc/check.ts').toEqual([])
  })

  it('sends main’s events only on channels the table lists', () => {
    const sent = mainFiles().flatMap((f) => [...read(f).matchAll(/\.send\('([a-z-]+:[a-z-]+)'/g)].map((m) => m[1]))
    expect([...new Set(sent)].filter((c) => !Object.hasOwn(EVENTS, c))).toEqual([])
  })
})

describe('the preload is built from the table (D-90 stage 3)', async () => {
  const used: string[] = []
  let exposed: Record<string, (...a: unknown[]) => unknown> = {}
  vi.doMock('electron', () => ({
    contextBridge: { exposeInMainWorld: (_: string, api: typeof exposed) => (exposed = api) },
    ipcRenderer: {
      invoke: (c: string) => void used.push(c),
      send: (c: string) => void used.push(c),
      on: (c: string) => void used.push(c),
      removeListener: () => {}
    },
    webUtils: { getPathForFile: () => '/x' }
  }))
  vi.resetModules()
  await import('../../preload/index')
  vi.doUnmock('electron')

  it('gives each channel and event its method, and nothing else', () => {
    const methods = [...Object.values(CHANNELS), ...Object.values(EVENTS)].map((s) => s.method)
    expect(Object.keys(exposed).sort()).toEqual([...methods].sort())
  })

  it('calls each method on its own channel', () => {
    for (const [channel, spec] of [...Object.entries(CHANNELS), ...Object.entries(EVENTS)]) {
      used.length = 0
      const arg = spec.method.startsWith('on') ? () => {} : spec.method === 'dropFiles' ? [] : undefined
      exposed[spec.method](arg)
      expect(used, spec.method).toContain(channel)
    }
  })
})

describe('a checked handler', () => {
  const frame = {}
  const contents = (view: string | null) => {
    const c = { mainFrame: frame }
    if (view) setView(c as never, view as never)
    return c
  }
  const panel = contents('panel')
  const calls = new Map<Channel, unknown[][]>()
  for (const c of channels) {
    const spy = (_e: unknown, ...args: unknown[]) => void calls.set(c, [...(calls.get(c) ?? []), args])
    if (c === 'quick:resize' || c === 'quick:state' || c === 'bubble:drag' || c === 'bubble:menu' || c === 'pet:interact') on(c, spy)
    else handle(c, spy)
  }
  const send = (c: Channel, sender: object, senderFrame: object | null, args: unknown[]) => registered.get(c)!({ sender, senderFrame }, ...args)

  it('never throws on wrong input, and runs only with arguments that fit', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await fc.assert(
      fc.property(fc.constantFrom(...channels), fc.array(fc.anything(), { maxLength: 4 }), (c, args) => {
        calls.delete(c)
        const view = CHANNELS[c].views[0]
        expect(() => send(c, contents(view), frame, args)).not.toThrow()
        const fits =
          args.length <= CHANNELS[c].args.length && args.every((a) => plain(a)) && CHANNELS[c].args.every((g: (x: unknown) => boolean, i: number) => g(args[i]))
        expect(calls.has(c)).toBe(fits)
      }),
      { numRuns: 2_000 }
    )
  })

  it('refuses a view that doesn’t use the channel, an unknown sender and a subframe', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    calls.clear()
    send('chats:clear', contents('bubble'), frame, [])
    send('chats:clear', contents(null), frame, [])
    send('chats:clear', panel, {}, [])
    send('chats:clear', panel, null, [])
    expect(calls.has('chats:clear')).toBe(false)
    send('chats:clear', panel, frame, [])
    expect(calls.get('chats:clear')).toEqual([[]])
  })
})

describe('only plain JSON crosses (D-90)', () => {
  it('refuses what a socket couldn’t carry', () => {
    for (const bad of [Buffer.from('x'), new Uint8Array(1), new Date(), new Map(), NaN, Infinity, () => {}, { a: [new Date()] }, new (class Pic {})()])
      expect(plain(bad), typeof bad).toBe(false)
    let deep: unknown = 1
    for (let i = 0; i < 40; i++) deep = [deep]
    expect(plain(deep)).toBe(false)
    for (const ok of [null, undefined, 'x', 0, -1.5, true, [], {}, { a: [1, { b: null }] }, Object.create(null)]) expect(plain(ok), JSON.stringify(ok)).toBe(true)
  })

  it('refuses a Buffer argument, and fails loudly on a reply that isn’t plain', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const frame = {}
    const sender = { mainFrame: frame }
    setView(sender as never, 'panel')
    let ran = false
    handle('memory:add', () => void (ran = true))
    expect(registered.get('memory:add')!({ sender, senderFrame: frame }, Buffer.from('hi'))).toBeUndefined()
    expect(ran).toBe(false)
    handle('home:get', async () => ({ at: new Date() }))
    await expect(registered.get('home:get')!({ sender, senderFrame: frame })).rejects.toThrow(/plain JSON/)
  })
})

describe('one setting at a time (D-61)', () => {
  // Wrong values for every key Settings may change. Each must be refused before anything is saved.
  const BAD: Record<keyof typeof SETTABLE, unknown[]> = {
    showBubble: ['yes', 1, null],
    speaks: ['no', 0],
    morningNote: ['7:30', '25:00', '07:31', 730, undefined],
    deadlineNudge: [0, 4, '1', true],
    lookAfterMe: ['on', true, {}, { wellbeing: true, day: true, pushback: true }, { wellbeing: true, day: true, pushback: true, often: 'hour' }],
    quieted: [null, [], { deadline: 0 }, 'none'],
    keepAwake: ['yes', 1],
    notifyDone: ['true', 0],
    openAtLogin: [{}],
    thinking: ['on'],
    bestModel: ['claude', {}, { baseUrl: '', apiFormat: 'auto', model: 'm' }, { baseUrl: 'https://a.example', apiFormat: 'grpc', model: 'm' }, { baseUrl: 'https://a.example', apiFormat: 'auto', model: 'm', key: 'x' }],
    shareAppContext: [[]],
    pointPicture: ['yes', 1, null],
    rememberChats: [undefined, 'false'],
    learn: [null],
    keepChats: ['7d', 30, null],
    homeLanguage: ['fr', 'zh', 0],
    languageSwitch: ['yes', 1, 0, undefined],
    askHotkey: ['', 'Alt+Space; rm -rf ~', 'x'.repeat(61), 42],
    snapHotkey: ['Alt Shift Space', null],
    screenHotkey: ['Command+Alt+⌘'],
    talkHotkey: ['F5', 'Control+Alt+T; rm', 7],
    talkLanguage: ['zh', null],
    textSize: [0, 2, '1.3', null],
    uiLanguage: ['zh', 'fr', null],
    monthlyCap: [],
    capNoticed: ['2026-1', 'November', null, 202611],
    myTiles: [
      null,
      [{ id: 'a', name: 'x'.repeat(31), icon: 'star', prompt: 'p', when: 'any' }],
      [{ id: 'a', name: 'Flashcards', icon: 'star', prompt: 'p'.repeat(1001), when: 'any' }],
      [{ id: 'a', name: 'Flashcards', icon: 'https://x', prompt: 'p', when: 'any' }],
      [{ id: 'a', name: 'Flashcards', icon: 'star', prompt: 'p', when: 'email' }],
      Array.from({ length: 13 }, (_, i) => ({ id: `t${i}`, name: 'n', icon: 'star', prompt: 'p', when: 'any' }))
    ],
    homeWidgets: [null, 'calendar', ['needs'], ['calendar', 'calendar'], [{ id: 'feature:x' }]],
    petMode: ['walk', null, 1],
    petCaretPeek: ['yes', 1, null],
    den: ['yes', 1, null],
    picturesService: ['dalle', 1, null],
    picturesModel: [1, null, 'x'.repeat(101)],
    picturesAddress: [1, null]
  }
  const GOOD: Record<keyof typeof SETTABLE, unknown> = {
    showBubble: false,
    speaks: false,
    morningNote: '07:30',
    deadlineNudge: 2,
    lookAfterMe: { wellbeing: false, day: true, pushback: false, often: 'week' },
    quieted: {},
    keepAwake: true,
    notifyDone: true,
    openAtLogin: true,
    thinking: false,
    bestModel: { baseUrl: 'https://api.anthropic.com', apiFormat: 'auto', model: 'claude-opus-5-5' },
    shareAppContext: true,
    pointPicture: true,
    rememberChats: false,
    learn: true,
    keepChats: '30d',
    homeLanguage: null,
    languageSwitch: true,
    askHotkey: 'Alt+Shift+Space',
    snapHotkey: 'Command+4',
    screenHotkey: 'Control+F5',
    talkHotkey: 'Control+Alt+T',
    talkLanguage: 'yue',
    textSize: 1.3,
    uiLanguage: 'zh-Hant',
    monthlyCap: { unit: 'questions', limit: 300 },
    capNoticed: '2026-11',
    myTiles: [{ id: 'a', name: 'Make flashcards', icon: 'layers', prompt: 'Turn this into flashcards.', when: 'text' }],
    homeWidgets: ['calendar', 'tiles'],
    petMode: 'roam',
    petCaretPeek: true,
    den: false,
    picturesService: 'gemini',
    picturesModel: 'gpt-image-2.6-flare',
    picturesAddress: 'https://pictures.example/v1'
  }

  it.each(Object.keys(SETTABLE) as (keyof typeof SETTABLE)[])('%s refuses what isn’t one, and takes what is', (key) => {
    for (const v of BAD[key]) expect(SETTABLE[key](v), String(v)).toBe(false)
    expect(SETTABLE[key](GOOD[key])).toBe(true)
  })

  it('takes only those keys, never the connection or a pause', () => {
    const [keyGuard, valueGuard] = CHANNELS['settings:set'].args
    expect(valueGuard(undefined)).toBe(false)
    expect(valueGuard(null)).toBe(true)
    for (const key of ['apiKey', 'baseUrl', 'model', 'workPaused', 'onboarded', '__proto__']) expect(keyGuard(key), key).toBe(false)
  })

  it('settings:save takes what the windows send, and nothing that is main’s own', () => {
    const [save] = CHANNELS['settings:save'].args
    for (const ok of [{ baseUrl: 'https://api.deepseek.com', model: 'm', apiFormat: 'auto', apiKey: 'sk-x' }, { onboarded: true }, { workPaused: true, workPausedUntil: null }, { homeLanguage: 'zh-HK' }])
      expect(save(ok), JSON.stringify(ok)).toBe(true)
    for (const bad of [{ apiKeys: {} }, { windowBounds: {} }, { keychain: true }, { apiKey: 5 }, { askHotkey: 'Cmd+;rm' }, { workPaused: 'yes' }, JSON.parse('{"__proto__":{}}')])
      expect(save(bad), JSON.stringify(bad)).toBe(false)
  })

  it('pouch:shelf takes a shelf name or none, and nothing else', () => {
    const shelf = CHANNELS['pouch:shelf'].args[2]
    for (const ok of ['Biology', null]) expect(shelf(ok), String(ok)).toBe(true)
    for (const bad of [5, {}, undefined]) expect(shelf(bad), JSON.stringify(bad)).toBe(false)
  })
})

describe('D-90: every channel has one home, the shell or the brain', () => {
  it('is registered in exactly one of them', () => {
    const homes = (folder: string) => sourceFiles(folder).flatMap((f) => [...read(f).matchAll(/^\s*(?:handle|on)\('([^']+)'/gm)].map((m) => m[1]))
    const all = [...homes('src/main/ipc'), ...homes('src/core/brain/channels')]
    expect([...all].sort((a, b) => a.localeCompare(b))).toEqual(Object.keys(CHANNELS).sort((a, b) => a.localeCompare(b)))
  })
})
