// Office files, scanned pages and long documents (D-117). The files are made here; the text reader is faked.
import { writeFileSync } from 'fs'
import { join } from 'path'
import { deflateSync } from 'zlib'
import type { Page } from '@playwright/test'
import PptxGen from 'pptxgenjs'
import { writeXlsx, type XCell } from '../../../src/core/files/xlsx'
import { expect, test, type Otty } from '../fixtures'
import type { ModelBody, World } from '../world/server'

const trayChip = (panel: Page, name: string) => panel.locator('.file-tray:not(.file-tray--sent) .file-chip', { hasText: name })
const turn = (needle: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(needle)
const sent = (world: World) => JSON.stringify(world.modelRequests())

async function attach(otty: Otty, panel: Page, path: string): Promise<void> {
  await otty.control((c, p) => c.nextOpen(p), [path])
  await panel.getByRole('button', { name: 'Attach files' }).click()
}

/** A PDF whose pages hold these words; an empty one is a picture of a page instead. */
function makePdf(path: string, pages: string[]): void {
  const objs: Buffer[] = []
  const add = (o: string | Buffer) => objs.push(Buffer.from(o))
  const stream = (dict: string, data: Buffer) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream')])
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`)
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  add(stream('/Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode', deflateSync(Buffer.alloc(256, 200))))
  pages.forEach((words, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> /XObject << /Im 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`)
    const lines = words.match(/.{1,80}/g)?.map((l) => `(${l}) Tj T*`).join(' ')
    add(stream('', Buffer.from(lines ? `BT /F1 10 Tf 40 760 Td 12 TL ${lines} ET` : 'q 612 0 0 792 0 0 cm /Im Do Q')))
  })
  const chunks = [Buffer.from('%PDF-1.4\n')]
  const offsets: number[] = []
  let at = chunks[0].length
  objs.forEach((o, i) => {
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')])
    offsets.push(at)
    at += chunk.length
    chunks.push(chunk)
  })
  chunks.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`))
  writeFileSync(path, Buffer.concat(chunks))
}

const text = (v: string): XCell => ({ v, type: 'text' })
const num = (v: number, f?: string): XCell => ({ v, type: 'number', ...(f ? { f } : {}) })

test('an Excel workbook goes with both sheets, the formula and its value', { tag: '@step-1041' }, async ({ otty, world }) => {
  const path = join(otty.home, 'club.xlsx')
  const sheet = (name: string, rows: XCell[][]) => ({ name, hidden: false, rows, merges: [], widths: [] })
  writeFileSync(path, writeXlsx({ dates1904: false, sheets: [sheet('Budget', [[text('Item'), text('Cost'), text('Total')], [text('Fish'), num(5), num(10, 'B2*2')]]), sheet('Members', [[text('Kai')]])] }))
  world.reply(turn('[File 1: club.xlsx · 2 sheets]'), { say: 'Fish comes to 10.' })
  world.backgroundReply = 'Club budget'
  const panel = await otty.openPanel()
  await attach(otty, panel, path)
  await expect(trayChip(panel, 'club.xlsx')).toContainText('2 sheets')
  await otty.ask(panel, 'What is the total?')
  await expect(panel.getByText('Fish comes to 10.')).toBeVisible()
  expect(sent(world)).toContain('=B2*2 → 10')
  expect(sent(world)).toContain('Sheet \\"Members\\"')
})

test('a PowerPoint goes with its slides and notes', { tag: '@step-1042' }, async ({ otty, world }) => {
  const path = join(otty.home, 'talk.pptx')
  const deck = new PptxGen()
  const slide = deck.addSlide()
  slide.addText('Otters hold hands', { x: 1, y: 1, w: 6, h: 1 })
  slide.addNotes('Mention the kelp')
  await deck.writeFile({ fileName: path })
  world.reply(turn('[File 1: talk.pptx · 1 slide]'), { say: 'One slide about holding hands.' })
  world.backgroundReply = 'Otter talk'
  const panel = await otty.openPanel()
  await attach(otty, panel, path)
  await expect(trayChip(panel, 'talk.pptx')).toContainText('1 slide')
  await otty.ask(panel, 'What is in it?')
  await expect(panel.getByText('One slide about holding hands.')).toBeVisible()
  expect(sent(world)).toContain('Otters hold hands')
  expect(sent(world)).toContain('Notes: Mention the kelp')
})

test('a scanned PDF’s words are read on the Mac', { tag: '@step-1043' }, async ({ otty, world }) => {
  const path = join(otty.home, 'scan.pdf')
  makePdf(path, [''])
  await otty.control((c) => c.mac({ ocr: ['The lease ends in June.'] }))
  world.reply(turn('The lease ends in June.'), { say: 'It ends in June.' })
  world.backgroundReply = 'Lease'
  const panel = await otty.openPanel()
  await attach(otty, panel, path)
  await expect(trayChip(panel, 'scan.pdf')).toContainText('1 page')
  await otty.ask(panel, 'When does it end?')
  await expect(panel.getByText('It ends in June.')).toBeVisible()
})

test('a 300-page document can be searched past what was sent, and cited', { tag: '@step-1044' }, async ({ otty, world }) => {
  const path = join(otty.home, 'long.pdf')
  const filler = 'otters swim in the kelp all day. '.repeat(30)
  makePdf(path, Array.from({ length: 300 }, (_, i) => (i === 211 ? `The golden urchin lives here. ${filler}` : filler)))
  world.reply(turn('golden urchin'), { calls: [{ name: 'read_file', args: { file: 'long.pdf', find: 'golden urchin' } }] }, { say: 'The golden urchin lives in the kelp (p. 212).' })
  world.backgroundReply = 'Urchin'
  const panel = await otty.openPanel()
  await attach(otty, panel, path)
  await expect(trayChip(panel, 'long.pdf')).toContainText('300 pages')
  await otty.ask(panel, 'Where is the golden urchin?')
  await expect(panel.getByText('(p. 212)')).toBeVisible()
  expect(sent(world)).toContain('--- page 212 ---')
})

test('a workbook with a password is turned away and nothing is sent', { tag: '@step-1045' }, async ({ otty, world }) => {
  const path = join(otty.home, 'payroll.xlsx')
  writeFileSync(path, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
  const panel = await otty.openPanel()
  await attach(otty, panel, path)
  await expect(trayChip(panel, 'payroll.xlsx')).toContainText('This workbook has a password, so Otty can’t open it.')
  expect(world.modelRequests()).toEqual([])
})
