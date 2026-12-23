import { useContext, useState } from 'react'
import { DocsContext } from '../docs/context'
import type { FileAttachment, FileKind } from '../../../shared/types'
import type { Chip } from '../lib/useAttachments'
import { HiddenSheet } from './HiddenSheet'
import { Icon } from './Icon'
import { t } from '../../../shared/i18n'

const ICON: Record<FileKind, string> = {
  pdf: 'file-pdf',
  docx: 'file-word',
  doc: 'document',
  image: 'picture',
  text: 'document',
  code: 'file-code',
  notebook: 'notebook',
  xlsx: 'file-excel',
  pptx: 'file-powerpoint',
  pages: 'document',
  numbers: 'file-spreadsheet',
  keynote: 'presentation'
}
const kindName = (kind: FileKind): string => ({
  pdf: 'PDF',
  docx: 'Word document',
  doc: 'Document',
  image: 'Picture',
  text: 'Text',
  code: 'Code',
  notebook: 'Notebook',
  xlsx: t('Excel workbook'),
  pptx: t('PowerPoint'),
  pages: t('Pages document'),
  numbers: t('Numbers spreadsheet'),
  keynote: t('Keynote')
})[kind]

const count = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`

/** "12 pages", "Python · 240 lines", "Notebook · 18 cells", with "· 2 keys hidden" when Otty hid any. */
export function detail(f: FileAttachment): string {
  const what =
    f.pages ? count(f.pages, 'page')
    : f.slides ? (f.slides === 1 ? t('1 slide') : t('{count} slides', { count: f.slides }))
    : f.sheets ? (f.sheets === 1 ? t('1 sheet') : t('{count} sheets', { count: f.sheets }))
    : f.kind === 'code' && f.lines ? `${f.lang ?? 'Code'} · ${count(f.lines, 'line')}`
    : f.kind === 'notebook' && f.cells ? `Notebook · ${count(f.cells, 'cell')}`
    : kindName(f.kind)
  return f.hidden ? `${what} · ${f.hidden === 1 ? '1 key' : `${f.hidden} keys`} hidden` : what
}

/** Shown under the chip when something was hidden before sending. */
export function hiddenNote(f: FileAttachment): string | null {
  if (!f.hidden) return null
  return `Otty hid ${f.hidden === 1 ? '1 thing' : `${f.hidden} things`} that looked like keys or passwords`
}

function titleOf(name: string, f?: FileAttachment): string {
  const note = f && hiddenNote(f)
  return note ? `${name}\n${note} before sending.` : name
}

function Thumb({ file }: { file?: FileAttachment }) {
  if (file?.thumb) return <img className="file-chip__thumb" src={file.thumb} alt="" />
  return (
    <span className="file-chip__icon">
      <Icon name={file ? ICON[file.kind] : 'document'} />
    </span>
  )
}

/** The files waiting to go with the next message. */
export function FileTray({ chips, onRemove }: { chips: Chip[]; onRemove: (id: string) => void }) {
  return (
    <div className="file-tray">
      {chips.map((c) => (
        <div key={c.id} className={`file-chip file-chip--${c.state}`} title={c.message ?? titleOf(c.name, c.file)}>
          {c.state === 'error' ? (
            <span className="file-chip__icon">
              <Icon name="triangle-warning" />
            </span>
          ) : (
            <Thumb file={c.file} />
          )}
          <span className="file-chip__text">
            <span className="file-chip__name">{c.name}</span>
            <span className="file-chip__detail">
              {c.state === 'reading' ? <span className="dots">{c.progress ? t('Reading page {page} of {total}', c.progress) : 'Reading'}</span> : c.state === 'error' ? c.message : detail(c.file!)}
            </span>
          </span>
          <button className="file-chip__x" title="Remove" onClick={() => onRemove(c.id)}>
            <Icon name="cross-small" />
          </button>
        </div>
      ))}
    </div>
  )
}

/** The files sent with a message, with a note when only part of one was read. */
export function FileList({ files }: { files: FileAttachment[] }) {
  return (
    <div className="file-tray file-tray--sent">
      {files.map((f) => (
        <div key={f.id} className="file-chip" title={titleOf(f.name, f)}>
          <Thumb file={f} />
          <span className="file-chip__text">
            <span className="file-chip__name">{f.name}</span>
            <span className="file-chip__detail">{f.note ?? detail(f)}</span>
          </span>
          {(f.kind === 'xlsx' || /\.(csv|tsv)$/i.test(f.name)) && <OpenAsSheet file={f} />}
        </div>
      ))}
      {files.map((f) => (
        <FileHidden key={f.id} file={f} />
      ))}
    </div>
  )
}

/** An attached spreadsheet, made into a sheet of Otty's (D-118c). Not in the quick view, which has no page. */
function OpenAsSheet({ file }: { file: FileAttachment }) {
  const open = useContext(DocsContext)
  const [error, setError] = useState('')
  if (!open) return null
  return (
    <>
      <button
        className="icon-btn icon-btn--sm"
        title={t('Open as a sheet')}
        aria-label={t('Open as a sheet')}
        onClick={() => void window.otty.sheetFromFile(file.id).then((r) => ('id' in r ? open(r.id) : setError(r.error)))}
      >
        <Icon name="table" />
      </button>
      {error && (
        <span className="file-chip__error" role="status">
          {error}
        </span>
      )}
    </>
  )
}

/** "budget.csv: 2 keys hidden", tapped to see which lines (D-40). */
function FileHidden({ file }: { file: FileAttachment }) {
  const [open, setOpen] = useState(false)
  if (!file.hidden) return null
  return (
    <div className="file-hidden">
      <button className="hidden-line" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="shield-check" />
        <span>
          {file.name}: {file.hidden === 1 ? '1 key' : `${file.hidden} keys`} hidden
        </span>
      </button>
      {open && <HiddenSheet id={file.id} />}
    </div>
  )
}
