import {
  POOL_SIZE,
  ROAM_SIZE,
  type PetFacing,
  type PetMode,
  type PetPosture,
  type PetStateSnapshot
} from '../../shared/ottyPet'
import type { CaretRect, WindowRect } from './sensor'

export type Rect = { x: number; y: number; width: number; height: number }
export type Point = { x: number; y: number }

export interface PetBrainInput {
  mode: PetMode
  caretPeek: boolean
  safetyLocked: boolean
  asleep: boolean
  homePool: Point
  workAreas: Rect[]
  windows: WindowRect[]
  caret: CaretRect | null
  drag: { active: boolean; hasFiles: boolean; hasText: boolean; x: number; y: number }
  recentClick: { x: number; y: number; at: number } | null
  recentTypingAt: number
  manualDrag?: boolean
}

export interface PetBrainFrame {
  bounds: Rect
  state: PetStateSnapshot
  moving: boolean
}

export interface PetBrain {
  step(dtMs: number, nowMs: number): PetBrainFrame
  think(nowMs: number): void
  setInput(patch: Partial<PetBrainInput>): void
  recall(nowMs?: number): PetBrainFrame
  snapshot(): PetBrainFrame
}

type GoalKind = 'pool' | 'drag' | 'avoid-click' | 'peek' | 'perch'

const ARRIVAL_EPS_PX = 3
const RECALL_IMMEDIATE_EPS_PX = 4
const MIN_DT_MS = 1
const MAX_DT_MS = 100
const CRUISE_SPEED_PX_S = 420
const DRAG_SPEED_PX_S = 580
const SLOW_RADIUS_PX = 90
const VELOCITY_TAU_S = 0.08
const DRAG_CLEARANCE_PX = 95
const CLICK_AVOID_WINDOW_MS = 2_500
const CLICK_AVOID_RADIUS_PX = 110
const CLICK_AVOID_DISTANCE_PX = 160
const CARET_PEEK_OFFSET_X_PX = 80
const CARET_PEEK_OFFSET_Y_PX = 16
const PERCH_OFFSET_Y_PX = 14
const TYPING_PAUSE_MIN_MS = 1_200
const TYPING_PAUSE_MAX_MS = 3_000

const DEFAULT_WORK_AREA: Rect = { x: 0, y: 0, width: 1440, height: 900 }

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(max, Math.max(min, value))
}

