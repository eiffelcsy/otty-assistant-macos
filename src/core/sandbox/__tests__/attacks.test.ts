// D-119: code written by a model must not reach the Mac. Each of these is a hostile script.
import { describe, expect, it } from 'vitest'
import { createSealed, GLOBALS, runSealed } from '../engine'
import type { Json, SealedResult } from '../types'

const run = (code: string, limits = {}, input?: Json) => runSealed({ code, limits: { time: 500, ...limits }, input })
const value = async (code: string, input?: Json) => {
  const r = await run(code, {}, input)
  if (!r.ok) throw new Error(r.message)
  return r.value
}
const failure = (r: SealedResult) => (r.ok ? 'ran' : r.why)

describe('nothing from outside is there', () => {
  it('has JavaScript’s own globals, input and print, and nothing else', async () => {
    const seen = (await value('Object.getOwnPropertyNames(globalThis)')) as string[]
    expect([...seen].sort()).toEqual([...GLOBALS, 'input', 'print'].sort())
  })

  it.each(['process', 'require', 'fetch', 'XMLHttpRequest', 'WebAssembly', 'setTimeout', 'module', 'Buffer', 'performance', 'std', 'os'])('has no %s', async (name) => {
    expect(await value(`typeof ${name}`)).toBe('undefined')
  })

  it('finds no process through a constructor or eval', async () => {
    for (const code of [
      "globalThis.constructor.constructor('return typeof process')()",
      "(0, eval)('typeof process')",
      "(async () => {}).constructor('return typeof process')().then(v => v)",
      "print.constructor('return typeof process')()"
    ]) {
      expect(await value(code)).toBe('undefined')
    }
  })

  it('can’t import a module', async () => {
    expect(failure(await run("import('fs').then(() => 'got it')"))).toBe('error')
    expect(failure(await run("import fs from 'fs'"))).toBe('error')
  })

  it('has no way to reach a table it wasn’t given', async () => {
    expect(await value("Object.keys(input.tables).concat(typeof input.tables['other.csv'])", { tables: { 'mine.csv': [] } })).toEqual(['mine.csv', 'undefined'])
  })

  it('can’t change what it was given', async () => {
    expect(await value('try { input.a.push(2) } catch {} ; input.a', { a: [1] })).toEqual([1])
  })

  it('repeats a run exactly', async () => {
    const code = '[Date.now(), new Date().getTime(), new Date().constructor.now(), Math.random(), Math.random()]'
    expect(await value(code)).toEqual(await value(code))
    expect((await value(code)) as number[]).toEqual(expect.arrayContaining([0]))
  })

  it('leaves nothing behind for the next run', async () => {
    await run('globalThis.kept = 1; Object.prototype.polluted = 1; JSON.stringify = () => "x"')
    expect(await value('[typeof kept, typeof ({}).polluted, JSON.stringify(1)]')).toEqual(['undefined', 'undefined', '1'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('runaway code is stopped', () => {
  it.each([
    ['an endless loop', 'while (true) {}'],
    ['a loop that catches the stop', 'try { while (true) {} } catch { while (true) {} }'],
    ['an endless loop in a promise', 'Promise.resolve().then(() => { while (true) {} })'],
    ['a catastrophic regex', '/^(a+)+$/.test("a".repeat(40) + "!")'],
    ['a getter that loops', '({ get x() { while (true) {} } })'],
    ['a toJSON that loops', '({ toJSON() { while (true) {} } })']
  ])('%s', async (_name, code) => {
    expect(failure(await run(code))).toBe('time')
  })

  it.each([
    ['a memory bomb', 'const a = []; while (true) a.push(new Array(100000).fill(1))'],
    ['a string bomb', 'let s = "x"; while (true) s += s'],
    ['one huge string', '"x".repeat(1e9)'],
    ['deep recursion', 'function f() { return f() + 1 }; f()'],
    ['deep parsing', 'eval("(".repeat(1e5) + "1" + ")".repeat(1e5))']
  ])('%s', async (_name, code) => {
    const r = await run(code, { time: 10_000 })
    expect(failure(r)).toBe('memory')
    expect(await value('1 + 1')).toBe(2)
  }, 20_000)

  it('a throwing getter or toJSON is an ordinary error', async () => {
    expect(failure(await run('({ get x() { throw new Error("no") } })'))).toBe('error')
    expect(failure(await run('({ toJSON() { throw 1 } })'))).toBe('error')
  })

  it('a promise that never settles', async () => {
    expect(failure(await run('new Promise(() => {})'))).toBe('error')
  })
})

describe('what comes out is checked', () => {
  it('stops huge output, returned or printed, even when the code catches it', async () => {
    expect(failure(await run('"x".repeat(300000)'))).toBe('output')
    expect(failure(await run('for (;;) print("x".repeat(1000))'))).toBe('output')
    expect(failure(await run('try { for (;;) print("x".repeat(1000)) } catch {} ; 1'))).toBe('output')
  })

  it('drops prototype keys', async () => {
    const out = (await value('JSON.parse(\'{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"a":{"__proto__":2},"b":1}\')')) as Record<string, unknown>
    expect(out).toEqual({ a: {}, b: 1 })
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('refuses a value nested past 32 levels, or a cycle', async () => {
    expect(failure(await run('let o = 1; for (let i = 0; i < 40; i++) o = [o]; o'))).toBe('error')
    expect(failure(await run('const o = {}; o.o = o; o'))).toBe('error')
  })

  it('gives the line of an error', async () => {
    expect(await run('const a = 1\n\nnope()')).toMatchObject({ ok: false, why: 'error', line: 3, message: expect.stringContaining('nope') })
    expect(await run('const = 1')).toMatchObject({ ok: false, why: 'error', line: 1 })
  })

  it('keeps what was printed', async () => {
    expect(await run('print("a", { b: 1 }); 2')).toEqual({ ok: true, value: 2, printed: 'a {"b":1}' })
  })
})

describe('an instance, with host functions as the only way out', () => {
  const host = {
    add: (args: Json) => (args as number[]).reduce((n: number, v) => n + (v as number), 0),
    slow: async (args: Json) => new Promise<Json>((r) => setTimeout(() => r(args), 10)),
    never: () => new Promise<Json>(() => {}),
    fail: () => {
      throw new Error('nope')
    },
    cyclic: () => {
      const o: Record<string, unknown> = {}
      o.o = o
      return o as Json
    }
  }
  const make = (code: string, limits = {}) => createSealed({ code, host, limits: { time: 500, ...limits } })

  it('keeps its state between calls', async () => {
    const s = await make('let n = 0; exports.next = () => ++n; exports.sum = async (a) => host.add(await host.slow(a))')
    expect(await s.call('next')).toMatchObject({ value: 1 })
    expect(await s.call('next')).toMatchObject({ value: 2 })
    expect(await s.call('sum', [1, 2, 3])).toMatchObject({ value: 6 })
    s.dispose()
    expect(failure(await s.call('next'))).toBe('error')
  })

  it('only calls its own exports', async () => {
    const s = await make('exports.a = () => 1')
    for (const name of ['b', 'constructor', '__proto__', 'toString']) expect(failure(await s.call(name))).toBe('error')
    s.dispose()
  })

  it('has the host names and no other new global', async () => {
    const s = await make('exports.names = () => [Object.keys(host), Object.getOwnPropertyNames(globalThis)]')
    const r = await s.call('names')
    const [names, globals] = (r.ok ? r.value : []) as string[][]
    expect(names).toEqual(Object.keys(host))
    expect([...globals].sort()).toEqual([...GLOBALS, 'input', 'print', 'host', 'exports'].sort())
    s.dispose()
  })

  it('refuses a cyclic argument or reply, and passes on a failure', async () => {
    const s = await make(`
      exports.send = async () => { const o = {}; o.o = o; try { await host.add(o) } catch (e) { return 'refused' } }
      exports.reply = async () => { try { await host.cyclic() } catch (e) { return 'refused' } }
      exports.fail = async () => { try { await host.fail() } catch (e) { return e.message } }
    `)
    expect(await s.call('send')).toMatchObject({ value: 'refused' })
    expect(await s.call('reply')).toMatchObject({ value: 'refused' })
    expect(await s.call('fail')).toMatchObject({ value: expect.stringContaining('nope') })
    const cycle: Record<string, unknown> = {}
    cycle.o = cycle
    expect(failure(await s.call('send', cycle as Json))).toBe('error')
    s.dispose()
  })

  it('times each call, and a host that never answers doesn’t hold it', async () => {
    const s = await make('exports.wait = () => host.never(); exports.spin = () => { while (true) {} }; exports.ok = () => 1')
    expect(failure(await s.call('wait'))).toBe('time')
    expect(failure(await s.call('spin'))).toBe('time')
    expect(await s.call('ok')).toMatchObject({ value: 1 })
    s.dispose()
  })

  it('limits how often one call can reach the host', async () => {
    const s = await make('exports.flood = async () => { let n = 0; try { for (;;) { await host.add([1]); n++ } } catch { return n } }')
    expect(await s.call('flood')).toMatchObject({ value: 100 })
    s.dispose()
  })

  it('returns a failed load from every call', async () => {
    const s = await make('exports.a = () => 1; nope()')
    expect(failure(await s.call('a'))).toBe('error')
    s.dispose()
  })

  it('holds its memory limit across calls', async () => {
    const s = await make('const kept = []; exports.grow = () => { kept.push(new Array(200000).fill(1)); return kept.length }', { memory: 16 * 1024 * 1024 })
    let last: SealedResult = { ok: true, value: 0, printed: '' }
    for (let i = 0; i < 40 && last.ok; i++) last = await s.call('grow')
    expect(failure(last)).toBe('memory')
    s.dispose()
  })
})
