import { app, screen } from 'electron'
import { spawn, type ChildProcessByStdio } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'
import type { Readable, Writable } from 'stream'

export type WindowRect = { x: number; y: number; w: number; h: number; owner: string; layer: number }
export type CaretRect = { x: number; y: number; h: number }
/** D-105: the microphone, camera and full screen, and how long since a key. Never what was typed. */
export type MomentLine = { mic: boolean; camera: boolean; full: boolean; shared: boolean | null; typedMs: number }

export type SensorEvent =
  | { t: 'ptr'; x: number; y: number; buttons: number; ts: number }
  | { t: 'click'; x: number; y: number; ts: number }
  | { t: 'drag'; active: boolean; hasFiles: boolean; hasText: boolean; x: number; y: number; ts: number }
  | { t: 'windows'; rects: WindowRect[] }
  | { t: 'caret'; ok: boolean; x: number; y: number; h: number }
  | { t: 'typing'; active: boolean; ts: number }
  | ({ t: 'moment' } & MomentLine)

export type PointerEvent = { x: number; y: number; buttons: number; ts: number }
export type ClickEvent = { x: number; y: number; ts: number }
export type DragEvent = { active: boolean; hasFiles: boolean; hasText: boolean; x: number; y: number; ts: number }
export type TypingEvent = { active: boolean; ts: number }

export interface PetSensor {
  onPointer(fn: (ev: PointerEvent) => void): () => void
  onClick(fn: (ev: ClickEvent) => void): () => void
  onDrag(fn: (ev: DragEvent) => void): () => void
  onTyping(fn: (ev: TypingEvent) => void): () => void
  queryWindows(): Promise<WindowRect[]>
  queryCaret(): Promise<CaretRect | null>
  queryMoment(): Promise<MomentLine | null>
  /** The microphone, camera or full screen changed. */
  onMoment(fn: () => void): () => void
  setTypingEnabled(enabled: boolean): void
  usingHelper(): boolean
  stop(): void
}

export interface PetSensorOptions {
  platform?: NodeJS.Platform
  binaryPath?: string
  exists?: (p: string) => boolean
  spawnFn?: typeof spawn
  getCursorScreenPoint?: () => { x: number; y: number }
  ppid?: number
  queryTimeoutMs?: number
  pollIntervalMs?: number
}

const DEFAULT_QUERY_TIMEOUT_MS = 1_000
const DEFAULT_POLL_INTERVAL_MS = 50
const MAX_RESPAWN_RETRIES = 2
const RESPAWN_DELAY_MS = 5_000
const QUIT_KILL_TIMEOUT_MS = 250

type HelperChild = ChildProcessByStdio<Writable, Readable, null>

interface PendingQuery<T> {
  resolve: (value: T) => void
  timer: ReturnType<typeof setTimeout>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parseWindowRect(item: unknown): WindowRect | null {
  if (!isRecord(item)) return null
  const { x, y, w, h, owner, layer } = item
  if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(w) || !isFiniteNum(h) || !isFiniteNum(layer)) return null
  if (typeof owner !== 'string') return null
  return { x, y, w, h, owner, layer }
}

