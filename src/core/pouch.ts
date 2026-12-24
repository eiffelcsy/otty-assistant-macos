import type { DocStore } from './docs/store'
import type { PebbleStore } from './pebbles'
import type { Job } from './jobs/types'
import { toDocx } from './docs/docx'
import { toPptx } from './docs/pptx'
import { deckFromSlides } from '../shared/docs/deck'
import { writeXlsx, type XCell } from './files/xlsx'
import { offerKept } from './files/registry'
import { withoutUrls } from './knownUrls'
import { maskSecrets } from '../shared/secrets'
import { findRanges, parseQuery } from '../shared/match'
import { parseChecklist } from '../shared/checklist'
import { tableMarkdown, tableRows } from '../shared/pouchText'
import { KIND_LABELS, pebblesOf, type KeptPebble, type Look } from '../shared/pebbles'
import type { PendingFile } from '../shared/types'
import type { PictureData } from '../shared/pictures'

// D-121: what the Pouch does with what it holds: find words in it, make a file of it, hand it to a chat, and look
// its question up again. No electron: the shell draws pictures and owns the files.

const stepLines = (code: string): string => (parseChecklist(code)?.steps ?? []).map((s) => `- [ ] ${s.text}`).join('\n')

/** The words inside a kept thing. A made picture is only bytes. */
const words = (p: Pick<KeptPebble, 'drawing' | 'code'>): string =>
  p.drawing === 'image' ? '' : p.drawing === 'checklist' ? stepLines(p.code) : p.drawing === 'page' ? p.code.replace(/<style[\s\S]*?<\/style>|<[^>]*>/g, ' ') : p.code

export function searchPouch(store: PebbleStore, docs: DocStore, query: string): string[] {
  const terms = parseQuery(query)
  if (!terms.length) return []
  const has = (...text: string[]) => terms.every((term) => findRanges(text.join(' '), [term]).length > 0)
  return [
    ...store.all().filter((p) => has(p.title, KIND_LABELS[p.kind], p.shelf ?? '', p.chatTitle ?? '', words(p))).map((p) => `${p.answerId}:${p.index}`),
    ...docs.list().filter((d) => has(d.title, docs.get(d.id)?.body ?? '')).map((d) => `doc:${d.id}`)
  ]
}

/** What a kept thing becomes outside Otty. `png` and `pdf` are drawn by the shell: slides with a diagram stay a PDF,
 * because PowerPoint's would leave it out. */
export const fileType = ({ drawing, code }: Pick<KeptPebble, 'drawing' | 'code'>): 'png' | 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'md' =>
  drawing === 'slides' && !/^~~~mermaid/m.test(code) ? 'pptx' : drawing === 'table' ? 'xlsx' : drawing === 'note' || drawing === 'doc' ? 'docx' : drawing === 'checklist' ? 'md' : drawing === 'slides' ? 'pdf' : 'png'

const cell = (text: string, head: boolean): XCell =>
  !head && /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(text) ? { v: Number(text), type: 'number' } : { v: text, type: 'text', ...(head ? { fmt: 'b:' } : {}) }

/** The file's bytes, for the kinds made from words. */
export async function textFile(p: Pick<KeptPebble, 'drawing' | 'code' | 'title'>): Promise<Uint8Array | string> {
  if (p.drawing === 'table') {
    const rows = tableRows(p.code).map((r, i) => r.map((c) => cell(c, i === 0)))
    return writeXlsx({ dates1904: false, sheets: [{ name: 'Table', hidden: false, rows, merges: [], widths: [], frozen: { rows: 1, cols: 0 } }] })
  }
  if (p.drawing === 'checklist') return `# ${p.title}\n\n${stepLines(p.code)}\n`
  return p.drawing === 'slides' ? toPptx(deckFromSlides(p.code)) : toDocx(p.code)
}

/** The kept thing as a chip for the message box. Its addresses are dropped, so none counts as the user's own. */
export function askAbout(p: KeptPebble): PendingFile {
  if (p.drawing === 'image') {
    const made = JSON.parse(p.code) as PictureData
    return offerKept({ name: p.title, kind: 'image' }, { image: { dataUrl: made.src, width: made.width, height: made.height } })
  }
  const inside =
    p.drawing === 'table' ? tableMarkdown(p.code) : p.drawing === 'checklist' ? stepLines(p.code) : p.drawing === 'note' || p.drawing === 'doc' ? p.code : `\`\`\`${p.drawing}\n${p.code}\n\`\`\``
  return offerKept({ name: p.title, kind: 'text' }, { doc: { kind: 'text', text: withoutUrls(maskSecrets(`Kept earlier: ${p.title}\n\n${inside}`).text) } })
}

/** The kinds a new look-up can bring back. */
const AGAIN: ReadonlySet<KeptPebble['kind']> = new Set(['chart', 'diagram', 'table', 'note'])
export const canRefresh = (kind: KeptPebble['kind']): boolean => AGAIN.has(kind)

export function againBrief(p: KeptPebble, ask: string): string {
  const shape =
    p.kind === 'table'
      ? `Put the result in a Markdown table with these columns: ${tableRows(p.code)[0]?.join(', ')}.`
      : p.kind === 'note'
        ? ''
        : `Show the result as a mermaid ${p.kind} block, like the earlier one.`
  return `Look this up again and report what is true now.\n\n${ask}${shape ? `\n\n${shape}` : ''}`
}

/** The new version in a report: the same kind of thing, or null when it has none. */
export function freshFrom(p: KeptPebble, report: string): string | null {
  const text = report.replace(/^```doc[^\n]*\n([\s\S]*?)^```\s*$/gm, '$1').trim()
  if (p.kind === 'note') return text || null
  return pebblesOf({ text }).find((x) => x.kind === p.kind)?.code ?? null
}

/** Look-ups that have finished leave their new version on the stone; ones that failed or are gone let go. */
export async function settleFresh(store: PebbleStore, jobs: () => Promise<Job[]>, report: (threadId: string) => Promise<string>, now = Date.now()): Promise<void> {
  const waiting = store.all().filter((p) => p.look?.job)
  if (!waiting.length) return
  const all = await jobs()
  for (const p of waiting) {
    const look = p.look as Look
    const job = all.find((j) => j.id === look.job)
    if (job && !['done', 'failed'].includes(job.status)) continue
    const code = job?.status === 'done' && job.resultThread ? freshFrom(p, await report(job.resultThread)) : null
    store.setLook(p.answerId, p.index, { ask: look.ask, ...(code ? { fresh: { code, at: now } } : {}) })
  }
}

/** Takes the new version in place of the old, or leaves it. */
export function takeFresh(store: PebbleStore, answerId: string, index: number, use: boolean, now = Date.now()): void {
  const row = store.get(answerId, index)
  if (!row?.look?.fresh) return
  if (use) store.keep({ ...row, code: row.look.fresh.code, kept: now })
  store.setLook(answerId, index, { ask: row.look.ask })
}
