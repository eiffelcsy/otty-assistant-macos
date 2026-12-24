// What Otty makes of the Mac helper's answers, and what it asks of it. The helper itself is faked at `execFile`.
import { execFile, spawn } from 'child_process'
import { EventEmitter } from 'events'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FoundTarget } from '../../shared/types'
import { findWords, locate, locateMany, press, readFound, readMany, readPressed, readRecorded, readWatched, readWindow, readWindowOutput, record, setHandsHelper, watch } from '../hands'

vi.mock('child_process', () => ({ execFile: vi.fn(), spawn: vi.fn() }))

const platform = process.platform
let says: { err?: Error; out?: string }
const asked = () => JSON.parse(vi.mocked(execFile).mock.lastCall![1]![1])

beforeAll(() => Object.defineProperty(process, 'platform', { value: 'darwin' }))
afterAll(() => {
  Object.defineProperty(process, 'platform', { value: platform })
  setHandsHelper(() => '')
})
beforeEach(() => {
  setHandsHelper(() => '/bin/otty-hands')
  says = { out: '' }
  vi.mocked(execFile).mockReset().mockImplementation(((_c: string, _a: string[], _o: object, done: (e: Error | null, out: string) => void) => done(says.err ?? null, says.out ?? '')) as never)
})

const box = { x: 1, y: 2, width: 3, height: 4 }
const found: FoundTarget = { ...box, how: 'ax', name: 'Save', role: 'AXButton', pid: 7, press: true }

describe('reading what the helper found', () => {
  it('takes only checked fields', () => {
    expect(readFound(JSON.stringify({ found: { ...box, how: 'menu', name: 'x'.repeat(90), role: 'r', pid: 7, press: true, shortcut: '⌘S', level: 1, other: 1 } }))).toEqual({
      found: { ...box, how: 'menu', name: 'x'.repeat(80), role: 'r', pid: 7, press: true, shortcut: '⌘S', level: 1 }
    })
  })

  it('says why not, and hands back a sound window only', () => {
    expect(readFound('nope')).toEqual({ found: null, why: 'failed' })
    expect(readFound(JSON.stringify({ found: { ...box, width: 0 }, why: 'weird' }))).toEqual({ found: null, why: 'failed' })
    expect(readFound(JSON.stringify({ why: 'no-app', window: { ...box, id: 'x' } }))).toEqual({ found: null, why: 'no-app' })
    expect(readFound(JSON.stringify({ why: 'not-found', window: { ...box, id: 5, pid: 7, secure: true, app: 'Notes', bundle: 'com.apple.Notes' } }))).toEqual({
      found: null,
      why: 'not-found',
      window: { id: 5, ...box, pid: 7, secure: true, app: 'Notes', bundleId: 'com.apple.Notes' }
    })
  })

  it('takes many by place, skipping broken lines', () => {
    const out = readMany([JSON.stringify({ i: 1, found: box }), 'junk', JSON.stringify({ i: 9, found: box })].join('\n'), 2)
    expect(out).toEqual([null, { ...box, how: 'ax' }])
  })

  it('reads a window only when it names an app', () => {
    for (const bad of ['x', '{"pid":1}', '{"pid":"1","app":"a"}', '{"pid":1,"app":""}']) expect(readWindowOutput(bad)).toBeNull()
    expect(readWindowOutput('{"pid":1,"app":"Notes"}')).toEqual({ pid: 1, app: 'Notes', title: '' })
    expect(readWindowOutput(JSON.stringify({ pid: 1, app: 'Safari', title: 't', bundle: 'b', windowId: 2, text: 'words', url: 'u', secure: true }))).toEqual({ pid: 1, app: 'Safari', title: 't', bundleId: 'b', windowId: 2, text: 'words', url: 'u', secure: true })
  })

  it('treats anything unclear as not done and not pressed', () => {
    expect(readWatched('{"state":"moved"}')).toBe('moved')
    expect(readWatched('{"state":"pressed"}')).toBe('failed')
    expect(readWatched('')).toBe('failed')
    expect(readPressed('{"pressed":true}', 'Save')).toEqual({ ok: true, message: 'Otty pressed “Save”.' })
    expect(readPressed('{"why":"changed"}', 'Save').message).toContain('changed since')
    expect(readPressed('', 'Save')).toEqual({ ok: false, message: 'Otty couldn’t press “Save”. This one’s yours to press.' })
  })

  it('takes a recorded click without what was in a secure field', () => {
    expect(readRecorded('x')).toBeNull()
    expect(readRecorded('{"click":{"app":"a"}}')).toBeNull()
    expect(readRecorded('{"end":"timeout"}')).toEqual({ end: 'timeout' })
    expect(readRecorded(JSON.stringify({ click: { app: 'a', role: 'r', name: 'typed', secure: true, typed: 'no', menu: ['File', 3], in: 'x' } }))).toEqual({ click: { app: 'a', bundle: '', role: 'r', at: 0, secure: true, menu: ['File'] } })
    expect(readRecorded(JSON.stringify({ click: { app: 'a', role: 'r', bundle: 'b', at: 5, name: 'Name', field: true, in: ['Toolbar'] } }))).toEqual({ click: { app: 'a', bundle: 'b', role: 'r', at: 5, name: 'Name', field: true, in: ['Toolbar'] } })
  })
})

