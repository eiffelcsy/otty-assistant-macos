import { powerMonitor, powerSaveBlocker } from 'electron'
import { shouldStayAwake } from '../shared/awake'
import { getStored } from '../core/settings'

// D-126: applies `shouldStayAwake`. The screen can still turn off, and a closed lid still sleeps.

let held: number | null = null
let working = false

export function updateAwake(nowWorking = working): void {
  working = nowWorking
  const s = getStored()
  const want = shouldStayAwake({ on: s.keepAwake, paused: s.workPaused, onBattery: powerMonitor.isOnBatteryPower(), working })
  if (want && held === null) held = powerSaveBlocker.start('prevent-app-suspension')
  else if (!want && held !== null) {
    powerSaveBlocker.stop(held)
    held = null
  }
}

export function watchPower(): void {
  powerMonitor.on('on-ac', () => updateAwake())
  powerMonitor.on('on-battery', () => updateAwake())
}
