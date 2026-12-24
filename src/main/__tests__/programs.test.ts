import { describe, expect, it, vi } from 'vitest'
import { runProgram } from '../programs'

const run = vi.hoisted(() => vi.fn())
vi.mock('child_process', () => ({ execFile: run }))

describe('the programs the brain may have run', () => {
  it('runs a helper and AppleScript, and says how they ended', async () => {
    run.mockImplementationOnce((_p, _a, _o, done) => done(null, 'out', ''))
    expect(await runProgram(['/h/otty-calendar'], '/h/otty-calendar', ['access'], {})).toEqual({ error: null, out: 'out', err: '' })
    run.mockImplementationOnce((_p, _a, _o, done) => done(Object.assign(new Error('denied'), { code: 2 }), '', 'no'))
    expect(await runProgram([], 'osascript', [], {})).toEqual({ error: { message: 'denied', code: 2, killed: undefined }, out: '', err: 'no' })
  })

  it('refuses anything else', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    run.mockClear()
    for (const program of ['/bin/sh', 'curl', '/h/../bin/sh', 'sips']) expect((await runProgram(['/h/otty-hands'], program, [], {})).error).not.toBeNull()
    expect(run).not.toHaveBeenCalled()
    error.mockRestore()
  })
})
