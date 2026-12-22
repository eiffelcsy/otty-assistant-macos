// Otty's rig (D-95): the Rive runtime and otty.riv both come from our own bundle as bytes, so nothing is fetched
// (Rive would otherwise load its WebAssembly from a CDN). Loaded lazily, only by components/RigOtty.tsx.
import { EventType, Fit, Layout, Rive, RuntimeLoader, type ViewModelInstance } from '@rive-app/canvas-lite'
import wasm from '@rive-app/canvas-lite/rive.wasm?inline'
import riv from '../assets/otty/otty.riv?inline'
import type { RigEmote, RigMood } from '../../../shared/ottyMood'

export type { RigEmote, RigMood }

export interface RigCapabilities {
  /** True when the loaded .riv exposes the `mood` enum; false on older stand-in builds. */
  mood: boolean
}

export interface StartRigOptions {
  artboard?: string
  stateMachine?: string
  /** Target frame rate while resting/idle (NFR-3, see D-95's measurements). Defaults to 10 fps. */
  idleFps?: number
}

let cachedWasm: ArrayBuffer | null = null
let cachedRiv: ArrayBuffer | null = null

function bytes(dataUrl: string): ArrayBuffer {
  const text = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i)
  return out.buffer
}

function rivBuffer(): ArrayBuffer {
  return (cachedRiv ??= bytes(riv)).slice(0)
}

RuntimeLoader.setWasmBinary((cachedWasm ??= bytes(wasm)))

export interface Rig {
  /** Where Otty should look, -1..1 each way from the face; eased here, a little late, like attention. */
  look(x: number, y: number): void
  /** Sets the active mood when the loaded .riv supports the `mood` enum. */
  mood(mood: RigMood): void
  /** Fires an emote trigger when present on the loaded .riv (buffers until loaded). */
  emote(name: RigEmote): void
  /** Heart-heart shortcut. */
  heart(): void
  /** Updates a numeric ViewModel property (e.g., energy, swimSpeed, turn). */
  setNumber(name: string, value: number): void
  /** Called after every frame, with the canvas drawn: the underwater copy draws from it. */
  onFrame(fn: (() => void) | null): void
  pause(paused: boolean): void
  /** Settled into its slow idle breath, not just between frames: the water's costly filter can wait it out. */
  onRest(fn: ((resting: boolean) => void) | null): void
  stop(): void
}

/** Eased this much of the way each frame, so a glance takes about half a second to land. */
const EASE = 0.08
const ACTIVE_BOOST_MS = 3_500
const ACTIVE_MOODS = new Set<RigMood>(['working', 'munch', 'hungry', 'caught', 'happy'])

