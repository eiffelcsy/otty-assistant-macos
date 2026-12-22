import { describe, expect, it } from 'vitest'
import { POOL_SIZE, ROAM_SIZE } from '../../../shared/ottyPet'
import { createPetBrain, type PetBrain, type PetBrainFrame, type PetBrainInput, type Rect } from '../brain'

const PRIMARY_DISPLAY: Rect = { x: 0, y: 25, width: 1440, height: 875 }
const SECONDARY_DISPLAY: Rect = { x: 1440, y: 0, width: 1920, height: 1080 }

function makeInput(overrides?: Partial<PetBrainInput>): PetBrainInput {
  return {
    mode: 'roam',
    caretPeek: false,
    safetyLocked: false,
    asleep: false,
    homePool: { x: 120, y: 700 },
    workAreas: [{ ...PRIMARY_DISPLAY }],
    windows: [],
    caret: null,
    drag: { active: false, hasFiles: false, hasText: false, x: 0, y: 0 },
    recentClick: null,
    recentTypingAt: 0,
    manualDrag: false,
    ...overrides
  }
}

function stepFrames(brain: PetBrain, count: number, dtMs = 16, startNowMs = 0): PetBrainFrame[] {
  const frames: PetBrainFrame[] = []
  let now = startNowMs
  for (let i = 0; i < count; i += 1) {
    now += dtMs
    frames.push(brain.step(dtMs, now))
  }
  return frames
}

function expectInsideRect(bounds: Rect, area: Rect): void {
  expect(bounds.x).toBeGreaterThanOrEqual(area.x)
  expect(bounds.y).toBeGreaterThanOrEqual(area.y)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(area.x + area.width)
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(area.y + area.height)
}

function expectIntegerBounds(bounds: Rect): void {
  expect(Number.isInteger(bounds.x)).toBe(true)
  expect(Number.isInteger(bounds.y)).toBe(true)
  expect(Number.isInteger(bounds.width)).toBe(true)
  expect(Number.isInteger(bounds.height)).toBe(true)
}

