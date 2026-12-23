import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { BubbleState } from '../../../shared/types'
import type { Rig, RigCapabilities, RigEmote, RigMood } from '../lib/rig'

const REDUCED = '(prefers-reduced-motion: reduce)'
/** A hidden window (`main.tsx`). The attribute is empty, so ask whether it's there, not what it says. */
const windowAsleep = () => document.documentElement.hasAttribute('data-asleep')
/** Otty's face in the rig's artboard (float.webp's layout), as a share of its width and height. */
const FACE = { x: 0.3, y: 0.385 }
/** How far from the face, in page pixels, the pointer must be for a full turn; beyond it only the direction changes. */
const REACH = 120

/** A window event asking Otty to look somewhere (page pixels in `detail`), as the pointer would. */
export const LOOK_AT = 'otty:look-at'

/** Pool states rendered by Bubble.tsx. */
export type PoolPose = 'paused' | 'waiting' | 'munching' | 'feeding' | 'working' | 'carried' | 'startled' | 'asleep' | 'resting'

/** Maps the pool's state and main's bubble state to the rig's `mood` enum. */
export function poolToMood(pool: PoolPose, state: BubbleState): RigMood {
  if (pool === 'waiting') return 'waiting'
  if (pool === 'munching') return 'munch'
  if (pool === 'feeding') return 'hungry'
  if (pool === 'working') return state === 'thinking' ? 'thinking' : 'working'
  if (pool === 'carried') return 'caught'
  if (pool === 'asleep') return 'sleepy'
  if (pool === 'startled') return 'oops'
  if (pool === 'paused') return 'sleepy'
  if (state === 'thinking') return 'thinking'
  if (state === 'happy') return 'happy'
  if (state === 'oops') return 'oops'
  return 'idle'
}

/** Where to look for a pointer at (x, y) in the page: its direction from the face, full once it's REACH away. */
export function gaze(face: { x: number; y: number }, x: number, y: number): { x: number; y: number } {
  const dx = x - face.x
  const dy = y - face.y
  const far = Math.hypot(dx, dy)
  if (far < 1) return { x: 0, y: 0 }
  const turn = Math.min(1, far / REACH) / far
  return { x: dx * turn, y: dy * turn }
}

export interface RigGroupStore {
  rig: Rig | null
  canvas: HTMLCanvasElement | null
  copies: Map<HTMLCanvasElement, () => void>
  /** Settled into the slow idle breath: 'under' copies listen so the water's filter can ease off too. */
  resting: boolean
  restListeners: Set<(resting: boolean) => void>
}

function createRigGroupStore(): RigGroupStore {
  return { rig: null, canvas: null, copies: new Map(), resting: false, restListeners: new Set() }
}

function setResting(store: RigGroupStore, resting: boolean): void {
  if (store.resting === resting) return
  store.resting = resting
  for (const fn of store.restListeners) fn(resting)
}

const RigGroupContext = createContext<RigGroupStore | null>(null)

/**
 * Isolates one logical Otty instance (e.g., an `above` + `under` pair inside `InWater`) so multiple
 * rigged Ottys in the same window never overwrite each other's canvas copies or rig handle.
 */
export function RigGroup({ children }: { children: ReactNode }) {
  const store = useMemo(() => createRigGroupStore(), [])
  return <RigGroupContext.Provider value={store}>{children}</RigGroupContext.Provider>
}

function copyFrame(store: RigGroupStore): void {
  const source = store.canvas
  if (!source || source.width === 0 || source.height === 0) return
  for (const [to, drawn] of store.copies) {
    if (to.width !== source.width) to.width = source.width
    if (to.height !== source.height) to.height = source.height
    const ctx = to.getContext('2d')
    ctx?.clearRect(0, 0, to.width, to.height)
    ctx?.drawImage(source, 0, 0)
    drawn()
  }
}

export interface RigEmoteEvent {
  id: number
  name: RigEmote
}

