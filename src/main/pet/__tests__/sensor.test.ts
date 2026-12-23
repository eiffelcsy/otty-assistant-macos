import type { spawn } from 'child_process'
import { EventEmitter } from 'events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMock = vi.hoisted(() => ({
  app: {
    isPackaged: false,
    getAppPath: () => '/dev/otty-app'
  },
  screen: {
    getCursorScreenPoint: vi.fn(() => ({ x: 42, y: 84 }))
  }
}))

vi.mock('electron', () => electronMock)

import { createPetSensor, helperBinaryPath, parseSensorLine } from '../sensor'

class MockChild extends EventEmitter {
  stdin = Object.assign(new EventEmitter(), {
    writes: [] as string[],
    throwOnWrite: false,
    write: vi.fn((chunk: string) => {
      if (this.stdin.throwOnWrite) throw new Error('EPIPE')
      this.stdin.writes.push(chunk)
      return true
    })
  })
  stdout = new EventEmitter()
  kill = vi.fn(() => true)
}

beforeEach(() => {
  vi.useFakeTimers()
  electronMock.app.isPackaged = false
  electronMock.screen.getCursorScreenPoint.mockReset()
  electronMock.screen.getCursorScreenPoint.mockReturnValue({ x: 42, y: 84 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('parseSensorLine', () => {
  it('reads the moment line, with screen sharing unknown (D-105)', () => {
    expect(parseSensorLine('{"t":"moment","mic":true,"camera":false,"full":false,"shared":null,"typedMs":900}')).toEqual({ t: 'moment', mic: true, camera: false, full: false, shared: null, typedMs: 900 })
    expect(parseSensorLine('{"t":"moment","mic":"yes","camera":false,"full":false}')).toBeNull()
  })

  it('parses valid events of every kind and trims whitespace', () => {
    expect(parseSensorLine('  {"t":"ptr","x":10,"y":20,"buttons":1,"ts":100}\r\n')).toEqual({
      t: 'ptr',
      x: 10,
      y: 20,
      buttons: 1,
      ts: 100
    })
    expect(parseSensorLine('{"t":"click","x":5,"y":6,"ts":200}')).toEqual({ t: 'click', x: 5, y: 6, ts: 200 })
    expect(
      parseSensorLine('{"t":"drag","active":true,"hasFiles":false,"hasText":true,"x":1,"y":2,"ts":300}')
    ).toEqual({ t: 'drag', active: true, hasFiles: false, hasText: true, x: 1, y: 2, ts: 300 })
    expect(
      parseSensorLine('{"t":"windows","rects":[{"x":0,"y":0,"w":100,"h":200,"owner":"Finder","layer":0}]}')
    ).toEqual({ t: 'windows', rects: [{ x: 0, y: 0, w: 100, h: 200, owner: 'Finder', layer: 0 }] })
    expect(parseSensorLine('{"t":"windows","rects":[]}')).toEqual({ t: 'windows', rects: [] })
    expect(parseSensorLine('{"t":"caret","ok":true,"x":12,"y":34,"h":16}')).toEqual({
      t: 'caret',
      ok: true,
      x: 12,
      y: 34,
      h: 16
    })
    expect(parseSensorLine('{"t":"caret","ok":false,"x":0,"y":0,"h":0}')).toEqual({
      t: 'caret',
      ok: false,
      x: 0,
      y: 0,
      h: 0
    })
    expect(parseSensorLine('{"t":"typing","active":true,"ts":400}')).toEqual({ t: 'typing', active: true, ts: 400 })
  })

  it('returns null for blank, non-JSON, non-object, unknown type, or invalid fields', () => {
    expect(parseSensorLine('')).toBeNull()
    expect(parseSensorLine('   \n')).toBeNull()
    expect(parseSensorLine('not-json')).toBeNull()
    expect(parseSensorLine('null')).toBeNull()
    expect(parseSensorLine('[]')).toBeNull()
    expect(parseSensorLine('{}')).toBeNull()
    expect(parseSensorLine('{"t":"unknown"}')).toBeNull()

    expect(parseSensorLine('{"t":"ptr","x":1,"y":2,"buttons":"1","ts":3}')).toBeNull()
    expect(parseSensorLine('{"t":"ptr","x":null,"y":2,"buttons":0,"ts":3}')).toBeNull()
    expect(parseSensorLine('{"t":"click","x":1,"y":2}')).toBeNull()
    expect(parseSensorLine('{"t":"drag","active":"yes","hasFiles":false,"hasText":false,"x":1,"y":2,"ts":3}')).toBeNull()
    expect(parseSensorLine('{"t":"drag","active":true,"hasFiles":false,"hasText":false,"x":1,"y":2,"ts":"bad"}')).toBeNull()
    expect(parseSensorLine('{"t":"windows","rects":"bad"}')).toBeNull()
    expect(parseSensorLine('{"t":"windows","rects":[null]}')).toBeNull()
    expect(parseSensorLine('{"t":"windows","rects":[{"x":0,"y":0,"w":10,"h":10,"owner":123,"layer":0}]}')).toBeNull()
    expect(parseSensorLine('{"t":"windows","rects":[{"x":0,"y":0,"w":10,"h":"bad","owner":"App","layer":0}]}')).toBeNull()
    expect(parseSensorLine('{"t":"caret","ok":"true","x":0,"y":0,"h":0}')).toBeNull()
    expect(parseSensorLine('{"t":"caret","ok":true,"x":0,"y":0}')).toBeNull()
    expect(parseSensorLine('{"t":"typing","active":1,"ts":10}')).toBeNull()
    expect(parseSensorLine('{"t":"typing","active":true,"ts":"10"}')).toBeNull()
  })
})

describe('helperBinaryPath', () => {
  it('resolves dev and packaged paths', () => {
    electronMock.app.isPackaged = false
    expect(helperBinaryPath()).toBe('/dev/otty-app/build/bin/otty-pet-sensor')

    const prevResources = process.resourcesPath
    Object.defineProperty(process, 'resourcesPath', { value: '/Applications/Otty.app/Contents/Resources', configurable: true })
    electronMock.app.isPackaged = true
    expect(helperBinaryPath()).toBe('/Applications/Otty.app/Contents/Resources/bin/otty-pet-sensor')
    Object.defineProperty(process, 'resourcesPath', { value: prevResources, configurable: true })
  })
})

describe('createPetSensor with helper', () => {
  it('spawns helper, routes buffered events, handles queries FIFO & timeouts, and stops cleanly', async () => {
    const child = new MockChild()
    const spawnFn = vi.fn(() => child) as unknown as typeof spawn

    const sensor = createPetSensor({
      platform: 'darwin',
      binaryPath: '/bin/otty-pet-sensor',
      exists: () => true,
      spawnFn,
      ppid: 9999,
      queryTimeoutMs: 500
    })

    expect(sensor.usingHelper()).toBe(true)
    expect(spawnFn).toHaveBeenCalledWith('/bin/otty-pet-sensor', ['--ppid', '9999'], { stdio: ['pipe', 'pipe', 'ignore'] })

    const ptrs: unknown[] = []
    const clicks: unknown[] = []
    const drags: unknown[] = []
    const typings: unknown[] = []
    const unsubPtr = sensor.onPointer((e) => ptrs.push(e))
    sensor.onClick((e) => clicks.push(e))
    sensor.onDrag((e) => drags.push(e))
    sensor.onTyping((e) => typings.push(e))

    // Partial chunk + malformed line + valid string & buffer chunks
    child.stdout.emit('data', Buffer.from('{"t":"ptr","x":1,"y":2,'))
    child.stdout.emit('data', Buffer.from('"buttons":0,"ts":10}\nbad-json\n{"t":"click","x":3,"y":4,"ts":20}\n'))
    child.stdout.emit('data', '{"t":"drag","active":true,"hasFiles":true,"hasText":false,"x":5,"y":6,"ts":30}\n')
    child.stdout.emit('data', '{"t":"typing","active":true,"ts":40}\n')

    expect(ptrs).toEqual([{ x: 1, y: 2, buttons: 0, ts: 10 }])
    expect(clicks).toEqual([{ x: 3, y: 4, ts: 20 }])
    expect(drags).toEqual([{ active: true, hasFiles: true, hasText: false, x: 5, y: 6, ts: 30 }])
    expect(typings).toEqual([{ active: true, ts: 40 }])

    unsubPtr()
    child.stdout.emit('data', '{"t":"ptr","x":9,"y":9,"buttons":0,"ts":50}\n')
    expect(ptrs).toHaveLength(1)

    sensor.setTypingEnabled(true)
    expect(child.stdin.writes.at(-1)).toBe('{"cmd":"typing","enabled":true}\n')

    // FIFO queries for windows & caret
    const w1 = sensor.queryWindows()
    const w2 = sensor.queryWindows()
    const c1 = sensor.queryCaret()
    const c2 = sensor.queryCaret()
    expect(child.stdin.writes.slice(-4)).toEqual([
      '{"cmd":"windows"}\n',
      '{"cmd":"windows"}\n',
      '{"cmd":"caret"}\n',
      '{"cmd":"caret"}\n'
    ])

    child.stdout.emit('data', '{"t":"windows","rects":[{"x":1,"y":2,"w":3,"h":4,"owner":"Notes","layer":0}]}\n')
    child.stdout.emit('data', '{"t":"windows","rects":[]}\n')
    child.stdout.emit('data', '{"t":"caret","ok":true,"x":50,"y":60,"h":18}\n')
    child.stdout.emit('data', '{"t":"caret","ok":false,"x":0,"y":0,"h":0}\n')

    expect(await w1).toEqual([{ x: 1, y: 2, w: 3, h: 4, owner: 'Notes', layer: 0 }])
    expect(await w2).toEqual([])
    expect(await c1).toEqual({ x: 50, y: 60, h: 18 })
    expect(await c2).toBeNull()

    // Unsolicited windows/caret replies with empty queue are safely ignored, and stdin errors are swallowed
    child.stdout.emit('data', '{"t":"windows","rects":[]}\n{"t":"caret","ok":false,"x":0,"y":0,"h":0}\n')
    child.stdin.emit('error', new Error('EPIPE'))

    // Query timeouts
    const wTimeout = sensor.queryWindows()
    const cTimeout = sensor.queryCaret()
    vi.advanceTimersByTime(500)
    expect(await wTimeout).toEqual([])
    expect(await cTimeout).toBeNull()

    // EPIPE on write returns fallback immediately
    child.stdin.throwOnWrite = true
    expect(await sensor.queryWindows()).toEqual([])
    expect(await sensor.queryCaret()).toBeNull()
    child.stdin.throwOnWrite = false

    // Clean stop: child doesn't exit -> kill after timeout (and kill throwing is ignored)
    child.kill.mockImplementationOnce(() => {
      throw new Error('ESRCH')
    })
    sensor.stop()
    sensor.stop() // idempotent
    sensor.setTypingEnabled(false) // no-op when stopped
    expect(sensor.usingHelper()).toBe(false)
    expect(child.stdin.writes.at(-1)).toBe('{"cmd":"quit"}\n')
    expect(child.kill).not.toHaveBeenCalled()
    vi.advanceTimersByTime(250)
    expect(child.kill).toHaveBeenCalledTimes(1)

    // Subscribing or querying after stop is a safe no-op
    const postStopUnsub = sensor.onPointer(vi.fn())
    postStopUnsub()
    expect(await sensor.queryWindows()).toEqual([])
    expect(await sensor.queryCaret()).toBeNull()
  })

  it('does not call kill on stop if child exits before kill timeout', () => {
    const child = new MockChild()
    const spawnFn = vi.fn(() => child) as unknown as typeof spawn

    const sensor = createPetSensor({
      platform: 'darwin',
      binaryPath: '/bin/otty-pet-sensor',
      exists: () => true,
      spawnFn
    })

    sensor.stop()
    child.emit('exit', 0)
    vi.advanceTimersByTime(500)
    expect(child.kill).not.toHaveBeenCalled()
  })
})

describe('createPetSensor fallback & respawn supervision', () => {
  it('falls back to 20Hz cursor polling when non-darwin or binary missing, polling only with pointer listeners', async () => {
    let cursor = { x: 100, y: 200 }
    const getCursor = vi.fn(() => cursor)

    const sensor = createPetSensor({
      platform: 'linux',
      binaryPath: '/bin/missing',
      exists: () => false,
      getCursorScreenPoint: getCursor,
      pollIntervalMs: 50
    })

    expect(sensor.usingHelper()).toBe(false)
    expect(await sensor.queryWindows()).toEqual([])
    expect(await sensor.queryCaret()).toBeNull()

    // No pointer listener -> no polling
    vi.advanceTimersByTime(500)
    expect(getCursor).not.toHaveBeenCalled()

    const events: unknown[] = []
    const unsub = sensor.onPointer((ev) => events.push(ev))

    vi.advanceTimersByTime(50)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ x: 100, y: 200, buttons: 0 })

    // Stationary cursor -> no extra emit
    vi.advanceTimersByTime(100)
    expect(events).toHaveLength(1)

    // Moved cursor -> emits
    cursor = { x: 150, y: 250 }
    vi.advanceTimersByTime(50)
    expect(events).toHaveLength(2)
    expect(events[1]).toMatchObject({ x: 150, y: 250, buttons: 0 })

    // Transient error in getCursorScreenPoint is ignored
    getCursor.mockImplementationOnce(() => {
      throw new Error('screen unavailable')
    })
    vi.advanceTimersByTime(50)
    expect(events).toHaveLength(2)

    // Unsubscribing stops polling
    unsub()
    getCursor.mockClear()
    vi.advanceTimersByTime(500)
    expect(getCursor).not.toHaveBeenCalled()

    sensor.stop()
  })

  it('uses default Electron screen fallback cleanly when getCursorScreenPoint is omitted', () => {
    const sensor = createPetSensor({
      platform: 'win32',
      binaryPath: '/bin/missing',
      exists: () => false
    })
    const fn = vi.fn()
    sensor.onPointer(fn)
    vi.advanceTimersByTime(50)
    expect(electronMock.screen.getCursorScreenPoint).toHaveBeenCalled()
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ x: 42, y: 84, buttons: 0 }))
    sensor.stop()
  })

  it('flushes pending queries, falls back on exit, and rate-limits respawns to max 2 retries 5s apart', async () => {
    const children: MockChild[] = []
    const spawnFn = vi.fn(() => {
      const c = new MockChild()
      children.push(c)
      return c
    }) as unknown as typeof spawn

    let cursor = { x: 10, y: 20 }
    const sensor = createPetSensor({
      platform: 'darwin',
      binaryPath: '/bin/otty-pet-sensor',
      exists: () => true,
      spawnFn,
      getCursorScreenPoint: () => cursor
    })

    const ptrs: unknown[] = []
    sensor.onPointer((e) => ptrs.push(e))
    sensor.setTypingEnabled(false)

    // Pending queries should resolve cleanly on unexpected crash; duplicate exit/close is ignored
    const pendingWin = sensor.queryWindows()
    const pendingCaret = sensor.queryCaret()
    children[0].emit('exit', 1)
    children[0].emit('close', 1)
    expect(await pendingWin).toEqual([])
    expect(await pendingCaret).toBeNull()
    expect(sensor.usingHelper()).toBe(false)

    // Fallback polling runs during the 5s backoff
    vi.advanceTimersByTime(50)
    expect(ptrs).toHaveLength(1)
    vi.advanceTimersByTime(4_949)
    expect(spawnFn).toHaveBeenCalledTimes(1)

    // Retry 1 at 5s re-sends typing setting and stops fallback polling
    vi.advanceTimersByTime(1)
    expect(spawnFn).toHaveBeenCalledTimes(2)
    expect(sensor.usingHelper()).toBe(true)
    expect(children[1].stdin.writes).toContain('{"cmd":"typing","enabled":false}\n')
    cursor = { x: 99, y: 99 }
    vi.advanceTimersByTime(200)
    expect(ptrs).toHaveLength(1) // no fallback polling while helper is active

    // Retry 1 emits error -> retry 2 after 5s
    children[1].emit('error', new Error('boom'))
    expect(sensor.usingHelper()).toBe(false)
    vi.advanceTimersByTime(5_000)
    expect(spawnFn).toHaveBeenCalledTimes(3)

    // Retry 2 closes -> retries exhausted, stays on cursor fallback permanently
    children[2].emit('close', 1)
    expect(sensor.usingHelper()).toBe(false)
    vi.advanceTimersByTime(20_000)
    expect(spawnFn).toHaveBeenCalledTimes(3)

    sensor.stop()
  })

  it('handles synchronous spawn errors and cancels pending respawn on stop', () => {
    const spawnFn = vi.fn(() => {
      throw new Error('spawn failed')
    }) as unknown as typeof spawn

    const sensor = createPetSensor({
      platform: 'darwin',
      binaryPath: '/bin/otty-pet-sensor',
      exists: () => true,
      spawnFn,
      getCursorScreenPoint: () => ({ x: 1, y: 1 })
    })

    expect(sensor.usingHelper()).toBe(false)
    expect(spawnFn).toHaveBeenCalledTimes(1)

    // Stop cancels scheduled respawn
    sensor.stop()
    vi.advanceTimersByTime(10_000)
    expect(spawnFn).toHaveBeenCalledTimes(1)
  })
})
