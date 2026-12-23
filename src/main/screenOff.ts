/** Whether nobody can see the screen: it's locked, or the Mac is asleep. Either alone is enough, in any order. */
export function watchScreen(
  power: { on(event: 'suspend' | 'resume' | 'lock-screen' | 'unlock-screen', listener: () => void): unknown },
  change: (off: boolean) => void
): void {
  let asleep = false
  let locked = false
  const tell = () => change(asleep || locked)
  power.on('suspend', () => ((asleep = true), tell()))
  power.on('resume', () => ((asleep = false), tell()))
  power.on('lock-screen', () => ((locked = true), tell()))
  power.on('unlock-screen', () => ((locked = false), tell()))
}
