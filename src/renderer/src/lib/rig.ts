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
}

/**
 * Frames a second while Otty only breathes and blinks; 60 or more means every frame the display draws. Gestures and
 * moods always get the display's rate. Measured with `npm run perf` (NFR-3: 25% of a core while on show).
 */
const IDLE_FPS: number = 24
/**
 * The wait between frames of a glance or a swim, which with the wait for the display's next frame is a steady 30 a
 * second. The pointer moves nearly all the time somebody's at the Mac, so at the display's rate Otty never rested.
 */
const EASY_WAIT_MS = 20
/** The pool's Otty while the panel, with an Otty of its own, has the user's eyes (`main.tsx` sets the mark). */
const BESIDE_WAIT_MS = 90
const beside = (): boolean => document.documentElement.hasAttribute('data-beside')

/** Nobody can see a paused or boxless rig, so it must not draw: no rAF, no Rive advance. */
export const canDraw = (paused: boolean, hiddenByLayout: boolean): boolean => !paused && !hiddenByLayout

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

/** Eased this much of the way each 60th of a second, so a glance takes about half a second to land at any frame rate. */
const EASE = 0.08
const eased = (dt: number): number => 1 - (1 - EASE) ** (Math.min(dt, 0.1) * 60)
const ACTIVE_BOOST_MS = 3_500
const ACTIVE_MOODS = new Set<RigMood>(['working', 'munch', 'hungry', 'caught', 'happy'])

export function startRig(canvas: HTMLCanvasElement, ready: (caps: RigCapabilities) => void, failed: () => void, options: StartRigOptions = {}): Rig {
  const { artboard = 'Float', stateMachine = 'Otty' } = options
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

  const isBusy = (): boolean => Date.now() < boostUntil || ACTIVE_MOODS.has(wantedMood)
  const swimming = (): boolean => swimSpeed > 0.5
  const glancing = (): boolean => Math.abs(target.x - now.x) > 0.005 || Math.abs(target.y - now.y) > 0.005

  const clearThrottle = (): void => {
    if (throttleTimer) {
      clearTimeout(throttleTimer)
      throttleTimer = null
    }
  }

  const wakeActive = (ms = ACTIVE_BOOST_MS): void => {
    setCalm(false)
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
  /** Nothing but the breath and blink is moving: the underwater copy rests its costly filter. */
  let calm = false
  let onRest: ((resting: boolean) => void) | null = null
  const syncSize = (): void => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    hiddenByLayout = w === 0 || h === 0
    if (stopped || hiddenByLayout || (w === lastW && h === lastH)) return
    lastW = w
    lastH = h
    rive.resizeDrawingSurfaceToCanvas()
  }
  const setCalm = (on: boolean): void => {
    if (on === calm) return
    calm = on
    onRest?.(on)
  }

  const effectivelyPaused = (): boolean => !canDraw(paused, hiddenByLayout)

  const rive = new Rive({
    canvas,
    buffer: rivBuffer(),
    artboard,
    stateMachines: stateMachine,
    autoplay: true,
    autoBind: true,
    enableRiveAssetCDN: false,
    // Otherwise Chromium polls for game controllers all day, 0.6% of a core even while Otty is hidden.
    shouldDisableGamepad: true,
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
      const share = eased(dt)
      now.x += (target.x - now.x) * share
      now.y += (target.y - now.y) * share
      const lx = vm.number('lookX')
      const ly = vm.number('lookY')
      if (lx) lx.value = now.x * 100
      if (ly) ly.value = now.y * 100
    }
    if (dt > 0) frame?.()
    // Rive starts itself again after loading or a resize, so a paused rig is stopped here too, not only in pause().
    if (dt > 0) {
      const idle = effectivelyPaused() || !isBusy()
      if (!idle) return
      setCalm(effectivelyPaused() || !swimming())
      if (!effectivelyPaused() && IDLE_FPS >= 60) return
      // Stop the rAF loop right after draw() finishes and schedule the next low-rate idle tick.
      queueMicrotask(() => {
        if (stopped || (!effectivelyPaused() && isBusy())) return
        rive.stopRendering()
        if (!effectivelyPaused() && !throttleTimer) {
          throttleTimer = setTimeout(() => {
            throttleTimer = null
            if (!stopped && !effectivelyPaused()) rive.startRendering()
          }, swimming() ? EASY_WAIT_MS : beside() ? BESIDE_WAIT_MS : glancing() ? EASY_WAIT_MS : Math.round(1000 / IDLE_FPS))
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
