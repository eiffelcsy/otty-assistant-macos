import { execFile } from 'child_process'
import type { FoundTarget, StepApp, StepTarget } from '../shared/types'

// Show me (D-94): finding a control on screen through `tools/otty-hands`, the Swift helper that reads the app's
// Accessibility tree and menu bar. It only reads, and moves only which app is in front. No electron: `core.ts`
// plugs in the helper's path (D-90).

let helper = (): string => ''

export function setHandsHelper(path: () => string): void {
  helper = path
}

export type LocateResult = { found: FoundTarget } | { found: null; why: 'no-access' | 'no-app' | 'not-found' | 'timeout' | 'failed' }

const WHY = new Set(['no-access', 'no-app', 'not-found', 'timeout'])
const point = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 100_000

/** The helper's answer, checked: a box with real numbers, or why there's none. */
export function readFound(stdout: string): LocateResult {
  let data: { found?: Record<string, unknown> | null; why?: unknown }
  try {
    data = JSON.parse(stdout) as typeof data
  } catch {
    return { found: null, why: 'failed' }
  }
  const f = data.found
  if (f && point(f.x) && point(f.y) && point(f.width) && point(f.height) && (f.width as number) > 0 && (f.height as number) > 0) {
    return {
      found: {
        x: f.x as number,
        y: f.y as number,
        width: f.width as number,
        height: f.height as number,
        how: f.how === 'menu' ? 'menu' : 'ax',
        ...(typeof f.shortcut === 'string' && f.shortcut.length <= 12 ? { shortcut: f.shortcut } : {}),
        ...(Number.isInteger(f.level) ? { level: f.level as number } : {})
      }
    }
  }
  return { found: null, why: WHY.has(data.why as string) ? (data.why as 'not-found') : 'failed' }
}

/**
 * Where the target is. `app` is the card's app; `skipPid` is Otty's own, so a step asked about from Otty's window
 * finds the app behind it. `wait` waits for a menu path to move on from that level.
 */
export function locate(target: StepTarget, app: StepApp | null, skipPid: number, wait?: number): Promise<LocateResult> {
  if (process.platform !== 'darwin' || !helper()) return Promise.resolve({ found: null, why: 'failed' })
  const request = {
    label: target.label,
    ...(target.role ? { role: target.role } : {}),
    ...(target.menu ? { menu: target.menu } : {}),
    ...(target.near ? { near: target.near } : {}),
    ...(target.app ? { app: target.app } : {}),
    ...(app?.pid ? { pid: app.pid } : {}),
    skipPid,
    ...(wait !== undefined ? { wait, timeoutMs: 15_000 } : {})
  }
  return new Promise((resolve) => {
    // Callback style rather than `promisify`, so the smoke harness's fake `execFile` works the same.
    execFile(helper(), ['locate', JSON.stringify(request)], { timeout: wait !== undefined ? 17_000 : 6_000, maxBuffer: 100_000 }, (err, out) =>
      resolve(err ? { found: null, why: 'failed' } : readFound(String(out)))
    )
  })
}
