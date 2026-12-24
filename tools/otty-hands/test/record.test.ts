import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// The Swift walker over a fake tree. It needs Swift, so it only runs on a Mac.
const temp = mkdtempSync(join(tmpdir(), 'otty-record-'))
afterAll(() => rmSync(temp, { recursive: true, force: true }))

describe.skipIf(process.platform !== 'darwin')('the recorder’s walker', () => {
  it('names controls, and never reads what’s typed', () => {
    const bin = join(temp, 'walk')
    execFileSync('swiftc', [join(import.meta.dirname, '../record.swift'), join(import.meta.dirname, 'record/main.swift'), '-o', bin])
    const raw = execFileSync(bin).toString()
    const out = JSON.parse(raw) as Record<string, unknown>
    const reads = out.reads as string[]
    expect(out.field).toEqual({ role: 'AXTextArea', field: true, name: 'Subject' })
    expect(out.fieldText).toEqual(out.field)
    expect(out.secure).toEqual({ role: 'AXTextField', field: true, secure: true })
    expect(out.menu).toEqual({ role: 'AXMenuItem', name: 'Export…', menu: ['File', 'Export…'] })
    expect(out.button).toEqual({ role: 'AXButton', name: 'Save', in: ['Export'] })
    expect(out.popup).toEqual({ role: 'AXPopUpButton', name: 'Format' })
    expect(out.sidebar).toEqual({ role: 'AXCell', name: 'Downloads' })
    expect([out.context, out.cell, out.nothing, out.window]).toEqual([null, null, null, null])
    expect(raw).not.toContain('my secret words')
    // Not merely left out: never asked for.
    expect(reads.filter((r) => /#(f|p|typed|c|pop)\.(AXValue|AXHelp)$/.test(r))).toEqual([])
  }, 180_000)
})