interface RigOttyProps {
  /** The painted frame: shown until the rig is ready, when inactive, with reduced motion, or when it fails. */
  src: string
  /** 'above' runs the rig and feeds 'under'; 'under' copies from the group; 'solo' runs standalone. */
  part: 'above' | 'under' | 'solo'
  /** Artboard name in `otty.riv` (defaults to `Float`). */
  artboard?: string
  /** Active mood for the rig's `mood` enum. */
  mood?: RigMood
  /** Each new `id` triggers `name` once. */
  emote?: RigEmoteEvent | null
  /** False keeps the rig mounted (no reload or splash replay) while pausing and showing the painted fallback frame. */
  active?: boolean
  /** Pauses Rive rendering while keeping the canvas visible (used when crossfading between mounted artboards). */
  paused?: boolean
  /** Numeric ViewModel inputs (e.g., energy, swimSpeed, turn). */
  numbers?: Record<string, number>
  /** Where gaze tracks the pointer from: global desktop IPC + window, window only, or none. */
  lookMode?: 'global' | 'window' | 'none'
  /** Negates horizontal gaze when the canvas is mirrored via CSS `scaleX(-1)`. */
  flipX?: boolean
  /** Class applied to the fallback `<img>` (defaults to `pool__frame`). */
  frameClassName?: string
  /** Face center on the artboard (0..1), used as the origin for pointer gaze. */
  faceCenter?: { x: number; y: number }
  /** Optional class override for the `<canvas>` (defaults to `rig-otty__canvas`). */
  canvasClassName?: string
  /** Optional inline style for the `<canvas>`. */
  canvasStyle?: CSSProperties
  /** Reports which ViewModel features the loaded `.riv` supports. */
  onCaps?: (caps: RigCapabilities) => void
  /** Fires once the artboard is ready to display (or immediately when canvas/motion is disabled). */
  onReady?: () => void
}

/**
 * Otty as a Rive rig (D-95): breathing, blinking, looking toward the pointer, moods, and emotes.
 * Draws over the painted frame, which keeps the size and stays the fallback.
 */
