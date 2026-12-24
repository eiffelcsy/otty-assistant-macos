// Smaller CLAUDE.md rules about what loads where, checked by reading the source.
import { describe, expect, it } from 'vitest'
import { findIn, mainFiles, read, sourceFiles, withoutComments } from './source'

const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string>; scripts?: Record<string, string> }

describe('CLAUDE.md "Electron 45 no longer downloads its binary": the postinstall stays', () => {
  it('runs install-electron after npm install', () => {
    expect(pkg.scripts?.postinstall).toBe('install-electron')
  })
})

describe('CLAUDE.md "The tool loop is src/core/loop.ts": the brain needs no electron', () => {
  it('imports nothing from electron, or from the shell, anywhere in src/core', () => {
    const found = sourceFiles('src/core').flatMap((f) => findIn(f, /(from\s+|import\(\s*|require\(\s*)'(electron|(\.\.\/)+main\/[^']*)'/g))
    expect(found).toEqual([])
  })
})

describe('No page is given the camera, the microphone or the clipboard', () => {
  it('refuses every permission in every window, and no page asks for one', () => {
    const windows = withoutComments(read('src/main/windows.ts'))
    expect(windows).toMatch(/setPermissionRequestHandler\(\(_wc, _permission, done\) => done\(false\)\)/)
    expect(windows).toMatch(/setPermissionCheckHandler\(\(\) => false\)/)
    expect(sourceFiles('src/renderer').flatMap((f) => findIn(f, /navigator\.(clipboard|mediaDevices|geolocation)/g))).toEqual([])
  })
})

describe('D-101: SQLite comes from one place, so nothing opens the database another way', () => {
  it('only store/sqlite.ts imports libsql, and nothing imports node:sqlite', () => {
    const found = sourceFiles('src')
      .filter((f) => f !== 'src/core/store/sqlite.ts')
      .flatMap((f) => findIn(f, /(from\s+|import\(\s*|require\(\s*)'(libsql|@libsql\/[^']*)'/g))
    const builtIn = sourceFiles('src').flatMap((f) => findIn(f, /(from\s+|import\(\s*|require\(\s*)'node:sqlite'/g))
    expect([...found, ...builtIn]).toEqual([])
  })
})

describe('CLAUDE.md "Attachments": documents are read in the worker, and secrets never leave it', () => {
  it('loads pdfjs-dist and mammoth only with import(), and ships them as runtime dependencies', () => {
    const found = sourceFiles('src').flatMap((f) => findIn(f, /^\s*import\b[^(]*from\s+'(pdfjs-dist|mammoth)[^']*'/gm))
    expect(found).toEqual([])
    expect(Object.keys(pkg.dependencies ?? {}).sort((a, b) => a.localeCompare(b))).toEqual(['libsql', 'mammoth', 'pdfjs-dist'])
  })

  it('masks every text the worker reads', () => {
    const extract = withoutComments(read('src/core/files/extract.ts'))
    expect(extract).toMatch(/import \{[^}]*\bmaskSecrets\b[^}]*\} from '..\/..\/shared\/secrets'/)
    expect(extract).toMatch(/maskSecrets\(decodeText\(/)
  })
})

describe('CLAUDE.md "Math": shared/math.ts stays free of mathjs, which main loads lazily', () => {
  it('imports mathjs nowhere but main/math.ts, and only with import() (types are erased)', () => {
    const found = sourceFiles('src').flatMap((f) => findIn(f, /^\s*import\s+(?!type\b)[^(]*from\s+'mathjs'/gm))
    expect(found).toEqual([])
    const lazy = sourceFiles('src').filter((f) => /import\(\s*'mathjs'\s*\)/.test(withoutComments(read(f))))
    expect(lazy).toEqual(['src/core/math.ts'])
  })
})

describe('CLAUDE.md "Pick up text": Chinese stays first in the OCR helper', () => {
  it('asks Apple Vision for Chinese before English', () => {
    expect(read('tools/otty-ocr/main.swift')).toMatch(/reader\(\["zh-Hant", "zh-Hans",/)
  })
})

describe('CLAUDE.md "Smoke harness": src/ has no test hooks', () => {
  it('never mentions the smoke harness in app code', () => {
    const found = sourceFiles('src').flatMap((f) => findIn(f, /smoke|OTTY_TEST|__TEST__/gi))
    expect(found).toEqual([])
  })
})

describe('CLAUDE.md "Web safety": Claude’s web_fetch stays off', () => {
  it('never names web_fetch in app code', () => {
    const found = mainFiles().flatMap((f) => findIn(f, /web_fetch/g))
    expect(found).toEqual([])
  })
})

describe('D-90: the shell asks the brain, and never reaches into what the brain holds', () => {
  it('imports no store, session or runner in src/main (types are erased)', () => {
    const brains = 'store|llm|jobs|memory|pebbles|docs/hub|calendar/hub|recall|ledger|sent|usage|features/h[^\']*|recipes/(run|store)|goals/[^\']*|files/(registry|library)|hiddenLines|phrases|slips|knowhow|brain/brain'
    const shell = sourceFiles('src/main').filter((f) => !f.includes('__tests__') && f !== 'src/main/brain.ts' && f !== 'src/main/brainProcess.ts')
    const found = shell.flatMap((f) => findIn(f, new RegExp(`^\\s*import\\s+(?!type\\b)[^'\\n]*'(\\.\\./)+core/(${brains})(/index)?'`, 'gm')))
    expect(found).toEqual([])
  })
})
