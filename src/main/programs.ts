import { execFile } from 'child_process'
import type { ExecError, ExecOptions } from '../core/exec'
import type { Ran } from '../core/brain/shell'

// D-90: what the brain may have run: Otty's own helpers and AppleScript. Anything else is refused.

export function runProgram(helpers: string[], program: string, args: string[], options: ExecOptions): Promise<Ran> {
  if (program !== 'osascript' && !helpers.includes(program)) {
    console.error(`Refused to run a program for the brain: ${program}`)
    return Promise.resolve({ error: { message: 'That program isn’t one Otty runs.' }, out: '', err: '' })
  }
  return new Promise((resolve) => {
    execFile(program, args, options, (err, out, stderr) => {
      const e = err as ExecError | null
      resolve({ error: e ? { message: e.message, code: e.code, killed: e.killed } : null, out: String(out ?? ''), err: String(stderr ?? '') })
    })
  })
}
