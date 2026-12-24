import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The window walk is Swift, so it's checked on made-up trees where Swift is: `tools/otty-hands/test/walk/main.swift`.
const swift = (() => {
  try {
    if (process.platform === 'darwin') execFileSync('swiftc', ['--version'], { stdio: 'ignore' })
    return process.platform === 'darwin'
  } catch {
    return false
  }
})()

describe.skipIf(!swift)('reading a window (D-115)', () => {
  it('never reads a password field, or a value beside one', { timeout: 120_000 }, () => {
    const temp = mkdtempSync(join(tmpdir(), 'otty-walk-'))
    try {
      execFileSync('swiftc', ['tools/otty-hands/walk.swift', 'tools/otty-hands/test/walk/main.swift', '-o', join(temp, 'walk')])
      expect(() => execFileSync(join(temp, 'walk'))).not.toThrow()
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  })
})