/** Parses one NDJSON line from `otty-pet-sensor`, returning null for blank, malformed, or unrecognized lines. */
export function parseSensorLine(line: string): SensorEvent | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!isRecord(parsed) || typeof parsed.t !== 'string') return null

  switch (parsed.t) {
    case 'ptr':
      if (!isFiniteNum(parsed.x) || !isFiniteNum(parsed.y) || !isFiniteNum(parsed.buttons) || !isFiniteNum(parsed.ts)) {
        return null
      }
      return { t: 'ptr', x: parsed.x, y: parsed.y, buttons: parsed.buttons, ts: parsed.ts }
    case 'click':
      if (!isFiniteNum(parsed.x) || !isFiniteNum(parsed.y) || !isFiniteNum(parsed.ts)) return null
      return { t: 'click', x: parsed.x, y: parsed.y, ts: parsed.ts }
    case 'drag':
      if (
        typeof parsed.active !== 'boolean' ||
        typeof parsed.hasFiles !== 'boolean' ||
        typeof parsed.hasText !== 'boolean' ||
        !isFiniteNum(parsed.x) ||
        !isFiniteNum(parsed.y) ||
        !isFiniteNum(parsed.ts)
      ) {
        return null
      }
      return {
        t: 'drag',
        active: parsed.active,
        hasFiles: parsed.hasFiles,
        hasText: parsed.hasText,
        x: parsed.x,
        y: parsed.y,
        ts: parsed.ts
      }
    case 'windows': {
      if (!Array.isArray(parsed.rects)) return null
      const rects: WindowRect[] = []
      for (const item of parsed.rects) {
        const rect = parseWindowRect(item)
        if (!rect) return null
        rects.push(rect)
      }
      return { t: 'windows', rects }
    }
    case 'caret':
      if (typeof parsed.ok !== 'boolean' || !isFiniteNum(parsed.x) || !isFiniteNum(parsed.y) || !isFiniteNum(parsed.h)) {
        return null
      }
      return { t: 'caret', ok: parsed.ok, x: parsed.x, y: parsed.y, h: parsed.h }
    case 'typing':
      if (typeof parsed.active !== 'boolean' || !isFiniteNum(parsed.ts)) return null
      return { t: 'typing', active: parsed.active, ts: parsed.ts }
    case 'moment': {
      const { mic, camera, full, shared, typedMs } = parsed
      if (typeof mic !== 'boolean' || typeof camera !== 'boolean' || typeof full !== 'boolean') return null
      return { t: 'moment', mic, camera, full, shared: typeof shared === 'boolean' ? shared : null, typedMs: isFiniteNum(typedMs) ? typedMs : Number.MAX_SAFE_INTEGER }
    }
    default:
      return null
  }
}

/** Resolves the native `otty-pet-sensor` helper path in packaged and development builds. */
export function helperBinaryPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'bin/otty-pet-sensor') : join(app.getAppPath(), 'build/bin/otty-pet-sensor')
}

/**
 * Starts and supervises the macOS pet sensor helper, routing live input events and one-shot queries with automatic
 * 20 Hz cursor polling fallback when the helper is unavailable or exits.
 */
