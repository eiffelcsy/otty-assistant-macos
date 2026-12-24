import { useContext, useEffect, useRef, useState } from 'react'
import { docFacts, docMeta, docBody } from '../../../shared/doc'
import type { DrawingResult } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { DocsContext } from '../docs/context'
import { Markdown } from '../panel/Markdown'
import type { PebbleRef } from './DrawingCard'

// D-87, Spec 14 Part 5: a look-up's report as a doc, a thing to keep rather than a scroll of chat. The drawing card's
// frame and actions: Keep is the one word button; Read it all, Copy and Save as PDF are icons.

const saidWords = (r: DrawingResult): string | null => ({ copied: t('Copied'), saved: t('Saved'), cancelled: null, failed: t('Otty couldn’t do that') })[r]

/** The doc as plain HTML for the PDF, made by React (so every word is escaped) and printed by main with no scripts. */
export async function docHtml(code: string): Promise<string> {
  const { renderToStaticMarkup } = await import('react-dom/server')
  return renderToStaticMarkup(<Markdown text={code} />)
}

export function DocCard({ code, done, pebble }: { code: string; done: boolean; pebble?: PebbleRef }) {
  const facts = docFacts(code)
  const openDoc = useContext(DocsContext)
  /** D-118: the report as a document of the user's own. */
  const edit = async () => {
    if (!pebble || !openDoc) return
    const id = await window.otty.createDoc('doc', pebble.answerId, pebble.index)
    if (id) openDoc(id)
  }
  const [kept, setKept] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { answerId, index } = pebble ?? {}
  useEffect(() => {
    if (answerId === undefined || index === undefined || !done) return
    let live = true
    void window.otty.keptPebbles(answerId).then((k) => live && setKept(k.includes(index)))
    return () => {
      live = false
    }
  }, [answerId, index, done])
  const clear = useRef<ReturnType<typeof setTimeout>>(undefined)
  const flash = (text: string | null) => {
    clearTimeout(clear.current)
    setSaid(text)
    if (text) clear.current = setTimeout(() => setSaid(null), 1800)
  }
  const keep = async () => {
    if (pebble && (await window.otty.keepPebble(pebble.answerId, pebble.index, !kept))) setKept(!kept)
  }
  const open = () => void window.otty.showDrawing({ kind: 'doc', title: facts.title, text: code })
  const copy = () => {
    void window.otty.copyText(code)
    flash(t('Copied'))
  }
  const pdf = async () => {
    if (busy) return
    setBusy(true)
    try {
      flash(saidWords(await window.otty.exportDrawing({ kind: 'doc', html: await docHtml(code), name: facts.title }, 'pdf')))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="drawing-card doc-card">
      <div className="doc-card__head">
        <Icon name="doc" className="doc-card__glyph" />
        <div>
          <div className="doc-card__title">{facts.title}</div>
          <div className="doc-card__meta">{docMeta(facts)}</div>
        </div>
      </div>
      <div className="doc-card__preview">
        <div inert>
          <Markdown text={docBody(code)} />
        </div>
        <button className="doc-card__open" onClick={open} title={t('Read it all')} aria-label={t('Read {title}', { title: facts.title })} />
      </div>
      {done && (
        <div className="drawing-card__bar">
          <button className="icon-btn icon-btn--sm" title={t('Read it all')} onClick={open}>
            <Icon name="expand" />
          </button>
          <button className="icon-btn icon-btn--sm" title={t('Copy')} onClick={copy}>
            <Icon name="copy-alt" />
          </button>
          <button className="icon-btn icon-btn--sm" title={t('Save PDF')} disabled={busy} onClick={() => void pdf()}>
            <Icon name="download" />
          </button>
          {pebble && openDoc && (
            <button className="icon-btn icon-btn--sm" title={t('Edit')} onClick={() => void edit()}>
              <Icon name="pencil" />
            </button>
          )}
          {pebble && (
            <button className={`copy-btn drawing-card__keep${kept ? ' drawing-card__keep--on' : ''}`} aria-pressed={kept} onClick={() => void keep()}>
              <Icon name="pouch" solid={kept} />
              {kept ? t('Kept') : t('Keep')}
            </button>
          )}
          {said && <span className="drawing-card__said">{said}</span>}
        </div>
      )}
    </div>
  )
}
