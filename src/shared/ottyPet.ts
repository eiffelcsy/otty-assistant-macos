// Shared desktop-pet state types and pure artboard helpers. Zero Electron imports so main, preload, renderer,
// and unit tests agree without coupling to browser/window globals.

export type PetMode = 'roam' | 'pool' | 'quiet'

export type PetPosture = 'in-pool' | 'swimming' | 'perched' | 'peeking'

export type PetFacing = 'left' | 'right'

export interface PetStateSnapshot {
  posture: PetPosture
  facing: PetFacing
  /** Normalized 0..100 speed input fed into the `Swim` Rive artboard's `swimSpeed` ViewModel blend. */
  swimSpeed: number
  /** Normalized -100..100 pitch/bank input fed into `Swim`'s `turn` ViewModel blend. */
  turn: number
  roaming: boolean
}

export const POOL_SIZE = { width: 128, height: 96 } as const
export const ROAM_SIZE = { width: 144, height: 112 } as const

export const DEFAULT_PET_STATE: PetStateSnapshot = {
  posture: 'in-pool',
  facing: 'right',
  swimSpeed: 0,
  turn: 0,
  roaming: false
}

export type PetArtboard = 'Float' | 'Swim' | 'Sit'

/** Maps a desktop-pet posture to its matching Rive artboard in `otty.riv`. */
export function petArtboardFor(posture: PetPosture): PetArtboard {
  if (posture === 'swimming') return 'Swim'
  if (posture === 'perched' || posture === 'peeking') return 'Sit'
  return 'Float'
}

/** Expected bubble BrowserWindow dimensions for the given posture. */
export function petWindowSizeFor(posture: PetPosture): { width: number; height: number } {
  return posture === 'in-pool' ? POOL_SIZE : ROAM_SIZE
}