function distBetween(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

function centerOf(topLeft: Point, size: { width: number; height: number }): Point {
  return { x: topLeft.x + size.width / 2, y: topLeft.y + size.height / 2 }
}

/** Finds the display workArea closest to `point`, falling back to `workAreas[0]` or null if empty. */
function nearestWorkArea(point: Point, workAreas: Rect[]): Rect | null {
  if (workAreas.length === 0) return null
  let best = workAreas[0]
  let bestDistSq = Number.POSITIVE_INFINITY
  for (const area of workAreas) {
    const cx = clamp(point.x, area.x, area.x + area.width)
    const cy = clamp(point.y, area.y, area.y + area.height)
    const dSq = (point.x - cx) ** 2 + (point.y - cy) ** 2
    if (dSq < bestDistSq) {
      bestDistSq = dSq
      best = area
    }
  }
  return best
}

function clampRectToArea(topLeft: Point, size: { width: number; height: number }, area: Rect | null): Point {
  if (!area) return { x: topLeft.x, y: topLeft.y }
  const maxX = Math.max(area.x, area.x + area.width - size.width)
  const maxY = Math.max(area.y, area.y + area.height - size.height)
  return {
    x: clamp(topLeft.x, area.x, maxX),
    y: clamp(topLeft.y, area.y, maxY)
  }
}

function computeDragTarget(drag: Point, currentCenter: Point, workAreas: Rect[]): Point {
  const area = nearestWorkArea(drag, workAreas)
  const leftX = drag.x - DRAG_CLEARANCE_PX - ROAM_SIZE.width / 2
  const rightX = drag.x + DRAG_CLEARANCE_PX - ROAM_SIZE.width / 2
  const clampedLeft = clampRectToArea({ x: leftX, y: drag.y - ROAM_SIZE.height / 2 }, ROAM_SIZE, area)
  const clampedRight = clampRectToArea({ x: rightX, y: drag.y - ROAM_SIZE.height / 2 }, ROAM_SIZE, area)

  const leftFits = Math.abs(clampedLeft.x - leftX) < 1
  const rightFits = Math.abs(clampedRight.x - rightX) < 1
  const preferLeft = currentCenter.x <= drag.x

  if (preferLeft) {
    if (leftFits) return clampedLeft
    if (rightFits) return clampedRight
  } else {
    if (rightFits) return clampedRight
    if (leftFits) return clampedLeft
  }

  const leftClearance = Math.abs(clampedLeft.x + ROAM_SIZE.width / 2 - drag.x)
  const rightClearance = Math.abs(clampedRight.x + ROAM_SIZE.width / 2 - drag.x)
  return leftClearance >= rightClearance ? clampedLeft : clampedRight
}

function computePeekTarget(caret: CaretRect, workAreas: Rect[]): Point {
  const area = nearestWorkArea({ x: caret.x, y: caret.y }, workAreas)
  const rawY = caret.y - ROAM_SIZE.height + CARET_PEEK_OFFSET_Y_PX
  const rightX = caret.x + CARET_PEEK_OFFSET_X_PX
  const leftX = caret.x - ROAM_SIZE.width - CARET_PEEK_OFFSET_X_PX

  if (!area) return { x: rightX, y: rawY }

  const fitsRight = rightX + ROAM_SIZE.width <= area.x + area.width
  const chosenX = fitsRight ? rightX : leftX
  return clampRectToArea({ x: chosenX, y: rawY }, ROAM_SIZE, area)
}

function computePerchTarget(win: WindowRect, workAreas: Rect[]): Point {
  const rawOffset = Math.min(win.w - ROAM_SIZE.width - 24, Math.max(96, win.w * 0.72))
  const clampedOffset = Math.max(0, Math.min(Math.max(0, win.w - ROAM_SIZE.width), rawOffset))
  const rawX = win.x + clampedOffset
  const rawY = win.y - ROAM_SIZE.height + PERCH_OFFSET_Y_PX
  const area = nearestWorkArea({ x: rawX + ROAM_SIZE.width / 2, y: Math.max(win.y, rawY) }, workAreas)
  return clampRectToArea({ x: rawX, y: rawY }, ROAM_SIZE, area)
}

function computeClickEscapeTarget(click: Point, currentPos: Point, homePool: Point, workAreas: Rect[]): Point {
  const currentCenter = centerOf(currentPos, ROAM_SIZE)
  const area = nearestWorkArea(currentCenter, workAreas)
  const dx = currentCenter.x - click.x
  const dy = currentCenter.y - click.y
  const d = Math.hypot(dx, dy)

  const candidates: Point[] = []
  if (d > 1e-3) {
    const ux = dx / d
    const uy = dy / d
    candidates.push({
      x: currentCenter.x + ux * CLICK_AVOID_DISTANCE_PX - ROAM_SIZE.width / 2,
      y: currentCenter.y + uy * CLICK_AVOID_DISTANCE_PX - ROAM_SIZE.height / 2
    })
  }
  candidates.push(
    { x: click.x + CLICK_AVOID_DISTANCE_PX - ROAM_SIZE.width / 2, y: currentPos.y },
    { x: click.x - CLICK_AVOID_DISTANCE_PX - ROAM_SIZE.width / 2, y: currentPos.y },
    { x: homePool.x, y: homePool.y }
  )

  let best = clampRectToArea(candidates[0], ROAM_SIZE, area)
  let bestDist = distBetween(centerOf(best, ROAM_SIZE), click)
  if (bestDist >= CLICK_AVOID_RADIUS_PX + 10) return best

  for (let i = 1; i < candidates.length; i += 1) {
    const clamped = i === candidates.length - 1 ? candidates[i] : clampRectToArea(candidates[i], ROAM_SIZE, area)
    const dist = distBetween(centerOf(clamped, ROAM_SIZE), click)
    if (dist > bestDist) {
      bestDist = dist
      best = clamped
    }
  }
  return best
}

function createInitialInput(initial?: Partial<PetBrainInput>): PetBrainInput {
  return {
    mode: initial?.mode ?? 'roam',
    caretPeek: initial?.caretPeek ?? false,
    safetyLocked: initial?.safetyLocked ?? false,
    asleep: initial?.asleep ?? false,
    homePool: initial?.homePool ? { ...initial.homePool } : { x: 0, y: 0 },
    workAreas: initial?.workAreas ? initial.workAreas.map((r) => ({ ...r })) : [{ ...DEFAULT_WORK_AREA }],
    windows: initial?.windows ? initial.windows.map((w) => ({ ...w })) : [],
    caret: initial?.caret ? { ...initial.caret } : null,
    drag: initial?.drag
      ? { ...initial.drag }
      : { active: false, hasFiles: false, hasText: false, x: 0, y: 0 },
    recentClick: initial?.recentClick ? { ...initial.recentClick } : null,
    recentTypingAt: initial?.recentTypingAt ?? 0,
    manualDrag: initial?.manualDrag ?? false
  }
}

/**
 * Pure desktop-pet locomotion and autonomous behavior brain (zero Electron imports).
 * Computes smooth eased velocity, Rive swim telemetry (`swimSpeed`, `turn`, `facing`),
 * drag watching, click avoidance, caret peeking, window perching, and multi-monitor clamping.
 */
export function createPetBrain(initial?: Partial<PetBrainInput>): PetBrain {
  let input = createInitialInput(initial)

  let pos: Point = { x: input.homePool.x, y: input.homePool.y }
  let vel: Point = { x: 0, y: 0 }
  let posture: PetPosture = 'in-pool'
  let facing: PetFacing = 'right'
  let swimSpeed = 0
  let turn = 0
  let moving = false

  let goalKind: GoalKind = 'pool'
  let target: Point = { x: input.homePool.x, y: input.homePool.y }
  let lastReactedClickAt = -1
  let lastPeekedTypingAt = 0
  let manualRecallActive = false

  const isRoamAllowed = (): boolean =>
    input.mode === 'roam' && !input.safetyLocked && !input.asleep && !input.manualDrag

  const isDragAttracted = (): boolean =>
    isRoamAllowed() && input.drag.active && (input.drag.hasFiles || input.drag.hasText)

  const dockInPool = (): void => {
    pos = { x: input.homePool.x, y: input.homePool.y }
    vel = { x: 0, y: 0 }
    posture = 'in-pool'
    swimSpeed = 0
    turn = 0
    moving = false
    goalKind = 'pool'
    target = { x: input.homePool.x, y: input.homePool.y }
    manualRecallActive = false
  }

  const startSwimTo = (kind: GoalKind, dest: Point): void => {
    goalKind = kind
    target = { x: dest.x, y: dest.y }
    posture = 'swimming'
    moving = true
  }

  const faceTowardX = (targetX: number): void => {
    const size = posture === 'in-pool' ? POOL_SIZE : ROAM_SIZE
    const centerX = pos.x + size.width / 2
    facing = targetX >= centerX ? 'right' : 'left'
  }

  const buildFrame = (): PetBrainFrame => {
    const size = posture === 'in-pool' ? POOL_SIZE : ROAM_SIZE
    return {
      bounds: {
        x: Math.round(pos.x),
        y: Math.round(pos.y),
        width: size.width,
        height: size.height
      },
      state: {
        posture,
        facing,
        swimSpeed,
        turn,
        roaming: posture !== 'in-pool'
      },
      moving
    }
  }

  const applyImmediateRules = (nowMs: number): boolean => {
    if (input.manualDrag || input.mode === 'quiet') {
      dockInPool()
      return true
    }

    if (!isRoamAllowed()) {
      manualRecallActive = false
      if (posture !== 'in-pool' || distBetween(pos, input.homePool) > ARRIVAL_EPS_PX) {
        startSwimTo('pool', input.homePool)
      } else {
        dockInPool()
      }
      return false
    }

    if (isDragAttracted()) {
      manualRecallActive = false
      const dragDest = computeDragTarget(
        { x: input.drag.x, y: input.drag.y },
        centerOf(pos, ROAM_SIZE),
        input.workAreas
      )
      startSwimTo('drag', dragDest)
      faceTowardX(input.drag.x)
      return false
    }

    if (goalKind === 'drag') {
      startSwimTo('pool', input.homePool)
      return false
    }

    if (goalKind === 'peek' && (!input.caretPeek || input.caret === null)) {
      startSwimTo('pool', input.homePool)
      return false
    }

    if (posture !== 'in-pool' && input.recentClick !== null) {
      const click = input.recentClick
      const ageMs = nowMs - click.at
      if (ageMs >= 0 && ageMs <= CLICK_AVOID_WINDOW_MS && click.at !== lastReactedClickAt) {
        const distToClick = distBetween(centerOf(pos, ROAM_SIZE), click)
        if (distToClick <= CLICK_AVOID_RADIUS_PX) {
          lastReactedClickAt = click.at
          manualRecallActive = false
          const escapeDest = computeClickEscapeTarget(click, pos, input.homePool, input.workAreas)
          startSwimTo('avoid-click', escapeDest)
          return false
        }
      }
    }

    if (
      !manualRecallActive &&
      goalKind !== 'avoid-click' &&
      input.caretPeek &&
      input.caret !== null &&
      input.recentTypingAt > 0 &&
      input.recentTypingAt !== lastPeekedTypingAt
    ) {
      const pauseMs = nowMs - input.recentTypingAt
      if (pauseMs >= TYPING_PAUSE_MIN_MS && pauseMs <= TYPING_PAUSE_MAX_MS) {
        lastPeekedTypingAt = input.recentTypingAt
        const peekDest = computePeekTarget(input.caret, input.workAreas)
        if (distBetween(pos, peekDest) > ARRIVAL_EPS_PX) {
          startSwimTo('peek', peekDest)
        } else {
          pos = peekDest
          posture = 'peeking'
          goalKind = 'peek'
          target = peekDest
          moving = false
          faceTowardX(input.caret.x)
        }
      }
    }

    return false
  }

  const settleAtGoal = (): void => {
    vel = { x: 0, y: 0 }
    swimSpeed = 0
    turn = 0
    moving = false

    if (goalKind === 'pool') {
      dockInPool()
      return
    }

    pos = { x: target.x, y: target.y }
    if (goalKind === 'drag') {
      posture = 'swimming'
      if (isDragAttracted()) faceTowardX(input.drag.x)
      return
    }

    if (goalKind === 'peek') {
      posture = 'peeking'
      if (input.caret) faceTowardX(input.caret.x)
      return
    }

    posture = 'perched'
  }

  return {
    step(dtMs: number, nowMs: number): PetBrainFrame {
      const clampedDtMs = clamp(Number.isFinite(dtMs) ? dtMs : 16, MIN_DT_MS, MAX_DT_MS)
      const dt = clampedDtMs / 1000

      if (applyImmediateRules(nowMs)) {
        return buildFrame()
      }

      if (goalKind === 'pool') {
        target = { x: input.homePool.x, y: input.homePool.y }
        if (posture === 'in-pool') {
          dockInPool()
          return buildFrame()
        }
      }

      const dx = target.x - pos.x
      const dy = target.y - pos.y
      const dist = Math.hypot(dx, dy)

      if (dist <= ARRIVAL_EPS_PX) {
        settleAtGoal()
        return buildFrame()
      }

      const maxSpeed = goalKind === 'drag' ? DRAG_SPEED_PX_S : CRUISE_SPEED_PX_S
      const desiredSpeed = dist < SLOW_RADIUS_PX ? maxSpeed * Math.max(0.15, dist / SLOW_RADIUS_PX) : maxSpeed
      const desiredVx = (dx / dist) * desiredSpeed
      const desiredVy = (dy / dist) * desiredSpeed

      const alpha = 1 - Math.exp(-dt / VELOCITY_TAU_S)
      vel.x += (desiredVx - vel.x) * alpha
      vel.y += (desiredVy - vel.y) * alpha

      const speed = Math.hypot(vel.x, vel.y)
      if (speed > maxSpeed) {
        const scale = maxSpeed / speed
        vel.x *= scale
        vel.y *= scale
      }

      const prevX = pos.x
      const prevY = pos.y
      let nextX = prevX + vel.x * dt
      let nextY = prevY + vel.y * dt

      const crossedTarget =
        (target.x - prevX) * (target.x - nextX) + (target.y - prevY) * (target.y - nextY) <= 0

      if (goalKind !== 'pool') {
        const nextCenter = centerOf({ x: nextX, y: nextY }, ROAM_SIZE)
        const currentArea = nearestWorkArea(nextCenter, input.workAreas)
        const targetArea = nearestWorkArea(centerOf(target, ROAM_SIZE), input.workAreas)
        if (currentArea && targetArea && currentArea !== targetArea) {
          const bridgeArea: Rect = {
            x: Math.min(currentArea.x, targetArea.x),
            y: Math.min(currentArea.y, targetArea.y),
            width:
              Math.max(currentArea.x + currentArea.width, targetArea.x + targetArea.width) -
              Math.min(currentArea.x, targetArea.x),
            height:
              Math.max(currentArea.y + currentArea.height, targetArea.y + targetArea.height) -
              Math.min(currentArea.y, targetArea.y)
          }
          const clamped = clampRectToArea({ x: nextX, y: nextY }, ROAM_SIZE, bridgeArea)
          nextX = clamped.x
          nextY = clamped.y
        } else {
          const clamped = clampRectToArea({ x: nextX, y: nextY }, ROAM_SIZE, currentArea)
          nextX = clamped.x
          nextY = clamped.y
        }
      }

      pos = { x: nextX, y: nextY }
      posture = 'swimming'

      const remaining = distBetween(pos, target)
      if ((crossedTarget && remaining <= 15) || remaining <= ARRIVAL_EPS_PX) {
        settleAtGoal()
        return buildFrame()
      }

      const actualSpeed = Math.hypot(vel.x, vel.y)
      moving = true
      swimSpeed = Math.round(clamp((actualSpeed / maxSpeed) * 100, 0, 100))
      turn = Math.round(clamp((vel.y / maxSpeed) * 100, -100, 100))

      if (goalKind === 'drag') {
        faceTowardX(input.drag.x)
      } else if (Math.abs(vel.x) > 0.5) {
        facing = vel.x >= 0 ? 'right' : 'left'
      }

      return buildFrame()
    },

    think(_nowMs: number): void {
      if (input.manualDrag || input.mode === 'quiet') {
        dockInPool()
        return
      }

      if (!isRoamAllowed()) {
        if (posture !== 'in-pool' || distBetween(pos, input.homePool) > ARRIVAL_EPS_PX) {
          startSwimTo('pool', input.homePool)
        }
        return
      }

      if (isDragAttracted() || manualRecallActive) {
        return
      }

      if (goalKind === 'avoid-click' && moving) {
        return
      }

      if (input.caretPeek && input.caret !== null) {
        const peekDest = computePeekTarget(input.caret, input.workAreas)
        target = peekDest
        goalKind = 'peek'
        if (distBetween(pos, peekDest) <= ARRIVAL_EPS_PX) {
          pos = peekDest
          vel = { x: 0, y: 0 }
          posture = 'peeking'
          swimSpeed = 0
          turn = 0
          moving = false
          faceTowardX(input.caret.x)
        } else {
          startSwimTo('peek', peekDest)
        }
        return
      }

      const frontWindow = input.windows.find((w) => w.w > 0 && w.h > 0)
      if (frontWindow) {
        const perchDest = computePerchTarget(frontWindow, input.workAreas)
        target = perchDest
        goalKind = 'perch'
        if (distBetween(pos, perchDest) <= ARRIVAL_EPS_PX) {
          pos = perchDest
          vel = { x: 0, y: 0 }
          posture = 'perched'
          swimSpeed = 0
          turn = 0
          moving = false
        } else {
          startSwimTo('perch', perchDest)
        }
        return
      }

      if (posture !== 'in-pool' || distBetween(pos, input.homePool) > ARRIVAL_EPS_PX) {
        startSwimTo('pool', input.homePool)
      } else {
        dockInPool()
      }
    },

    setInput(patch: Partial<PetBrainInput>): void {
      input = {
        ...input,
        ...patch,
        homePool: patch.homePool ? { ...patch.homePool } : input.homePool,
        workAreas: patch.workAreas ? patch.workAreas.map((r) => ({ ...r })) : input.workAreas,
        windows: patch.windows ? patch.windows.map((w) => ({ ...w })) : input.windows,
        caret: patch.caret !== undefined ? (patch.caret ? { ...patch.caret } : null) : input.caret,
        drag: patch.drag ? { ...patch.drag } : input.drag,
        recentClick:
          patch.recentClick !== undefined ? (patch.recentClick ? { ...patch.recentClick } : null) : input.recentClick
      }

      if (input.manualDrag || input.mode === 'quiet' || (posture === 'in-pool' && goalKind === 'pool')) {
        dockInPool()
      }
    },

    recall(_nowMs?: number): PetBrainFrame {
      if (input.manualDrag || input.mode === 'quiet') {
        dockInPool()
        return buildFrame()
      }

      const dist = distBetween(pos, input.homePool)
      if (dist <= RECALL_IMMEDIATE_EPS_PX) {
        dockInPool()
        return buildFrame()
      }

      manualRecallActive = true
      startSwimTo('pool', input.homePool)
      faceTowardX(input.homePool.x + POOL_SIZE.width / 2)
      return buildFrame()
    },

    snapshot(): PetBrainFrame {
      return buildFrame()
    }
  }
}
