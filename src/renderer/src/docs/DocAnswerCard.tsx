import { useContext, useEffect, useState } from 'react'
import type { DocRef, DocView } from '../../../shared/types'
import { docPreview } from '../../../shared/docs/blocks'
import { deckPreview } from '../../../shared/docs/deck'
import { sheetPreview } from '../../../shared/docs/sheet'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { DocsContext } from './context'

/** A document an answer made or suggested changes to (D-118). */
export function DocAnswerCard({ doc }: { doc: DocRef }) {
  const open = useContext(DocsContext)
  const [view, setView] = useState<DocView | null | undefined>(undefined)
  useEffect(() => {
    // The quick view has no page and no way to ask.
    if (!open) return
    const load = () => void window.otty.getDoc(doc.id).then((v) => setView(v ?? null))
    load()
    return window.otty.onDocs((e) => e.id === doc.id && load())
  }, [doc.id, open])
  const proposal = doc.proposal !== undefined && view?.proposal?.n === doc.proposal && !view.proposal.stale ? view.proposal : null
  const count = proposal?.changes.length ?? 0
  const gone = view === null
  const line = !open ? t('Continue in chat to open it.') : gone ? t('This document was removed.') : proposal ? (count === 1 ? t('1 change to look at') : t('{n} changes to look at', { n: count })) : view ? doc.kind === 'sheet' ? sheetPreview(view.body) : (doc.kind === 'slides' ? deckPreview : docPreview)(view.body, 160) : ''
  const decide = (keep: boolean) => proposal && void window.otty.decideDoc(doc.id, proposal.n, proposal.changes.map((c) => c.id), keep)
  return (
    <div className="drawing-card doc-ref">
      <div className="doc-card__head">
        <Icon name={doc.kind === 'slides' ? 'presentation' : doc.kind === 'sheet' ? 'table' : 'document'} className="doc-card__glyph" />
        <div className="doc-ref__words">
          <div className="doc-card__title">{view?.doc.title || doc.title}</div>
          <div className="doc-ref__line">{line}</div>
        </div>
      </div>
      {open && !gone && (
        <div className="drawing-card__bar">
          <button className="btn btn--primary btn--small" onClick={() => open(doc.id)}>
            {t('Open')}
          </button>
          {proposal && (
            <>
              <button className="btn btn--soft btn--small" onClick={() => decide(true)}>
                {t('Keep')}
              </button>
              <button className="btn btn--quiet btn--small" onClick={() => decide(false)}>
                {t('Leave')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
