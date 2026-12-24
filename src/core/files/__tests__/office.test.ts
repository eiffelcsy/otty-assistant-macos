import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { deflateSync } from 'zlib'
import { describe, expect, it } from 'vitest'
import { Document, Packer, Paragraph } from 'docx'
import PptxGen from 'pptxgenjs'
import { extract, kindOf, type Extracted } from '../extract'
import { fitFiles } from '../budget'
import { dropChat, keep, readKept } from '../library'
import { deckParts, workbookParts } from '../office'
import { encodePng } from '../png'
import { readScans } from '../scan'
import { readXlsx, writeXlsx, type XBook, type XCell } from '../xlsx'
import { scan, tree } from '../xml'
import { unzip } from '../zip'
import { zip } from '../zipWrite'

const dir = mkdtempSync(join(tmpdir(), 'otty-office-'))
const save = (name: string, data: Uint8Array | string) => {
  const path = join(dir, name)
  writeFileSync(path, data)
  return path
}
const read = (name: string, data: Uint8Array) => extract(save(name, data), kindOf(name) as Exclude<ReturnType<typeof kindOf>, 'image' | null>, name)

const text = (v: string): XCell => ({ v, type: 'text' })
const num = (v: number, f?: string): XCell => ({ v, type: 'number', ...(f ? { f } : {}) })
const sheet = (name: string, rows: XCell[][], hidden = false) => ({ name, hidden, rows, merges: [], widths: [] })
const book = (...sheets: ReturnType<typeof sheet>[]): XBook => ({ sheets, dates1904: false })
const budget = book(
  sheet('Budget', [[text('Item'), text('Cost'), text('Count'), text('Total')], [text('Fish'), num(2.5), num(5), num(12.5, 'B2*C2')], [text('Kelp'), num(1), num(3), num(3, 'B3*C3')]]),
  sheet('Notes', [[text('sk-abcdefghijklmnop1234')]]),
  sheet('Private', [[text('hush')]], true)
)

