// A document leaving Otty: which file or clipboard each choice makes, and what a spreadsheet may not run.
import { mkdtempSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sheetFromCsv, writeSheet, type SheetContent } from '../../shared/docs/sheet'
import { emptyDeck } from '../../shared/docs/deck'
import type { DocExportKind, DocExtras } from '../../shared/types'
import { exportDoc } from '../docExport'
import { exportDrawing } from '../draw'

const mac = vi.hoisted(() => ({ write: vi.fn(), showSaveDialog: vi.fn() }))
const out = mkdtempSync(join(tmpdir(), 'otty-export-'))
vi.mock('electron', () => ({
  app: { getPath: () => '/downloads' },
  clipboard: mac,
  ClipboardItem: class {
    constructor(public data: Record<string, string>) {}
  },
  dialog: mac
}))
vi.mock('../draw', () => ({ exportDrawing: vi.fn(async () => 'saved'), png: vi.fn(), validExport: () => null }))

const sheet = writeSheet(sheetFromCsv('a,=1+1\n-x,+y') as SheetContent)
const doc = (kind: string, title = 'My: plan/1') => ({ kind, title }) as never
const copied = () => (mac.write.mock.lastCall![0][0] as unknown as { data: Record<string, string> }).data
const saved: string[] = []
const run = (kind: string, how: DocExportKind, body: string, extras: DocExtras = {}, parent: Parameters<typeof exportDoc>[3] = null) => exportDoc({ doc: doc(kind), body }, how, extras, parent, (p) => saved.push(p))

beforeEach(() => {
  vi.clearAllMocks()
  saved.length = 0
  mac.showSaveDialog.mockImplementation(async (a: { defaultPath?: string }, b?: { defaultPath: string }) => ({ canceled: false, filePath: join(out, (b ?? a).defaultPath!.split('/').pop()!) }))
})

describe('saving a document', () => {
  it.each<[string, DocExportKind, string, string]>([
    ['sheet', 'csv', sheet, 'My  plan 1.csv'],
    ['sheet', 'xlsx', sheet, 'My  plan 1.xlsx'],
    ['doc', 'md', '# Hi', 'My  plan 1.md'],
    ['doc', 'docx', '# Hi', 'My  plan 1.docx'],
    ['slides', 'pptx', emptyDeck(), 'My  plan 1.pptx']
  ])('writes a %s as %s', async (kind, how, body, name) => {
    expect(await run(kind, how, body, { pictures: [{}] as never }, {} as never)).toBe('saved')
    expect(saved).toEqual([join(out, name)])
    expect(readFileSync(saved[0]).length).toBeGreaterThan(0)
  })

  it('writes nothing when the save panel is closed, and fails quietly', async () => {
    mac.showSaveDialog.mockResolvedValueOnce({ canceled: true, filePath: '' })
    expect(await run('doc', 'md', 'x')).toBe('cancelled')
    mac.showSaveDialog.mockRejectedValueOnce(new Error('no'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await run('doc', 'md', 'x')).toBe('failed')
    error.mockRestore()
    expect(saved).toEqual([])
  })

  it('hands PDF to the drawing window', async () => {
    await run('slides', 'pdf', '', { html: '<p>' })
    await run('sheet', 'pdf', sheet)
    expect(vi.mocked(exportDrawing).mock.calls.map((c) => (c[0] as { kind: string }).kind)).toEqual(['slides', 'doc'])
  })

  it('copies a sheet with nothing a spreadsheet would run, and a doc as rich text', async () => {
    expect(await run('sheet', 'copy', sheet, { sheet: 99 })).toBe('copied')
    expect(copied()['text/plain']).toBe("a\t2\n'-x\t'+y")
    expect(await run('doc', 'copy', '**b**')).toBe('copied')
    expect(copied()['text/html']).toContain('<strong>b</strong>')
  })
})