export function RigOtty({
  src,
  part,
  artboard = 'Float',
  mood = 'idle',
  emote = null,
  active = true,
  paused = false,
  numbers,
  lookMode = 'global',
  flipX = false,
  frameClassName = 'pool__frame',
  faceCenter,
  canvasClassName = 'rig-otty__canvas',
  canvasStyle,
  onCaps,
  onReady
}: RigOttyProps) {
  const groupStore = useContext(RigGroupContext)
  const fallbackStore = useMemo(() => createRigGroupStore(), [])
  const store = groupStore ?? fallbackStore
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const [resting, setRestingState] = useState(() => part === 'under' && store.resting)
  const [mountedRig, setMountedRig] = useState<Rig | null>(null)
  const activeRef = useRef(active)
  const pausedRef = useRef(paused)
  const flipXRef = useRef(flipX)
  const moodRef = useRef(mood)
  const numbersRef = useRef(numbers)
  const onCapsRef = useRef(onCaps)
  const onReadyRef = useRef(onReady)
  const faceCenterRef = useRef(faceCenter ?? FACE)
  const lastEmoteId = useRef(0)
  // shortcut: read once at mount; a change of the Mac's setting applies from the next mount.
  const [on] = useState(() => typeof window.matchMedia === 'function' && !window.matchMedia(REDUCED).matches)

  useEffect(() => {
    activeRef.current = active
    pausedRef.current = paused
    flipXRef.current = flipX
    moodRef.current = mood
    numbersRef.current = numbers
    onCapsRef.current = onCaps
    onReadyRef.current = onReady
    faceCenterRef.current = faceCenter ?? FACE
  })

  useEffect(() => {
    const el = canvas.current
    if (!on || !el || !el.getContext('2d')) {
      onReadyRef.current?.()
      return
    }
    if (part === 'under') {
      store.copies.set(el, () => setReady(true))
      const onRest = (r: boolean) => setRestingState(r)
      store.restListeners.add(onRest)
      return () => {
        store.copies.delete(el)
        store.restListeners.delete(onRest)
      }
    }
    let rig: Rig | null = null
    let gone = false
    const syncPause = () => rig?.pause(!activeRef.current || pausedRef.current || windowAsleep())
    import('../lib/rig')
      .then(({ startRig }) => {
        if (gone) return
        rig = startRig(
          el,
          (caps) => {
            if (gone) return
            rig?.mood(moodRef.current)
            if (numbersRef.current) {
              for (const [k, v] of Object.entries(numbersRef.current)) rig?.setNumber(k, v)
            }
            syncPause()
            onCapsRef.current?.(caps)
            setReady(true)
            onReadyRef.current?.()
          },
          () => {
            setReady(false)
            onReadyRef.current?.()
          },
          { artboard }
        )
        rig.mood(moodRef.current)
        if (numbersRef.current) {
          for (const [k, v] of Object.entries(numbersRef.current)) rig.setNumber(k, v)
        }
        rig.onFrame(part === 'above' ? () => copyFrame(store) : null)
        rig.onRest((r) => {
          setResting(store, r)
          setRestingState(r)
        })
        store.rig = rig
        store.canvas = el
        setMountedRig(rig)
        syncPause()
      })
      .catch(() => {
        setReady(false)
        onReadyRef.current?.()
      })

    const lookAt = (x: number, y: number) => {
      const box = el.getBoundingClientRect()
      const fc = faceCenterRef.current
      const to = gaze({ x: box.left + box.width * fc.x, y: box.top + box.height * fc.y }, x, y)
      rig?.look(flipXRef.current ? -to.x : to.x, to.y)
    }
    const look = (e: PointerEvent) => lookAt(e.clientX, e.clientY)
    // Main sends the pointer from anywhere on the screen; the page's own events cover window-only and preview views.
    const away = lookMode === 'global' ? window.otty?.onBubbleLook?.((at) => lookAt(at.x, at.y)) : undefined
    // Hidden windows pause their animations (data-asleep, NFR-3), the rig too.
    const sleep = new MutationObserver(syncPause)
    sleep.observe(document.documentElement, { attributes: true, attributeFilter: ['data-asleep'] })
    const glance = (e: Event) => {
      const at = (e as CustomEvent<{ x: number; y: number }>).detail
      lookAt(at.x, at.y)
    }
    if (lookMode !== 'none') {
      window.addEventListener('pointermove', look)
      window.addEventListener(LOOK_AT, glance)
    }
    return () => {
      gone = true
      sleep.disconnect()
      window.removeEventListener('pointermove', look)
      window.removeEventListener(LOOK_AT, glance)
      away?.()
      rig?.stop()
      setMountedRig(null)
      if (store.rig === rig) {
        store.rig = null
        store.canvas = null
      }
    }
  }, [on, part, artboard, lookMode, store])

  useEffect(() => {
    if (part === 'under' || !mountedRig) return
    mountedRig.mood(mood)
  }, [mood, part, mountedRig])

  useEffect(() => {
    if (part === 'under' || !mountedRig || !numbers) return
    for (const [k, v] of Object.entries(numbers)) mountedRig.setNumber(k, v)
  }, [numbers, part, mountedRig])

  useEffect(() => {
    if (part === 'under' || !mountedRig) return
    mountedRig.pause(!active || paused || windowAsleep())
  }, [active, paused, part, mountedRig])

  useEffect(() => {
    if (!emote || part === 'under' || !mountedRig || emote.id === lastEmoteId.current) return
    lastEmoteId.current = emote.id
    mountedRig.emote(emote.name)
  }, [emote, part, mountedRig])

  const shown = ready && active

  return (
    <span className={`rig-otty${shown ? ' rig-otty--ready' : ''}`} data-resting={resting ? '' : undefined}>
      <img className={`${frameClassName} rig-otty__frame`} src={src} alt="" draggable={false} />
      {on && <canvas ref={canvas} className={canvasClassName} style={canvasStyle} aria-hidden="true" hidden={!active} />}
    </span>
  )
}
