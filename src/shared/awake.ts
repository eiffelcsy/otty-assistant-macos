// D-126: keep the Mac awake only while it buys something, on power, because the user asked.

export interface AwakeState {
  on: boolean
  paused: boolean
  onBattery: boolean
  /** A look-up is running: not waiting, paused or scheduled. */
  working: boolean
}

export const shouldStayAwake = (s: AwakeState): boolean => s.on && !s.paused && !s.onBattery && s.working
