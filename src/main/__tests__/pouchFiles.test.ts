// A kept thing as a real file: made before the drag, in its own private folder, and gone ten minutes later.
import { existsSync, readFileSync, statSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareDrag, saveKept, startDrag } from '../pouchFiles'

const kept = vi.fn()
const alarms: { at: number | null; ring: () => void }[] = []
vi.mock('../brain', () => ({ brain: { kept: (id: string, i: number) => kept(id, i) } }))
vi.mock('../scheduler', () => ({ scheduler: {} }))
vi.mock('../../core/runs/scheduler', () => ({
  alarm: (_s: unknown, _n: string, ring: () => void) => {
    const a = { at: null as number | null, ring }
    alarms.push(a)
    return (at: number | null) => (a.at = at)
  }
}))
vi.mock('../draw', () => ({ drawingBytes: vi.fn(async (d) => d ?? null) }))
const save = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => 'saved'))
vi.mock('../docExport', () => ({ save }))
const icon = vi.hoisted(() => ({ empty: false, resize: vi.fn(() => 'small') }))
vi.mock('electron', () => ({
  app: { once: vi.fn(), getFileIcon: vi.fn(async () => 'file-icon') },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => icon.empty, getSize: () => ({ width: 10, height: 20 }), resize: icon.resize }) }
}))

const sender = { startDrag: vi.fn(), getZoomFactor: () => 2, capturePage: vi.fn(async () => ({ isEmpty: () => false, getSize: () => ({ width: 40, height: 20 }), resize: icon.resize })) }
const drag = async (id: string, extras: unknown = {}) => {
  const ok = await prepareDrag(id, 0, extras, sender as never)
  if (ok) startDrag(id, 0, sender as never)
  return ok ? (sender.startDrag.mock.lastCall![0] as { file: string; icon: unknown }) : null
}

beforeEach(() => {
  vi.clearAllMocks()
  icon.empty = false
  kept.mockResolvedValue({ name: 'Trip', ext: 'md', bytes: 'words' })
})

describe('dragging a kept thing out', () => {
  it('writes a file only the user can read, and deletes it after ten minutes', async () => {
    const got = (await drag('a'))!
    expect(readFileSync(got.file, 'utf8')).toBe('words')
    expect(statSync(got.file).mode & 0o777).toBe(0o600)
    expect(got.icon).toBe('file-icon')
    expect((await drag('a'))!.file).toBe(got.file)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60_000 })
    alarms[0].ring()
    vi.useRealTimers()
    expect(existsSync(got.file)).toBe(false)
    sender.startDrag.mockClear()
    startDrag('a', 0, sender as never)
    expect(sender.startDrag).not.toHaveBeenCalled()
  })

  it('pictures the drag from the picture itself, or the card on screen', async () => {
    kept.mockResolvedValue({ name: 'P', ext: 'png', bytes: 'png' })
    expect((await drag('p'))!.icon).toBe('small')
    expect(icon.resize).toHaveBeenLastCalledWith({ height: 96 })
    await drag('p', { rect: { x: 1, y: 1, width: 5, height: 5 } })
    expect(sender.capturePage).toHaveBeenCalledWith({ x: 2, y: 2, width: 10, height: 10 })
    expect(icon.resize).toHaveBeenLastCalledWith({ width: 96 })
    icon.empty = true
    expect((await drag('p'))!.icon).toBe('file-icon')
  })

  it('draws a drawing first, and does nothing for a thing that’s gone', async () => {
    kept.mockResolvedValue({ name: 'D', ext: 'png', drawing: true })
    expect(await drag('d')).toBeNull()
    expect(await drag('d', { drawing: 'pixels' })).not.toBeNull()
    kept.mockResolvedValue(null)
    expect(await drag('gone', null)).toBeNull()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    kept.mockRejectedValue(new Error('no'))
    expect(await drag('x')).toBeNull()
    expect(await saveKept('x', 0, {}, null)).toBe('failed')
    error.mockRestore()
  })

  it('saves through the same save panel', async () => {
    expect(await saveKept('a', 0, undefined, null)).toBe('saved')
    expect(save.mock.lastCall!.slice(1, 4)).toEqual(['Trip', 'md', 'MD'])
    expect(await (save.mock.lastCall![4] as () => Promise<string>)()).toBe('words')
    kept.mockResolvedValue(null)
    expect(await saveKept('a', 0, {}, null)).toBe('failed')
  })
})
