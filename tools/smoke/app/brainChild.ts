/** Main's end of the brain in a smoke run (D-90): it forks `out-smoke/brain.js` in the real brain's place. */
import type { ForkOptions, UtilityProcess } from 'electron'
import { basename } from 'path'
import { blocked } from './hermetic'
import { netState } from './net'
import { clock } from './clock'

export interface ToBrain {
  clock?: number
  offline?: boolean
  probe?: true
}
export interface ToMain {
  blocked?: string
  error?: string
  probed?: true
}

type Fork = (path: string, args?: string[], options?: ForkOptions) => UtilityProcess

let brain: UtilityProcess | null = null
let probed: (() => void) | null = null
/** Ones a spec stopped itself; any other that exits is a failure. */
const stopped = new WeakSet<UtilityProcess>()

/** `utilityProcess.fork`, with the brain's path swapped for the smoke entry's. Other workers go as they are. */
export function brainFork(real: Fork, entry: string, env: () => Record<string, string>, errors: string[]): Fork {
  return (path, args, options = {}) => {
    if (basename(path) !== 'brain.js') return real(path, args, options)
    const smoke = { OTTY_SMOKE_CLOCK: String(clock.offset), OTTY_SMOKE_OFFLINE: netState.offline ? '1' : '', ...env() }
    const child = real(entry, args, { ...options, env: { ...options.env, ...smoke } })
    const on = child.on.bind(child) as unknown as (event: string, listener: (...a: never[]) => void) => UtilityProcess
    child.on = ((event: string, listener: (m: never) => void) =>
      on(
        event,
        event === 'message'
          ? (m: never) => {
              if (!(m as { __smoke?: ToMain } | null)?.__smoke) listener(m)
            }
          : listener
      )) as unknown as typeof child.on
    on('message', (m: never) => {
      const said = (m as { __smoke?: ToMain } | null)?.__smoke
      if (said?.blocked) blocked.push(said.blocked)
      if (said?.error) errors.push(said.error)
      if (said?.probed) probed?.()
    })
    on('exit', (code: never) => {
      if (brain === child) brain = null
      if (!stopped.has(child) && code !== 0) errors.push(`the brain exited with ${String(code)}`)
    })
    return (brain = child)
  }
}

export const tellBrain = (__smoke: ToBrain): void => brain?.postMessage({ __smoke })

/** As if it crashed. False when none is running. */
export function killBrain(): boolean {
  if (!brain) return false
  stopped.add(brain)
  return brain.kill()
}

export const brainPid = (): number | null => brain?.pid ?? null

/** Runs the escape probe inside the brain; what it was refused arrives in `blocked` first. */
export async function probeBrain(): Promise<void> {
  if (!brain) throw new Error('There is no brain to probe')
  const done = new Promise<void>((resolve) => (probed = resolve))
  tellBrain({ probe: true })
  await done
}