/** A workbook the way other programs write them: shared and inline strings, a shared formula, 1904 dates. */
const foreign = (workbook = '', cells = '') =>
  zip([
    { name: 'xl/workbook.xml', data: `<?xml version="1.0"?><x:workbook xmlns:x="m" xmlns:r="r"><x:workbookPr date1904="1"/>${workbook}<x:sheets><x:sheet name="One" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Type="t/worksheet" Target="/xl/worksheets/s.xml"/></Relationships>' },
    { name: 'xl/sharedStrings.xml', data: '<sst><si><r><t>Sea </t></r><r><t xml:space="preserve">otter &amp; co</t></r><rPh><t>no</t></rPh></si></sst>' },
    { name: 'xl/styles.xml', data: '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="d/m/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>' },
    {
      name: 'xl/worksheets/s.xml',
      data: `<x:worksheet xmlns:x="m"><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>in_x000D_line</x:t></x:is></x:c><x:c r="C1" t="str"><x:f>UPPER("a1")</x:f><x:v>A1</x:v></x:c><x:c r="D1" s="1"><x:v>44000</x:v></x:c></x:row><x:row r="2"><x:c r="A2"><x:f t="shared" si="0" ref="A2:A3">B2*$C$1+SUM(B:B)&amp;"B2"&amp;LOG10(2)</x:f><x:v>1</x:v></x:c></x:row><x:row r="3"><x:c r="A3"><x:f t="shared" si="0"/><x:v>2</x:v></x:c>${cells}</x:row></x:sheetData><x:mergeCells><x:mergeCell ref="A1:B1"/></x:mergeCells></x:worksheet>`
    }
  ])

describe('zip and XML', () => {
  it('round-trips, byte for byte the same each time', () => {
    const entries = [{ name: 'a/海.txt', data: 'kelp '.repeat(100) }]
    expect(Buffer.from(zip(entries)).equals(Buffer.from(zip(entries)))).toBe(true)
    expect(unzip(Buffer.from(zip(entries))).get('a/海.txt')!.read().toString()).toBe(entries[0].data)
  })

  it('stops a file that unpacks past what it says (zip bomb)', () => {
    const bytes = Buffer.from(zip([{ name: 'x', data: Buffer.alloc(1_000_000) }]))
    // Lie about the size in the central directory.
    bytes.writeUInt32LE(10, bytes.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 24)
    expect(() => unzip(bytes).get('x')!.read()).toThrow()
    expect(() => unzip(Buffer.from(zip([{ name: 'x', data: Buffer.alloc(2000) }])), 1000)).toThrow(/big/)
  })

  it('refuses declarations, deep nesting and cut files', () => {
    expect(() => tree('<!DOCTYPE a [<!ENTITY b "bbbb">]><a>&b;</a>')).toThrow(/declarations/)
    expect(() => [...scan('<a>'.repeat(300))]).toThrow(/deep/)
    expect(() => tree('<a><b>')).toThrow()
    expect(tree('<a t="1 &gt; 0"><![CDATA[<x>]]></a>').kids[0]).toMatchObject({ attrs: { t: '1 > 0' }, kids: ['<x>'] })
  })
})

describe('Excel', () => {
  it('reads what other programs write', () => {
    const b = readXlsx(foreign())
    const [s] = b.sheets
    expect(b.dates1904).toBe(true)
    expect(s.rows[0].map((c) => c.v)).toEqual(['Sea otter & co', 'in\rline', 'A1', '2024-06-19'])
    expect(s.rows[0][2].f).toBe('UPPER("a1")')
    expect(s.rows[0][3]).toMatchObject({ type: 'date', fmt: 'd/m/yyyy' })
    expect(s.rows[2][0].f).toBe('B3*$C$1+SUM(B:B)&"B2"&LOG10(2)')
    expect(s.merges).toEqual(['A1:B1'])
  })

  it('writes what it reads back', () => {
    const b: XBook = {
      dates1904: false,
      sheets: [
        {
          name: 'Data',
          hidden: false,
          merges: ['A4:B4'],
          widths: [20, null, 8.5],
          frozen: { rows: 1, cols: 0 },
          rows: [
            [{ v: 'Head', type: 'text', fmt: 'b:' }, { v: 'When', type: 'text', fmt: 'b:' }],
            [{ v: '=cmd()', type: 'text' }, { v: '2026-03-01', type: 'date', fmt: 'yyyy-mm-dd' }, { v: true, type: 'bool' }],
            [{ v: 0.25, type: 'number', fmt: '0%' }, { v: 1234.5, type: 'number', fmt: '"HK$"#,##0.00' }, { v: 'x<y', type: 'text', f: '"x<"&"y"' }, { v: '14:30:00', type: 'date', fmt: 'h:mm:ss' }, { v: null, type: 'empty', f: 'A3*2' }]
          ]
        },
        sheet('Data', [], true)
      ]
    }
    const again = readXlsx(writeXlsx(b))
    expect(again.sheets[0]).toEqual(b.sheets[0])
    expect(again.sheets[1]).toMatchObject({ name: 'Data (2)', hidden: true })
  })

  it('round-trips many kinds of value', () => {
    let seed = 1
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const chars = 'ab =+-@<>&"\'_海\n\t'
    const cell = (): XCell => {
      const r = random()
      if (r < 0.4) return text(Array.from({ length: 1 + Math.floor(random() * 6) }, () => chars[Math.floor(random() * chars.length)]).join(''))
      if (r < 0.7) return num(Math.round((random() - 0.5) * 1e6) / 100)
      if (r < 0.8) return num(Math.floor(random() * 100), 'A1+1')
      return { v: random() < 0.5, type: 'bool' }
    }
    const rows = Array.from({ length: 50 }, () => Array.from({ length: 8 }, cell))
    expect(readXlsx(writeXlsx(book(sheet('R', rows)))).sheets[0].rows).toEqual(rows)
  })

  it('refuses passwords and damage kindly', () => {
    expect(() => readXlsx(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0]))).toThrow('This workbook has a password, so Otty can’t open it.')
    const whole = writeXlsx(budget)
    expect(() => readXlsx(whole.subarray(0, whole.length / 2))).toThrow(/damaged/)
    expect(() => readXlsx(foreign('<!DOCTYPE x>'))).toThrow(/damaged/)
  })

  it('reads 200,000 cells quickly and says what it left out', () => {
    const rows = Array.from({ length: 20_001 }, (_, r) => Array.from({ length: 10 }, (_, c) => num(r + c)))
    const bytes = writeXlsx(book(sheet('Big', rows)))
    const from = performance.now()
    const out = readXlsx(bytes)
    expect(performance.now() - from).toBeLessThan(10_000)
    expect(out.leftOut).toEqual({ sheets: 0, cells: 10 })
    // A lone cell far away doesn't fill the grid.
    expect(readXlsx(foreign('', '<x:c r="ZZZ999999"><x:v>1</x:v></x:c>')).leftOut?.cells).toBe(1)
  }, 30_000)

  it('shows the model both sheets, formulas and values, with secrets hidden', async () => {
    const doc = await read('budget.xlsx', writeXlsx(budget))
    const [out] = fitFiles([{ name: 'budget.xlsx', doc }])
    expect(out.text).toContain('[File 1: budget.xlsx · 3 sheets]')
    expect(out.text).toContain('### Sheet "Budget" (rows 1–3 of 3, columns A–D)')
    expect(out.text).toContain('| 2 | Fish | 2.5 | 5 | =B2*C2 → 12.5 |')
    expect(out.text).toContain('[hidden key]')
    expect(out.text).not.toContain('sk-abcdef')
    expect(out.text).toContain('Sheet "Private" (hidden, not sent)')
    expect(out.text).not.toContain('hush')
    expect((doc as Extract<Extracted, { kind: 'xlsx' }>).tables[0]).toMatchObject({ source: 'budget.xlsx (Budget)', columns: ['Item', 'Cost', 'Count', 'Total'] })
    expect(workbookParts(writeXlsx(book(sheet('Empty', []))), 'e.xlsx').pages).toEqual(['### Sheet "Empty" (empty)'])
  })
})

describe('PowerPoint and Word', () => {
  it('reads a deck’s slides in order, with tables, charts, pictures and notes, secrets hidden', async () => {
    const deck = new PptxGen()
    const one = deck.addSlide()
    one.addText('Second line', { x: 1, y: 3, w: 5, h: 1 })
    one.addText('First line', { x: 1, y: 1, w: 5, h: 1 })
    one.addTable([[{ text: 'Otter' }, { text: 'Kg' }], [{ text: 'Kai' }, { text: '24' }]], { x: 1, y: 4 })
    one.addImage({ data: 'image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', x: 1, y: 6, w: 1, h: 1, altText: 'a map of the route' })
    one.addNotes('The key is sk-abcdefghijklmnop1234')
    deck.addSlide().addChart(deck.ChartType.bar, [{ name: 'Fish', labels: ['Mon', 'Tue'], values: [3, 5] }], { x: 1, y: 1, w: 5, h: 3 })
    const bytes = (await deck.write({ outputType: 'nodebuffer' })) as Buffer
    const { pages } = deckParts(bytes)
    expect(pages[0]).toMatch(/^## Slide 1[\s\S]*First line\nSecond line[\s\S]*\| Kai \| 24 \|[\s\S]*\[Picture: a map of the route\][\s\S]*Notes: The key is \[hidden key\]/)
    expect(pages[1]).toContain('| Tue | 5 |')
    expect(await read('talk.pptx', bytes)).toMatchObject({ kind: 'pptx', hidden: 1 })
  })

  it('still reads a Word document', async () => {
    const bytes = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('Otters hold hands.')] }] }))
    expect(await read('a.docx', bytes)).toMatchObject({ kind: 'docx', text: 'Otters hold hands.' })
  })

  it('names the newer format for an older one', async () => {
    await expect(read('old.ppt', Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow('Save it as .pptx')
  })
})

/** A PDF of `pages`, each a picture (a scan) when `text` is empty. */
function pdf(pages: string[]): Buffer {
  const objs: (string | Buffer)[] = []
  const add = (o: string | Buffer) => objs.push(o)
  const stream = (dict: string, data: Buffer) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream')])
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`)
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  add(stream('/Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode', deflateSync(Buffer.alloc(256, 200))))
  pages.forEach((words, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> /XObject << /Im 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`)
    add(stream('', Buffer.from(words ? `BT /F1 10 Tf 40 700 Td (${words}) Tj ET` : 'q 612 0 0 792 0 0 cm /Im Do Q')))
  })
  const chunks = [Buffer.from('%PDF-1.4\n')]
  const offsets: number[] = []
  let at = chunks[0].length
  objs.forEach((o, i) => {
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(o), Buffer.from('\nendobj\n')])
    offsets.push(at)
    at += chunk.length
    chunks.push(chunk)
  })
  chunks.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`))
  return Buffer.concat(chunks)
}

const line = (words: string) => [{ text: words, box: { x: 0, y: 0, w: 1, h: 0.1 } }]

describe('scans and Apple files', () => {
  it('takes the picture of a scanned page and puts the words read back, masked', async () => {
    const doc = (await read('scan.pdf', pdf(['A typed page with plenty of words on it', '']))) as Extract<Extracted, { kind: 'pdf' }>
    expect(doc.ocr).toHaveLength(1)
    expect(Buffer.from(doc.ocr![0].image).subarray(1, 4).toString()).toBe('PNG')
    const seen: number[] = []
    const out = await readScans(doc, async () => line('key sk-abcdefghijklmnop1234'), (done) => seen.push(done), () => true)
    expect(out.pages[1]).toBe('key [hidden key]')
    expect(out).not.toHaveProperty('ocr')
    expect(seen).toEqual([1])
  })

  it('says so when no words are found, or off a Mac', async () => {
    const doc = (await read('blank.pdf', pdf(['']))) as Extract<Extracted, { kind: 'pdf' }>
    await expect(readScans(doc, async () => [], () => {}, () => true)).rejects.toThrow('Otty couldn’t find words in these pages.')
    await expect(readScans(doc, null, () => {}, () => true)).rejects.toThrow('Reading scanned pages needs the Mac app.')
  })

  it('writes 1-bit and colour pictures', () => {
    expect(encodePng({ width: 9, height: 2, kind: 1, data: new Uint8Array(4) }).subarray(1, 4).toString()).toBe('PNG')
    expect(() => encodePng({ width: 9, height: 2, kind: 2, data: new Uint8Array(4) })).toThrow()
  })

  it('reads a Pages file’s preview, else its first page’s picture, else asks for an export', async () => {
    expect(await read('a.pages', zip([{ name: 'QuickLook/Preview.pdf', data: pdf(['Words from the preview of the file']) }]))).toMatchObject({ kind: 'pdf', pages: ['Words from the preview of the file'] })
    expect(await read('b.key', zip([{ name: 'preview.jpg', data: 'jpg' }]))).toMatchObject({ onlyFirst: true, ocr: [{ page: 0 }] })
    await expect(read('c.numbers', zip([{ name: 'Index/x.iwa', data: 'x' }]))).rejects.toThrow('Export it from Numbers as a PDF or Excel file, then try again.')
    await expect(read('server.key', Buffer.from('-----BEGIN KEY'))).rejects.toThrow('can’t read this kind of file')
  })
})

describe('long documents', () => {
  const pages = Array.from({ length: 300 }, (_, i) => `Chapter ${i + 1}\n${i === 211 ? 'The golden urchin lives here. ' : ''}${'otters swim in kelp '.repeat(100)}`)

  it('sends an outline and the first pages, and keeps the rest', () => {
    const [out] = fitFiles([{ name: 'long.pdf', doc: { kind: 'pdf', pages } }], 8000)
    expect(out.long).toHaveLength(300)
    expect(out.text).toContain('read_file')
    expect(out.text).toContain('1: Chapter 1')
    expect(out.text).toContain('--- page 1 ---')
    expect(out.text).not.toContain('golden urchin')
    expect(out.note).toMatch(/^Otty read the first \d+ of 300 pages, and can look up the rest\.$/)
  })

  it('finds and reads pages, only in this chat’s files', () => {
    keep('mine', { name: 'long.pdf', messageId: 'm', pages })
    keep('theirs', { name: 'secret.pdf', messageId: 'n', pages: ['their golden urchin'] })
    const found = readKept('mine', 'long.pdf', '', 'golden urchin')
    expect(found.text).toContain('--- page 212 ---')
    expect(found.text.length).toBeLessThanOrEqual(6000 + 300)
    expect(readKept('mine', 'long.pdf', '12-13', '').text).toMatch(/^--- page 12 ---[\s\S]*--- page 13 ---/)
    const other = readKept('mine', 'secret.pdf', '1', '')
    expect(other.found).toBe(false)
    expect(other.text).not.toContain('their golden')
    expect(readKept('mine', 'long.pdf', '999', '').text).toContain('has pages 1-300')
    dropChat('mine')
    expect(readKept('mine', 'long.pdf', '1', '').text).toContain('attach it again')
  })
})
