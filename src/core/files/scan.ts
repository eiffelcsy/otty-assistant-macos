import type { Extracted } from './extract'
import { FileError } from './errors'
import { maskSecrets } from '../../shared/secrets'
import { rowsOf } from '../../shared/readingOrder'
import { t } from '../../shared/i18n'
import type { OcrLine } from '../../shared/types'

// Scanned pages: the file reader hands their pictures over, main reads the words on the Mac, and this puts them back
// into their pages. Every word is masked here, before anything else sees it.

type Pdf = Extract<Extracted, { kind: 'pdf' }>
export type ReadPicture = (png: Buffer) => Promise<OcrLine[] | null>

const AT_ONCE = 2

/** `ocr` is null off a Mac. `going` is false once the user has removed the file. */
export async function readScans(doc: Pdf, ocr: ReadPicture | null, onPage: (done: number, total: number) => void, going: () => boolean): Promise<Pdf> {
  const { ocr: scans = [], ...rest } = doc
  const pages = [...doc.pages]
  let hidden = doc.hidden ?? 0
  const hiddenLines = [...(doc.hiddenLines ?? [])]
  if (ocr) {
    let next = 0
    let done = 0
    const one = async () => {
      while (next < scans.length && going()) {
        const { page, image } = scans[next++]
        const lines = await ocr(Buffer.from(image))
        const words = rowsOf(lines ?? []).map((row) => row.map((l) => l.text).join(' ')).join('\n')
        const masked = maskSecrets(words, { lines: true })
        hidden += masked.hidden
        hiddenLines.push(...(masked.lines ?? []))
        if (masked.text.trim()) pages[page] = masked.text
        onPage(++done, scans.length)
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, one))
  }
  if (!pages.some((p) => p.trim())) throw new FileError(ocr ? t('Otty couldn’t find words in these pages.') : t('Reading scanned pages needs the Mac app.'))
  return { ...rest, pages, ...(hidden ? { hidden, hiddenLines } : {}) }
}