export function startRig(canvas: HTMLCanvasElement, ready: (caps: RigCapabilities) => void, failed: () => void, options: StartRigOptions = {}): Rig {
  const { artboard = 'Float', stateMachine = 'Otty', idleFps = 10 } = options
  let vm: ViewModelInstance | null = null
  let frame: (() => void) | null = null
  let wantedMood: RigMood = 'idle'
  let pendingEmote: RigEmote | null = null
  const pendingNumbers: Record<string, number> = {}
  let paused = false
  let loaded = false
  let stopped = false
  let boostUntil = 0
  let swimSpeed = 0
  let throttleTimer: ReturnType<typeof setTimeout> | null = null
  const target = { x: 0, y: 0 }
  const now = { x: 0, y: 0 }

  const isActive = (): boolean =>
    idleFps >= 60 ||
    Date.now() < boostUntil ||
    ACTIVE_MOODS.has(wantedMood) ||
    swimSpeed > 0.5 ||
    Math.abs(target.x - now.x) > 0.005 ||
    Math.abs(target.y - now.y) > 0.005

  const clearThrottle = (): void => {
    if (throttleTimer) {
      clearTimeout(throttleTimer)
      throttleTimer = null
    }
  }

  const wakeActive = (ms = ACTIVE_BOOST_MS): void => {
    setLowRes(false)
    boostUntil = Math.max(boostUntil, Date.now() + ms)
    if (loaded && !effectivelyPaused() && !stopped) {
      clearThrottle()
      rive.startRendering()
    }
  }

  const applyMood = (next: RigMood): void => {
    const prop = vm?.enum('mood')
    if (prop) prop.value = next
  }

  const applyNumber = (name: string, value: number): void => {
    const prop = vm?.number(name)
    if (prop) prop.value = value
  }

  let ro: ResizeObserver | null = null
  let hiddenByLayout = canvas.clientWidth === 0 || canvas.clientHeight === 0
  let lastW = 0
  let lastH = 0
  let resizeRaf: number | null = null
  /** At rest, a small breathing otter at 1x looks the same as at 2x and costs a quarter of the pixels. */
  let lowRes = false
  let onRest: ((resting: boolean) => void) | null = null
  const syncSize = (): void => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    hiddenByLayout = w === 0 || h === 0
    if (stopped || hiddenByLayout || (w === lastW && h === lastH)) return
    lastW = w
    lastH = h
    rive.resizeDrawingSurfaceToCanvas(lowRes ? 1 : undefined)
  }
  const setLowRes = (on: boolean): void => {
    if (on === lowRes) return
    lowRes = on
    lastW = -1 // forces syncSize to redraw at the new ratio
    syncSize()
    onRest?.(on)
  }

  const effectivelyPaused = (): boolean => paused || hiddenByLayout

  const rive = new Rive({
    canvas,
    buffer: rivBuffer(),
    artboard,
    stateMachines: stateMachine,
    autoplay: true,
    autoBind: true,
    enableRiveAssetCDN: false,
    layout: new Layout({ fit: Fit.Contain }),
    onLoad: () => {
      if (stopped) return
      loaded = true
      syncSize()
      if (effectivelyPaused()) rive.stopRendering()
      if (typeof ResizeObserver === 'function') {
        ro = new ResizeObserver(() => {
          const wasHidden = hiddenByLayout
          syncSize()
          if (hiddenByLayout) {
            clearThrottle()
            if (loaded) rive.stopRendering()
            return
          }
          if (wasHidden && !paused && !stopped) wakeActive(400)
          else if (loaded && !effectivelyPaused() && !stopped && resizeRaf === null) {
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = null
              if (loaded && !effectivelyPaused() && !stopped) rive.drawFrame()
            })
          }
        })
        ro.observe(canvas)
      }
      vm = rive.viewModelInstance
      const hasMood = !!vm?.enum('mood')
      if (hasMood) applyMood(wantedMood)
      for (const [k, v] of Object.entries(pendingNumbers)) applyNumber(k, v)
      if (pendingEmote) {
        vm?.trigger(pendingEmote)?.trigger()
        pendingEmote = null
        wakeActive()
      }
      if (effectivelyPaused() && !hiddenByLayout) {
        rive.drawFrame()
        rive.stopRendering()
      }
      ready({ mood: hasMood })
    },
    onLoadError: failed
  })

  rive.on(EventType.Advance, (ev) => {
    if (stopped) return
    const dt = typeof ev?.data === 'number' ? ev.data : 0
    if (vm && (Math.abs(target.x - now.x) > 0.001 || Math.abs(target.y - now.y) > 0.001)) {
      now.x += (target.x - now.x) * EASE
      now.y += (target.y - now.y) * EASE
      const lx = vm.number('lookX')
      const ly = vm.number('lookY')
      if (lx) lx.value = now.x * 100
      if (ly) ly.value = now.y * 100
    }
    if (dt > 0) frame?.()
    // Rive starts itself again after loading or a resize, so a paused rig is stopped here too, not only in pause().
    if (dt > 0 && (effectivelyPaused() || !isActive())) {
      // Stop the 60 Hz rAF loop right after draw() finishes and schedule the next low-rate idle tick.
      queueMicrotask(() => {
        if (stopped || (!effectivelyPaused() && isActive())) return
        rive.stopRendering()
        if (!effectivelyPaused() && !throttleTimer) {
          setLowRes(true)
          const interval = Math.max(16, Math.round(1000 / Math.max(1, idleFps)))
          throttleTimer = setTimeout(() => {
            throttleTimer = null
            if (!stopped && !effectivelyPaused()) rive.startRendering()
          }, interval)
        }
      })
    }
  })

  return {
    look: (x, y) => {
      const nx = Math.max(-1, Math.min(1, x))
      const ny = Math.max(-1, Math.min(1, y))
      if (Math.abs(nx - target.x) < 0.002 && Math.abs(ny - target.y) < 0.002) return
      target.x = nx
      target.y = ny
      wakeActive(900)
    },
    mood: (next) => {
      if (next !== wantedMood) wakeActive(800)
      wantedMood = next
      applyMood(next)
    },
    emote: (name) => {
      wakeActive()
      if (!vm) {
        pendingEmote = name
        return
      }
      vm.trigger(name)?.trigger()
    },
    heart: () => {
      wakeActive()
      if (!vm) {
        pendingEmote = 'heart'
        return
      }
      vm.trigger('heart')?.trigger()
    },
    setNumber: (name, value) => {
      pendingNumbers[name] = value
      if (name === 'swimSpeed') {
        swimSpeed = value
        if (value > 0.5 && !effectivelyPaused() && !stopped) wakeActive(400)
      }
      applyNumber(name, value)
    },
    onFrame: (fn) => (frame = fn),
    onRest: (fn) => (onRest = fn),
    pause: (next) => {
      paused = next
      if (effectivelyPaused()) {
        clearThrottle()
        if (loaded) rive.stopRendering()
      } else if (!stopped) {
        wakeActive(800)
      }
    },
    stop: () => {
      stopped = true
      ro?.disconnect()
      ro = null
      if (resizeRaf !== null) {
        cancelAnimationFrame(resizeRaf)
        resizeRaf = null
      }
      clearThrottle()
      rive.cleanup()
    }
  }
}