export function createPetSensor(opts?: PetSensorOptions): PetSensor {
  const platform = opts?.platform ?? process.platform
  const binaryPath = opts?.binaryPath ?? helperBinaryPath()
  const exists = opts?.exists ?? existsSync
  const spawnFn = opts?.spawnFn ?? spawn
  const getCursorScreenPoint = opts?.getCursorScreenPoint ?? (() => screen.getCursorScreenPoint())
  const ppid = opts?.ppid ?? process.pid
  const queryTimeoutMs = opts?.queryTimeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS
  const pollIntervalMs = opts?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS

  const ptrListeners = new Set<(ev: PointerEvent) => void>()
  const clickListeners = new Set<(ev: ClickEvent) => void>()
  const dragListeners = new Set<(ev: DragEvent) => void>()
  const typingListeners = new Set<(ev: TypingEvent) => void>()

  const windowsQueue: PendingQuery<WindowRect[]>[] = []
  const caretQueue: PendingQuery<CaretRect | null>[] = []
  const momentQueue: PendingQuery<MomentLine | null>[] = []
  const momentListeners = new Set<() => void>()
  let lastMoment = 'false,false,false,null'

  let activeChild: HelperChild | null = null
  let stopped = false
  let respawnsUsed = 0
  let respawnTimer: ReturnType<typeof setTimeout> | null = null
  let pollTimer: ReturnType<typeof setInterval> | null = null
  let lastCursor: { x: number; y: number } | null = null
  let typingEnabled: boolean | null = null

  const writeCmd = (child: HelperChild, payload: Record<string, unknown>): boolean => {
    try {
      child.stdin.write(`${JSON.stringify(payload)}\n`)
      return true
    } catch {
      return false
    }
  }

  const flushPendingQueries = (): void => {
    while (windowsQueue.length > 0) {
      const pending = windowsQueue.shift()!
      clearTimeout(pending.timer)
      pending.resolve([])
    }
    while (caretQueue.length > 0) {
      const pending = caretQueue.shift()!
      clearTimeout(pending.timer)
      pending.resolve(null)
    }
    while (momentQueue.length > 0) {
      const pending = momentQueue.shift()!
      clearTimeout(pending.timer)
      pending.resolve(null)
    }
  }

  const stopFallback = (): void => {
    if (pollTimer === null) return
    clearInterval(pollTimer)
    pollTimer = null
    lastCursor = null
  }

  const startFallbackIfNeeded = (): void => {
    if (stopped || activeChild !== null || ptrListeners.size === 0 || pollTimer !== null) return
    lastCursor = null
    pollTimer = setInterval(() => {
      let pt: { x: number; y: number }
      try {
        pt = getCursorScreenPoint()
      } catch {
        return
      }
      if (lastCursor !== null && pt.x === lastCursor.x && pt.y === lastCursor.y) return
      lastCursor = { x: pt.x, y: pt.y }
      const ev: PointerEvent = { x: pt.x, y: pt.y, buttons: 0, ts: Date.now() }
      for (const fn of Array.from(ptrListeners)) fn(ev)
    }, pollIntervalMs)
  }

  const emitEvent = (ev: SensorEvent): void => {
    switch (ev.t) {
      case 'ptr': {
        const payload: PointerEvent = { x: ev.x, y: ev.y, buttons: ev.buttons, ts: ev.ts }
        for (const fn of Array.from(ptrListeners)) fn(payload)
        break
      }
      case 'click': {
        const payload: ClickEvent = { x: ev.x, y: ev.y, ts: ev.ts }
        for (const fn of Array.from(clickListeners)) fn(payload)
        break
      }
      case 'drag': {
        const payload: DragEvent = {
          active: ev.active,
          hasFiles: ev.hasFiles,
          hasText: ev.hasText,
          x: ev.x,
          y: ev.y,
          ts: ev.ts
        }
        for (const fn of Array.from(dragListeners)) fn(payload)
        break
      }
      case 'typing': {
        const payload: TypingEvent = { active: ev.active, ts: ev.ts }
        for (const fn of Array.from(typingListeners)) fn(payload)
        break
      }
      case 'moment': {
        const { t: _t, ...line } = ev
        const pending = momentQueue.shift()
        if (pending) {
          clearTimeout(pending.timer)
          pending.resolve(line)
        }
        const seen = `${line.mic},${line.camera},${line.full},${line.shared}`
        if (seen !== lastMoment) {
          lastMoment = seen
          for (const fn of Array.from(momentListeners)) fn()
        }
        break
      }
      case 'windows': {
        const pending = windowsQueue.shift()
        if (pending) {
          clearTimeout(pending.timer)
          pending.resolve(ev.rects)
        }
        break
      }
      case 'caret': {
        const pending = caretQueue.shift()
        if (pending) {
          clearTimeout(pending.timer)
          pending.resolve(ev.ok ? { x: ev.x, y: ev.y, h: ev.h } : null)
        }
        break
      }
    }
  }

  const scheduleRespawn = (): void => {
    if (stopped || respawnTimer !== null || respawnsUsed >= MAX_RESPAWN_RETRIES) return
    respawnsUsed += 1
    respawnTimer = setTimeout(() => {
      respawnTimer = null
      if (!stopped) startHelper()
    }, RESPAWN_DELAY_MS)
  }

  const handleChildDown = (child: HelperChild): void => {
    if (activeChild !== child) return
    activeChild = null
    flushPendingQueries()
    startFallbackIfNeeded()
    scheduleRespawn()
  }

  const startHelper = (): void => {
    if (stopped || platform !== 'darwin' || !exists(binaryPath)) {
      startFallbackIfNeeded()
      return
    }

    let child: HelperChild
    try {
      child = spawnFn(binaryPath, ['--ppid', String(ppid)], { stdio: ['pipe', 'pipe', 'ignore'] })
    } catch {
      startFallbackIfNeeded()
      scheduleRespawn()
      return
    }

    activeChild = child
    stopFallback()

    let stdoutBuf = ''
    child.stdin.on('error', () => {})
    child.stdout.on('data', (chunk: Buffer | string) => {
      stdoutBuf += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
      let nl = stdoutBuf.indexOf('\n')
      while (nl !== -1) {
        const line = stdoutBuf.slice(0, nl)
        stdoutBuf = stdoutBuf.slice(nl + 1)
        const ev = parseSensorLine(line)
        if (ev) emitEvent(ev)
        nl = stdoutBuf.indexOf('\n')
      }
    })
    child.on('error', () => handleChildDown(child))
    child.on('exit', () => handleChildDown(child))
    child.on('close', () => handleChildDown(child))

    if (typingEnabled !== null) {
      writeCmd(child, { cmd: 'typing', enabled: typingEnabled })
    }
  }

  const enqueueQuery = <T>(
    cmd: 'windows' | 'caret' | 'moment',
    queue: PendingQuery<T>[],
    fallbackValue: T
  ): Promise<T> => {
    if (stopped || !activeChild) return Promise.resolve(fallbackValue)
    const child = activeChild
    return new Promise((resolve) => {
      const entry: PendingQuery<T> = {
        resolve,
        timer: setTimeout(() => {
          const idx = queue.indexOf(entry)
          queue.splice(idx, 1)
          resolve(fallbackValue)
        }, queryTimeoutMs)
      }
      queue.push(entry)
      if (!writeCmd(child, { cmd })) {
        queue.pop()
        clearTimeout(entry.timer)
        resolve(fallbackValue)
      }
    })
  }

  const subscribe = <T>(set: Set<(ev: T) => void>, fn: (ev: T) => void, onMembershipChange?: () => void): (() => void) => {
    if (stopped) return () => {}
    set.add(fn)
    onMembershipChange?.()
    return () => {
      set.delete(fn)
      onMembershipChange?.()
    }
  }

  startHelper()

  return {
    onPointer(fn) {
      return subscribe(ptrListeners, fn, () => {
        if (ptrListeners.size > 0) startFallbackIfNeeded()
        else stopFallback()
      })
    },
    onClick(fn) {
      return subscribe(clickListeners, fn)
    },
    onDrag(fn) {
      return subscribe(dragListeners, fn)
    },
    onTyping(fn) {
      return subscribe(typingListeners, fn)
    },
    queryWindows() {
      return enqueueQuery('windows', windowsQueue, [])
    },
    queryCaret() {
      return enqueueQuery('caret', caretQueue, null)
    },
    queryMoment() {
      return enqueueQuery('moment', momentQueue, null)
    },
    onMoment(fn) {
      return subscribe(momentListeners, fn)
    },
    setTypingEnabled(enabled) {
      typingEnabled = enabled
      if (!stopped && activeChild) writeCmd(activeChild, { cmd: 'typing', enabled })
    },
    usingHelper() {
      return activeChild !== null
    },
    stop() {
      if (stopped) return
      stopped = true
      if (respawnTimer !== null) {
        clearTimeout(respawnTimer)
        respawnTimer = null
      }
      stopFallback()
      ptrListeners.clear()
      clickListeners.clear()
      dragListeners.clear()
      typingListeners.clear()
      momentListeners.clear()
      flushPendingQueries()

      const child = activeChild
      activeChild = null
      if (!child) return

      writeCmd(child, { cmd: 'quit' })
      const killTimer = setTimeout(() => {
        try {
          child.kill()
        } catch {
          // ignore already exited child
        }
      }, QUIT_KILL_TIMEOUT_MS)
      killTimer.unref?.()
      const clearKill = (): void => clearTimeout(killTimer)
      child.once('exit', clearKill)
      child.once('close', clearKill)
    }
  }
}
