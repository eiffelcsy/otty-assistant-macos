import { powerMonitor } from 'electron'
import type { MomentSignals } from '../shared/moment'
import { getStored } from '../core/settings'
import type { PetSensor } from './pet/sensor'

// D-105: what the Mac says about now. The pet's sensor reads the microphone, camera and full screen; macOS shares no
// screen-sharing signal, and Focus needs an entitlement Otty can't have, so both stay unknown.

let sensor: PetSensor | null = null
export function setMomentSensor(s: PetSensor): void {
  sensor = s
}

/** Plugged in by `controls.ts`, which holds the session. */
let workingBeside: () => boolean = () => false
export function setWorkingBeside(fn: () => boolean): void {
  workingBeside = fn
}

export async function macSignals(): Promise<MomentSignals> {
  const seen = await sensor?.queryMoment()
  const s = getStored()
  return {
    idleMs: powerMonitor.getSystemIdleTime() * 1000,
    awayOrLocked: powerMonitor.getSystemIdleState(1) === 'locked',
    micInUse: seen?.mic ?? false,
    cameraInUse: seen?.camera ?? false,
    screenShared: seen?.shared ?? null,
    fullScreenApp: seen?.full ?? false,
    focus: null,
    msSinceTyping: seen?.typedMs ?? Number.MAX_SAFE_INTEGER,
    quiet: s.petMode === 'quiet',
    paused: s.workPaused,
    beside: workingBeside(),
    hour: new Date().getHours()
  }
}
