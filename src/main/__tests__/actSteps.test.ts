// The hands of a step card: what reaches the Mac for each kind of step, and what's refused.
import { execFile } from 'child_process'
import { clipboard, shell } from 'electron'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '../act'

vi.mock('fs', async (real) => ({ ...(await real<object>()), existsSync: () => true }))
vi.mock('child_process', () => ({ execFile: vi.fn() }))
vi.mock('electron', () => ({ clipboard: { writeText: vi.fn() }, shell: { showItemInFolder: vi.fn(), openPath: vi.fn(async () => ''), openExternal: vi.fn() } }))
vi.mock('../capture', () => ({ snapshotClipboard: vi.fn(async () => 'before'), restoreClipboard: vi.fn() }))
const { restoreClipboard } = await import('../capture')

const platform = process.platform
let answer: (args: string[]) => { err?: object; out?: string }
const scripts = () => vi.mocked(execFile).mock.calls.map((c) => (c[1] as string[]).join('\n'))
const app = { name: 'Notes', bundleId: 'com.apple.Notes' }

beforeAll(() => Object.defineProperty(process, 'platform', { value: 'darwin' }))
afterAll(() => Object.defineProperty(process, 'platform', { value: platform }))
beforeEach(() => {
  vi.clearAllMocks()
  answer = () => ({})
  vi.mocked(execFile).mockImplementation(((_c: string, args: string[], ...rest: unknown[]) => {
    const done = rest.at(-1) as (e: object | null, v: { stdout: string }) => void
    const a = answer(args)
    done(a.err ?? null, { stdout: a.out ?? '' })
  }) as never)
})

describe('pasting', () => {
  const paste = (mode?: 'insert') => act({ kind: 'paste', text: 'secret " text', mode }, app)

  it('pastes with ⌘V, never in the script’s own text, and puts the clipboard back', async () => {
    expect(await paste()).toEqual({ ok: true })
    expect(clipboard.writeText).toHaveBeenCalledWith('secret " text')
    expect(scripts().join()).not.toContain('secret')
    expect(scripts().join()).not.toContain('key code 124')
    expect(restoreClipboard).toHaveBeenCalledWith('before')
    await paste('insert')
    expect(scripts().join()).toContain('key code 124')
  })

  it('never pastes into a password field, and says when the app is gone', async () => {
    answer = () => ({ out: 'AXSecureTextField' })
    expect((await paste()).message).toContain('password field')
    expect(clipboard.writeText).not.toHaveBeenCalled()
    answer = (a) => (a.join().includes('AXSubrole') ? { err: new Error('no field') } : {})
    expect((await paste()).ok).toBe(true)
    answer = () => ({ err: new Error('gone') })
    expect((await paste()).message).toContain('Is it still open')
    expect(restoreClipboard).toHaveBeenCalledTimes(3)
  })
})

describe('menus and keys', () => {
  const menu = () => act({ kind: 'menu', path: ['File', 'Export', 'PDF…'] }, app)

  it('tries the other spelling of the dots, then hands it over', async () => {
    let n = 0
    answer = () => (n++ ? {} : { err: new Error('none') })
    expect(await menu()).toEqual({ ok: true })
    expect(scripts().at(-1)).toContain('PDF...')
    answer = () => ({ err: new Error('none') })
    expect(await menu()).toMatchObject({ ok: false, manual: true })
  })

  it('never clicks twice after a timeout', async () => {
    answer = () => ({ err: { killed: true } })
    expect((await menu()).message).toContain('Check whether it worked')
    expect(execFile).toHaveBeenCalledTimes(1)
  })

  it('presses known shortcuts only', async () => {
    expect(await act({ kind: 'keys', combo: '⌘S' }, { name: 'Notes' })).toEqual({ ok: true })
    expect(scripts()[0]).toContain('using {command down}')
    expect(await act({ kind: 'keys', combo: '⌘Return' }, app)).toBeDefined()
    expect(await act({ kind: 'keys', combo: 'mash everything' }, app)).toMatchObject({ manual: true })
    answer = () => ({ err: new Error('gone') })
    expect((await act({ kind: 'keys', combo: '⌘S' }, app)).ok).toBe(false)
  })
})

describe('opening, copying and no app', () => {
  it('opens only what may be opened', async () => {
    expect(await act({ kind: 'open', target: 'https://example.com' }, app)).toEqual({ ok: true })
    expect(shell.openExternal).toHaveBeenCalled()
    expect(await act({ kind: 'open', target: '~/Documents' }, app)).toEqual({ ok: true })
    expect(shell.showItemInFolder).toHaveBeenCalled()
    expect(await act({ kind: 'open', target: 'file:///bin/sh' }, app)).toMatchObject({ ok: false, manual: true })
    expect(await act({ kind: 'open', target: 'Notes' }, app)).toEqual({ ok: true })
    vi.mocked(shell.openPath).mockResolvedValueOnce('failed')
    expect((await act({ kind: 'open', target: 'Notes' }, app)).message).toBe('Otty couldn’t open that app.')
  })

  it('copies anywhere, and without an app leaves the rest to the user', async () => {
    expect(await act({ kind: 'copy', text: 'x' }, null)).toEqual({ ok: true })
    expect((await act({ kind: 'paste', text: 'x' }, null)).message).toContain('Copied')
    expect(await act({ kind: 'keys', combo: '⌘S' }, null)).toMatchObject({ manual: true })
    Object.defineProperty(process, 'platform', { value: 'linux' })
    expect((await act({ kind: 'keys', combo: '⌘S' }, app)).message).toContain('only works on a Mac')
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    expect(execFile).not.toHaveBeenCalled()
  })
})