describe('createPetBrain', () => {
  it('starts docked in-pool with POOL_SIZE and tracks homePool while docked', () => {
    const brain = createPetBrain(makeInput({ homePool: { x: 200, y: 650 } }))
    const initial = brain.snapshot()

    expect(initial).toEqual({
      bounds: { x: 200, y: 650, width: POOL_SIZE.width, height: POOL_SIZE.height },
      state: { posture: 'in-pool', facing: 'right', swimSpeed: 0, turn: 0, roaming: false },
      moving: false
    })

    brain.setInput({ homePool: { x: 260, y: 680 } })
    const movedPool = brain.step(16, 16)
    expect(movedPool.bounds).toEqual({ x: 260, y: 680, width: 128, height: 96 })
    expect(movedPool.moving).toBe(false)
    expect(movedPool.state.posture).toBe('in-pool')
  })

  it('transitions in-pool -> swimming -> perched on frontmost window and returns to in-pool when windows vanish', () => {
    const brain = createPetBrain(
      makeInput({
        homePool: { x: 100, y: 700 },
        windows: [{ x: 300, y: 200, w: 900, h: 600, owner: 'Code', layer: 0 }]
      })
    )

    brain.think(4_000)
    const first = brain.step(16, 4_016)
    expect(first.state.posture).toBe('swimming')
    expect(first.state.roaming).toBe(true)
    expect(first.moving).toBe(true)
    expect(first.bounds.width).toBe(ROAM_SIZE.width)
    expect(first.bounds.height).toBe(ROAM_SIZE.height)
    expectIntegerBounds(first.bounds)
    // Swimming up and right -> negative turn, right facing, positive swimSpeed
    expect(first.state.facing).toBe('right')
    expect(first.state.turn).toBeLessThan(0)
    expect(first.state.swimSpeed).toBeGreaterThan(0)

    const frames = stepFrames(brain, 180, 16, 4_016)
    const perched = frames[frames.length - 1]
    expect(perched.state.posture).toBe('perched')
    expect(perched.state.roaming).toBe(true)
    expect(perched.state.swimSpeed).toBe(0)
    expect(perched.state.turn).toBe(0)
    expect(perched.moving).toBe(false)
    expect(perched.bounds.width).toBe(144)
    expect(perched.bounds.height).toBe(112)
    // Perched along window top bar: y = 200 - 112 + 14 = 102, x = 300 + 900*0.72 = 948
    expect(perched.bounds.y).toBe(102)
    expect(perched.bounds.x).toBe(948)

    // Windows disappear -> next think() initiates return swim back to homePool
    brain.setInput({ windows: [] })
    brain.think(9_000)
    const returning = brain.step(16, 9_016)
    expect(returning.state.posture).toBe('swimming')
    expect(returning.state.facing).toBe('left')
    expect(returning.state.turn).toBeGreaterThan(0) // swimming downward

    const returnFrames = stepFrames(brain, 220, 16, 9_016)
    const docked = returnFrames[returnFrames.length - 1]
    expect(docked.state).toEqual({
      posture: 'in-pool',
      facing: 'left',
      swimSpeed: 0,
      turn: 0,
      roaming: false
    })
    expect(docked.bounds).toEqual({ x: 100, y: 700, width: 128, height: 96 })
    expect(docked.moving).toBe(false)
  })

  it('peeks near caret only when caretPeek is enabled, flipping to left near right edge and facing the caret', () => {
    // Disabled caretPeek: ignores caret even on think() and typing pauses
    const disabledBrain = createPetBrain(
      makeInput({
        caretPeek: false,
        caret: { x: 500, y: 400, h: 18 },
        recentTypingAt: 1_000
      })
    )
    disabledBrain.think(2_500)
    const stayInPool = disabledBrain.step(16, 2_516)
    expect(stayInPool.state.posture).toBe('in-pool')
    expect(stayInPool.moving).toBe(false)

    // Enabled caretPeek: places Otty ~80px right of caret and faces left toward caret
    const brain = createPetBrain(
      makeInput({
        caretPeek: true,
        homePool: { x: 100, y: 700 },
        caret: { x: 500, y: 400, h: 18 }
      })
    )
    brain.think(4_000)
    const frames = stepFrames(brain, 180, 16, 4_000)
    const peeking = frames[frames.length - 1]
    expect(peeking.state.posture).toBe('peeking')
    expect(peeking.state.roaming).toBe(true)
    expect(peeking.state.facing).toBe('left')
    expect(peeking.moving).toBe(false)
    expect(peeking.bounds).toEqual({
      x: 500 + 80,
      y: 400 - ROAM_SIZE.height + 16,
      width: 144,
      height: 112
    })

    // Near right edge of screen: flips to left of caret and faces right toward caret
    brain.setInput({ caret: { x: 1380, y: 400, h: 18 } })
    brain.think(10_000)
    const edgeFrames = stepFrames(brain, 180, 16, 10_000)
    const edgePeek = edgeFrames[edgeFrames.length - 1]
    expect(edgePeek.state.posture).toBe('peeking')
    expect(edgePeek.state.facing).toBe('right')
    expect(edgePeek.bounds.x).toBeLessThan(1380 - ROAM_SIZE.width)
    expectInsideRect(edgePeek.bounds, PRIMARY_DISPLAY)
  })

  it('automatically triggers caret peek after a brief typing pause when caretPeek is true', () => {
    const brain = createPetBrain(
      makeInput({
        caretPeek: true,
        caret: { x: 420, y: 350, h: 18 },
        recentTypingAt: 1_000
      })
    )

    // Actively typing (200ms after keystroke) -> does not peek yet
    expect(brain.step(16, 1_200).state.posture).toBe('in-pool')

    // Brief pause (1500ms after last keystroke) -> starts swimming to peek
    const paused = brain.step(16, 2_500)
    expect(paused.state.posture).toBe('swimming')
    expect(paused.moving).toBe(true)

    const arrival = stepFrames(brain, 150, 16, 2_500).pop()!
    expect(arrival.state.posture).toBe('peeking')
    expect(arrival.state.facing).toBe('left')
  })

  it('attracts to global file/text drag, holds still so the user can feed it, and stays perched when dropped on Otty', () => {
    const brain = createPetBrain(makeInput({ homePool: { x: 100, y: 700 } }))

    // Empty drag (neither files nor text) is ignored
    brain.setInput({ drag: { active: true, hasFiles: false, hasText: false, x: 700, y: 400 } })
    expect(brain.step(16, 16).state.posture).toBe('in-pool')

    // Drag starting right beside the pool stays docked so the user can drop directly into the pool
    brain.setInput({ drag: { active: true, hasFiles: true, hasText: false, x: 170, y: 740 } })
    expect(brain.step(16, 24).state.posture).toBe('in-pool')

    // Distant file drag -> Otty swims toward drag cursor with 95px clearance and settles perched (waiting to be fed)
    brain.setInput({ drag: { active: true, hasFiles: true, hasText: false, x: 700, y: 400 } })
    const swimStart = brain.step(16, 32)
    expect(swimStart.state.posture).toBe('swimming')
    expect(swimStart.state.facing).toBe('right')
    expect(swimStart.moving).toBe(true)

    const settledDrag = stepFrames(brain, 150, 16, 32).pop()!
    const centerX = settledDrag.bounds.x + settledDrag.bounds.width / 2
    const centerY = settledDrag.bounds.y + settledDrag.bounds.height / 2
    // Approached from left (100 < 700) -> settles 95px left of cursor, perched & facing right
    expect(Math.abs(centerX - (700 - 95))).toBeLessThanOrEqual(2)
    expect(Math.abs(centerY - 400)).toBeLessThanOrEqual(2)
    expect(settledDrag.state.facing).toBe('right')
    expect(settledDrag.state.posture).toBe('perched')
    expect(settledDrag.moving).toBe(false)

    // Moving the dragged file straight onto Otty's center keeps Otty completely still so the user can drop it
    brain.setInput({ drag: { active: true, hasFiles: true, hasText: false, x: centerX, y: centerY } })
    const waitingToCatch = brain.step(16, 2_500)
    expect(waitingToCatch.bounds).toEqual(settledDrag.bounds)
    expect(waitingToCatch.moving).toBe(false)
    expect(waitingToCatch.state.posture).toBe('perched')

    // Dropping the file directly ON Otty keeps Otty perched there to munch instead of bolting to the pool
    brain.setInput({ drag: { active: false, hasFiles: false, hasText: false, x: centerX, y: centerY } })
    const afterFeedDrop = brain.step(16, 2_550)
    expect(afterFeedDrop.state.posture).toBe('perched')
    expect(afterFeedDrop.moving).toBe(false)
    expect(afterFeedDrop.bounds).toEqual(settledDrag.bounds)

    // Drag moves far away (> 260px) near left edge -> swims to +95px right of cursor and faces left
    brain.setInput({ drag: { active: true, hasFiles: false, hasText: true, x: 60, y: 300 } })
    const flipped = stepFrames(brain, 200, 16, 3_000).pop()!
    const flippedCenterX = flipped.bounds.x + flipped.bounds.width / 2
    expect(Math.abs(flippedCenterX - (60 + 95))).toBeLessThanOrEqual(2)
    expect(flipped.state.facing).toBe('left')
    expect(flipped.state.posture).toBe('perched')
    expectInsideRect(flipped.bounds, PRIMARY_DISPLAY)

    // Drag ends away from Otty -> swims back to homePool
    brain.setInput({ drag: { active: false, hasFiles: false, hasText: false, x: 60, y: 300 } })
    const returned = stepFrames(brain, 200, 16, 7_000).pop()!
    expect(returned.state.posture).toBe('in-pool')
    expect(returned.bounds).toEqual({ x: 100, y: 700, width: 128, height: 96 })
  })

  it('politely dodges recent clicks within 110px and 2500ms while roaming without re-triggering', () => {
    const brain = createPetBrain(
      makeInput({
        homePool: { x: 100, y: 700 },
        windows: [{ x: 300, y: 200, w: 900, h: 600, owner: 'Safari', layer: 0 }]
      })
    )

    // Click while in-pool is ignored
    brain.setInput({ recentClick: { x: 150, y: 740, at: 500 } })
    expect(brain.step(16, 600).state.posture).toBe('in-pool')

    // Perch on window at (948, 102) -> center (1020, 158)
    brain.think(4_000)
    const perched = stepFrames(brain, 180, 16, 4_000).pop()!
    expect(perched.state.posture).toBe('perched')
    const perchCenter = {
      x: perched.bounds.x + perched.bounds.width / 2,
      y: perched.bounds.y + perched.bounds.height / 2
    }

    // Stale click (> 2500ms old) is ignored
    brain.setInput({ recentClick: { x: perchCenter.x, y: perchCenter.y, at: 1_000 } })
    expect(brain.step(16, 8_000).moving).toBe(false)

    // Distant click (> 110px away) is ignored
    brain.setInput({ recentClick: { x: perchCenter.x - 150, y: perchCenter.y, at: 8_100 } })
    expect(brain.step(16, 8_200).moving).toBe(false)

    // Close recent click (within <= 110px and <= 2500ms) triggers ~160px dodge
    const clickPt = { x: perchCenter.x + 20, y: perchCenter.y, at: 8_300 }
    brain.setInput({ recentClick: clickPt })
    const dodgeStart = brain.step(16, 8_400)
    expect(dodgeStart.state.posture).toBe('swimming')
    expect(dodgeStart.moving).toBe(true)

    const dodged = stepFrames(brain, 80, 16, 8_400).pop()!
    const dodgedCenter = {
      x: dodged.bounds.x + dodged.bounds.width / 2,
      y: dodged.bounds.y + dodged.bounds.height / 2
    }
    const distFromClick = Math.hypot(dodgedCenter.x - clickPt.x, dodgedCenter.y - clickPt.y)
    expect(distFromClick).toBeGreaterThan(120)
    expectInsideRect(dodged.bounds, PRIMARY_DISPLAY)

    // Same click timestamp does not trigger another dodge even if step continues
    const afterWait = brain.step(16, 9_900)
    expect(afterWait.moving).toBe(false)
  })

  it('supports recall() immediately when within 4px and smoothly swims home when farther', () => {
    const brain = createPetBrain(
      makeInput({
        homePool: { x: 100, y: 700 },
        windows: [{ x: 300, y: 200, w: 900, h: 600, owner: 'Code', layer: 0 }]
      })
    )

    // Already within 4px of homePool -> immediate in-pool dock
    const immediate = brain.recall(1_000)
    expect(immediate.state.posture).toBe('in-pool')
    expect(immediate.moving).toBe(false)

    // Roam to window perch
    brain.think(4_000)
    stepFrames(brain, 180, 16, 4_000)
    expect(brain.snapshot().state.posture).toBe('perched')

    // Recall from afar starts return swim and isn't aborted by think() mid-swim
    const recalled = brain.recall(8_000)
    expect(recalled.state.posture).toBe('swimming')
    expect(recalled.state.roaming).toBe(true)
    expect(recalled.moving).toBe(true)

    brain.think(8_100)
    expect(brain.snapshot().state.posture).toBe('swimming')

    const docked = stepFrames(brain, 220, 16, 8_100).pop()!
    expect(docked.state.posture).toBe('in-pool')
    expect(docked.moving).toBe(false)
    expect(docked.bounds).toEqual({ x: 100, y: 700, width: 128, height: 96 })
  })

  it('enforces pool mode, quiet mode, asleep, safetyLocked, and manualDrag rules', () => {
    const baseOpts = {
      homePool: { x: 150, y: 650 },
      windows: [{ x: 300, y: 200, w: 800, h: 600, owner: 'Terminal', layer: 0 }],
      caretPeek: true,
      caret: { x: 500, y: 400, h: 18 }
    }

    // Helper to get Otty out roaming first
    const launchRoam = () => {
      const b = createPetBrain(makeInput(baseOpts))
      b.think(4_000)
      stepFrames(b, 80, 16, 4_000)
      expect(b.snapshot().state.roaming).toBe(true)
      return b
    }

    // mode: 'pool' ignores drag/windows/caret and swims cleanly home
    const poolBrain = launchRoam()
    poolBrain.setInput({
      mode: 'pool',
      drag: { active: true, hasFiles: true, hasText: false, x: 700, y: 300 }
    })
    poolBrain.think(6_000)
    expect(poolBrain.step(16, 6_016).state.posture).toBe('swimming')
    const poolDone = stepFrames(poolBrain, 200, 16, 6_016).pop()!
    expect(poolDone.state.posture).toBe('in-pool')
    expect(poolDone.moving).toBe(false)

    // mode: 'quiet' snaps cleanly in-pool immediately
    const quietBrain = launchRoam()
    quietBrain.setInput({ mode: 'quiet' })
    const quietFrame = quietBrain.step(16, 6_000)
    expect(quietFrame.state.posture).toBe('in-pool')
    expect(quietFrame.moving).toBe(false)
    expect(quietFrame.bounds).toEqual({ x: 150, y: 650, width: 128, height: 96 })

    // asleep: true swims cleanly back to in-pool and refuses new roam
    const asleepBrain = launchRoam()
    asleepBrain.setInput({ asleep: true })
    asleepBrain.think(6_000)
    const asleepDone = stepFrames(asleepBrain, 220, 16, 6_000).pop()!
    expect(asleepDone.state.posture).toBe('in-pool')
    asleepBrain.think(12_000)
    expect(asleepBrain.step(16, 12_016).state.posture).toBe('in-pool')

    // safetyLocked: true swims cleanly back to in-pool and ignores drag/windows/caret
    const lockedBrain = launchRoam()
    lockedBrain.setInput({
      safetyLocked: true,
      drag: { active: true, hasFiles: true, hasText: true, x: 700, y: 300 }
    })
    const lockedDone = stepFrames(lockedBrain, 220, 16, 6_000).pop()!
    expect(lockedDone.state.posture).toBe('in-pool')
    expect(lockedDone.moving).toBe(false)

    // manualDrag: true while roaming pauses in-place as perched (ROAM_SIZE) instead of snapping to pool;
    // manualDrag: true while in-pool preserves homePool position
    const dragBrain = launchRoam()
    const beforeDrag = dragBrain.snapshot()
    dragBrain.setInput({ manualDrag: true })
    const manualFrame = dragBrain.step(16, 6_000)
    expect(manualFrame).toEqual({
      bounds: { ...beforeDrag.bounds, width: ROAM_SIZE.width, height: ROAM_SIZE.height },
      state: { posture: 'perched', facing: manualFrame.state.facing, swimSpeed: 0, turn: 0, roaming: true },
      moving: false
    })

    const poolDragBrain = createPetBrain(makeInput({ homePool: { x: 150, y: 650 } }))
    poolDragBrain.setInput({ manualDrag: true, homePool: { x: 480, y: 390 } })
    const poolManualFrame = poolDragBrain.step(16, 6_000)
    expect(poolManualFrame).toEqual({
      bounds: { x: 480, y: 390, width: 128, height: 96 },
      state: { posture: 'in-pool', facing: poolManualFrame.state.facing, swimSpeed: 0, turn: 0, roaming: false },
      moving: false
    })
  })

  it('holds user-placed roaming position and relocated pool across think() until frontmost app changes or recall()', () => {
    const brain = createPetBrain(
      makeInput({
        homePool: { x: 100, y: 700 },
        windows: [{ x: 300, y: 200, w: 900, h: 600, owner: 'Code', layer: 0 }]
      })
    )

    // Roam to Code window, then user carries and drops Otty at (600, 450)
    brain.think(4_000)
    stepFrames(brain, 180, 16, 4_000)
    const placed = brain.placeAt({ x: 600, y: 450 })
    expect(placed.state.posture).toBe('perched')
    expect(placed.state.roaming).toBe(true)
    expect(placed.bounds).toEqual({ x: 600, y: 450, width: ROAM_SIZE.width, height: ROAM_SIZE.height })

    // Subsequent think() while Code is still frontmost keeps Otty where the user dropped it
    brain.think(9_000)
    const stillHeld = brain.step(16, 9_016)
    expect(stillHeld.bounds).toEqual({ x: 600, y: 450, width: ROAM_SIZE.width, height: ROAM_SIZE.height })
    expect(stillHeld.moving).toBe(false)

    // Switching to another app releases the user-perch hold and Otty swims to the new app
    brain.setInput({ windows: [{ x: 200, y: 150, w: 800, h: 500, owner: 'Safari', layer: 0 }] })
    brain.think(14_000)
    const resumed = brain.step(16, 14_016)
    expect(resumed.state.posture).toBe('swimming')
    expect(resumed.moving).toBe(true)

    // Recall returns Otty to the pool; dragging the pool while docked holds Otty in the relocated pool for the same app
    brain.recall(15_000)
    stepFrames(brain, 220, 16, 15_000)
    expect(brain.snapshot().state.posture).toBe('in-pool')

    brain.setInput({ homePool: { x: 420, y: 500 } })
    brain.think(20_000)
    const stayedInPool = brain.step(16, 20_016)
    expect(stayedInPool.state.posture).toBe('in-pool')
    expect(stayedInPool.bounds).toEqual({ x: 420, y: 500, width: 128, height: 96 })

    // Switching apps again lets Otty swim out of the relocated pool
    brain.setInput({ windows: [{ x: 250, y: 180, w: 900, h: 600, owner: 'Notes', layer: 0 }] })
    brain.think(25_000)
    expect(brain.step(16, 25_016).state.posture).toBe('swimming')
  })

  it('aligns center symmetrically when taking off from and docking back into the pool', () => {
    const brain = createPetBrain(
      makeInput({
        homePool: { x: 100, y: 700 },
        windows: [{ x: 300, y: 200, w: 900, h: 600, owner: 'Code', layer: 0 }]
      })
    )

    brain.think(4_000)
    const first = brain.step(16, 4_016)
    // Departing from pool shifts top-left by (-8, -8) so the 144x112 window stays centered on the 128x96 pool
    expect(first.bounds.x).toBeGreaterThanOrEqual(92)
    expect(first.bounds.x).toBeLessThan(120)
    expect(first.bounds.y).toBeLessThanOrEqual(692)

    stepFrames(brain, 180, 16, 4_016)
    brain.recall(8_000)
    const returnFrames = stepFrames(brain, 220, 16, 8_000)
    const lastMoving = returnFrames.find((_f, idx) => idx > 0 && !returnFrames[idx].moving) ?? returnFrames[returnFrames.length - 1]
    expect(lastMoving.state.posture).toBe('in-pool')
    expect(lastMoving.bounds).toEqual({ x: 100, y: 700, width: 128, height: 96 })
  })

  it('clamps targets and bounds inside the nearest display across multiple monitors and docks corner pools', () => {
    // Pool sits flush at bottom-right corner of primary display (1440 - 128, 900 - 96)
    const cornerPool = { x: 1312, y: 804 }
    const brain = createPetBrain(
      makeInput({
        homePool: cornerPool,
        workAreas: [{ ...PRIMARY_DISPLAY }, { ...SECONDARY_DISPLAY }],
        // Window sits at very top of secondary display (y=0), so raw perch y < 0 must clamp to y=0 on secondary display
        windows: [{ x: 1500, y: 0, w: 1800, h: 900, owner: 'Xcode', layer: 0 }]
      })
    )

    brain.think(4_000)
    const frames = stepFrames(brain, 300, 16, 4_000)
    const perched = frames[frames.length - 1]
    expect(perched.state.posture).toBe('perched')
    expectInsideRect(perched.bounds, SECONDARY_DISPLAY)
    expect(perched.bounds.y).toBe(SECONDARY_DISPLAY.y)

    // Caret off the far right edge of secondary display still clamps inside secondary display
    brain.setInput({
      caretPeek: true,
      caret: { x: 3340, y: 20, h: 16 }
    })
    brain.think(10_000)
    const peeked = stepFrames(brain, 200, 16, 10_000).pop()!
    expect(peeked.state.posture).toBe('peeking')
    expectInsideRect(peeked.bounds, SECONDARY_DISPLAY)

    // Recall back to cornerPool docks accurately even though ROAM_SIZE wouldn't fit at cornerPool
    brain.recall(15_000)
    const docked = stepFrames(brain, 400, 16, 15_000).pop()!
    expect(docked.state.posture).toBe('in-pool')
    expect(docked.bounds).toEqual({ x: 1312, y: 804, width: 128, height: 96 })
  })

  it('clamps dtMs to [1, 100] and reports bounded swimSpeed and turn telemetry', () => {
    const brain = createPetBrain(
      makeInput({
        homePool: { x: 100, y: 700 },
        windows: [{ x: 800, y: 150, w: 500, h: 500, owner: 'Notes', layer: 0 }]
      })
    )

    brain.think(4_000)
    // Huge dtMs (10_000ms) is clamped to 100ms so Otty does not teleport across the screen in one step
    const bigStep = brain.step(10_000, 14_000)
    expect(bigStep.state.posture).toBe('swimming')
    expect(bigStep.moving).toBe(true)
    expect(bigStep.bounds.x).toBeLessThan(200)
    expect(bigStep.state.swimSpeed).toBeGreaterThan(0)
    expect(bigStep.state.swimSpeed).toBeLessThanOrEqual(100)
    expect(bigStep.state.turn).toBeGreaterThanOrEqual(-100)
    expect(bigStep.state.turn).toBeLessThan(0)

    // Tiny/negative dtMs is clamped to 1ms safely
    const tinyStep = brain.step(-50, 14_001)
    expect(Number.isFinite(tinyStep.bounds.x)).toBe(true)
    expect(Number.isFinite(tinyStep.bounds.y)).toBe(true)
  })
})
