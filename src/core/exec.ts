import { execFile } from 'child_process'

// D-90: the brain runs no programs. Code that both halves use asks here, in `execFile`'s callback shape; the brain
// plugs in a way to have the Mac run them (in the app's own name, so macOS asks for the permission once).

export interface ExecOptions {
  timeout?: number
  maxBuffer?: number
  signal?: AbortSignal
}

export type ExecError = Error & { code?: number | string; killed?: boolean }

export type Exec = (program: string, args: string[], options: ExecOptions, done: (err: ExecError | null, out: string, stderr: string) => void) => void

const here: Exec = (program, args, options, done) => void execFile(program, args, options, (err, out, stderr) => done(err, out, stderr))

let plugged: Exec = here

export function setExec(exec: Exec): void {
  plugged = exec
}

export const exec: Exec = (program, args, options, done) => plugged(program, args, options, done)
