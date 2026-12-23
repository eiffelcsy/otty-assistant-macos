// The real worker in a real process: what the interrupt handler can't stop, killing the process does.
import { fork } from 'child_process'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { processHost } from '../host'
import type { FromWorker } from '../protocol'

const out = mkdtempSync(join(tmpdir(), 'otty-sandbox-'))
let spawned = 0
const kills: (() => void)[] = []
const host = processHost(() => {
  spawned++
  const child = fork(join(out, 'worker.cjs'), [], { env: {} })
  kills.push(() => child.kill('SIGKILL'))
  return {
    post: (m) => child.send(m),
    onMessage: (cb) => void child.on('message', (m) => cb(m as FromWorker)),
    onExit: (cb) => void child.once('exit', () => cb()),
    kill: () => void child.kill('SIGKILL')
  }
})

beforeAll(async () => {
  await build({
    logLevel: 'silent',
    configFile: false,
    ssr: { noExternal: true },
    build: { ssr: resolve(__dirname, '../worker.ts'), outDir: out, rollupOptions: { output: { format: 'cjs', entryFileNames: 'worker.cjs' } } }
  })
}, 60_000)

afterAll(() => {
  for (const kill of kills) kill()
  rmSync(out, { recursive: true, force: true })
})

describe('the sandbox process', () => {
  it('runs code, one process for runs', async () => {
    expect(await host.run({ code: 'input.n + 1', input: { n: 1 } })).toMatchObject({ ok: true, value: 2 })
    expect(await host.run({ code: '2' })).toMatchObject({ value: 2 })
    expect(spawned).toBe(1)
  })

  it('kills what never checks the time, and starts fresh after', async () => {
    expect(await host.run({ code: 'new Array(2 ** 32 - 1).join()', limits: { time: 200 } })).toMatchObject({ ok: false, why: 'time' })
    expect(await host.run({ code: '3' })).toMatchObject({ value: 3 })
    expect(spawned).toBe(2)
  }, 20_000)

  it('carries host calls both ways, for runs and instances', async () => {
    const calls = { double: (n: unknown) => (n as number) * 2 }
    expect(await host.run({ code: 'host.double(4)', host: calls })).toMatchObject({ value: 8 })
    const s = await host.create({ code: 'exports.f = async (n) => host.double(n)', host: calls })
    expect(await s.call('f', 5)).toMatchObject({ value: 10 })
    const cycle: Record<string, unknown> = {}
    cycle.o = cycle
    expect(await s.call('f', cycle as never)).toMatchObject({ ok: false })
    expect(await s.call('f', 1)).toMatchObject({ value: 2 })
    s.dispose()
    expect(await s.call('f', 5)).toMatchObject({ ok: false })
  })
})