describe('words read off a window', () => {
  const window = { id: 1, x: 100, y: 0, width: 1000, height: 500, pid: 7 }
  const line = (text: string, x = 0, y = 0) => ({ text, box: { x, y, w: 0.1, h: 0.05 } })

  it('picks the whole line, never a sentence that mentions it', () => {
    expect(findWords([line('Click Save to keep your work'), line('Save', 0.5)], { label: 'save' }, window)).toEqual({ found: { x: 600, y: 0, width: 100, height: 25, how: 'words', name: 'Save', pid: 7 } })
    expect(findWords([line('Save as…')], { label: 'Save' }, window).found).not.toBeNull()
    expect(findWords([line('x')], { label: '…' }, window)).toEqual({ found: null, why: 'not-found' })
    expect(findWords([line('x')], { label: 'Save' }, window)).toEqual({ found: null, why: 'not-found' })
  })

  it('guesses between two only with a word to be near', () => {
    const lines = [line('Edit', 0, 0), line('Edit', 0.8, 0.8), line('Budget', 0.8, 0.7)]
    expect(findWords(lines, { label: 'Edit' }, window)).toEqual({ found: null, why: 'twice' })
    expect(findWords(lines, { label: 'Edit', near: 'budget' }, window).found?.x).toBe(900)
  })
})

describe('asking the helper', () => {
  const target = { label: 'Save', role: 'button' as const, near: 'n', app: 'Notes' }

  it('sends what it knows of the target and the app, and waits longer for a menu', async () => {
    says.out = JSON.stringify({ found: box })
    expect((await locate({ ...target, menu: ['File'] }, { pid: 3 } as never, 9, 1)).found).toMatchObject(box)
    expect(asked()).toEqual({ label: 'Save', role: 'button', menu: ['File'], near: 'n', app: 'Notes', pid: 3, skipPid: 9, wait: 1, timeoutMs: 15_000 })
    await locate({ label: 'Save' }, null, 9)
    expect(asked()).toEqual({ label: 'Save', skipPid: 9 })
  })

  it('keeps what a hung locate-many had printed, and nothing of a failed locate', async () => {
    says = { err: new Error('killed'), out: JSON.stringify({ i: 0, found: box }) }
    expect(await locateMany([{ label: 'A', app: 'Notes', role: 'button', near: 'x' }, { label: 'B', menu: ['File'] }], { pid: 3 } as never, 9)).toEqual([{ ...box, how: 'ax' }, null])
    expect(asked()).toEqual({ targets: [{ label: 'A', role: 'button', near: 'x' }, { label: '' }], app: 'Notes', pid: 3, skipPid: 9 })
    expect(await locate(target, null, 9)).toEqual({ found: null, why: 'failed' })
    expect(await readWindow(9)).toBeNull()
  })

  it('reads a window, one app’s or a peek', async () => {
    says.out = '{"pid":1,"app":"Notes"}'
    expect(await readWindow(9, 4, true)).toMatchObject({ app: 'Notes' })
    expect(asked()).toEqual({ skipPid: 9, pid: 4, peek: true })
  })

  it('watches and presses only the control it found', async () => {
    const signal = new AbortController().signal
    says.out = '{"state":"done"}'
    expect(await watch({ ...target, menu: ['File'] }, { ...found, how: 'menu' }, 9, 1000, signal)).toBe('done')
    expect(asked()).toMatchObject({ menu: ['File'], pid: 7, timeoutMs: 1000, was: { name: 'Save', ...box } })
    await watch({ label: 'Save' }, found, 9, 1000, signal)
    expect(asked()).not.toHaveProperty('menu')
    expect(await watch(target, { ...found, pid: undefined }, 9, 1000, signal)).toBe('failed')
    says.out = '{"pressed":true}'
    expect(await press(target, found, 9)).toMatchObject({ ok: true })
    expect(asked()).toEqual({ label: 'Save', role: 'button', near: 'n', pid: 7, skipPid: 9, was: { name: 'Save', role: 'AXButton' } })
    expect(await press({ label: 'Save' }, found, 9)).toMatchObject({ ok: true })
    vi.mocked(execFile).mockClear()
    expect(await press(target, { ...found, press: false }, 9)).toMatchObject({ ok: false })
    expect(execFile).not.toHaveBeenCalled()
  })

  it('does nothing without a helper', async () => {
    setHandsHelper(() => '')
    expect(await locate(target, null, 9)).toEqual({ found: null, why: 'failed' })
    expect(await locateMany([target], null, 9)).toEqual([null])
    expect(await readWindow(9)).toBeNull()
    expect(await watch(target, found, 9, 1, new AbortController().signal)).toBe('failed')
    expect(await press(target, found, 9)).toMatchObject({ ok: false })
    const onEnd = vi.fn()
    record(9, '', () => {}, onEnd)()
    await Promise.resolve()
    expect(onEnd).toHaveBeenCalledWith('failed')
    expect(execFile).not.toHaveBeenCalled()
  })
})

describe('recording clicks (Teach)', () => {
  const child = () => {
    const c = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stdin: { end: vi.fn() } })
    vi.mocked(spawn).mockReturnValue(c as never)
    return c
  }
  const click = JSON.stringify({ click: { app: 'a', role: 'r' } })

  it('hears each click, across split chunks, and ends once', () => {
    const c = child()
    const onClick = vi.fn()
    const onEnd = vi.fn()
    record(9, 'x', onClick, onEnd)
    c.stdout.emit('data', click.slice(0, 5))
    c.stdout.emit('data', `${click.slice(5)}\njunk\n{"end":"timeout"}\n${click}\n`)
    c.emit('close')
    c.emit('error', new Error('late'))
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onEnd.mock.calls).toEqual([['timeout']])
  })

  it('closes the helper’s input to stop, and hears nothing after', () => {
    const c = child()
    const onClick = vi.fn()
    const onEnd = vi.fn()
    record(9, '', onClick, onEnd)()
    c.stdout.emit('data', `${click}\n`)
    c.emit('close')
    expect(c.stdin.end).toHaveBeenCalled()
    expect(onClick).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
  })
})
