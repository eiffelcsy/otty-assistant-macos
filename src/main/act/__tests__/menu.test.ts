import { beforeEach, expect, it, vi } from 'vitest'

const execFile = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ clipboard: {}, shell: {} }))
vi.mock('child_process', () => ({ execFile }))
vi.mock('../../capture', () => ({}))

const { act } = await import('..')

const fail = (err: object) => execFile.mockImplementation((_file: string, _args: string[], _opts: object, done: (e: object) => void) => done(err))
const click = (item: string) => act({ kind: 'menu', path: ['File', item] }, { name: 'Pages' })

beforeEach(() => {
  execFile.mockReset()
  vi.stubGlobal('process', { ...process, platform: 'darwin' })
})

it('tries the other dots once, and a name without dots only once', async () => {
  fail(new Error('no such item'))
  expect(await click('Export…')).toMatchObject({ ok: false, manual: true })
  expect(execFile.mock.calls.map(([, args]) => args.at(-1))).toEqual(['Export…', 'Export...'])
  execFile.mockClear()
  await click('Send')
  expect(execFile).toHaveBeenCalledTimes(1)
})

it('never clicks again after a timeout, which may have worked', async () => {
  fail(Object.assign(new Error('timed out'), { killed: true }))
  expect(await click('Export…')).toMatchObject({ ok: false, message: expect.stringContaining('Check whether it worked') })
  expect(execFile).toHaveBeenCalledTimes(1)
})
