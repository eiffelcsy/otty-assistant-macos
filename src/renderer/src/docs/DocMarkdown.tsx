import { useEffect, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import type { PouchItem } from '../../../shared/types'
import { drawingKind } from '../../../shared/drawing'
import { t } from '../../../shared/i18n'
import { DrawingCard } from '../draw/DrawingCard'
import { NoRemoteImage } from '../panel/Markdown'
import type { Drawn } from '../draw/render'
import { drawOne } from '../pouch/Stone'
import { SlideView } from '../draw/SlideView'

// One block of a document (D-118): real heading levels, pictures only from what was drawn or kept on this Mac.

const PEBBLE = /^!\[([^\]]*)\]\(pebble:([^:)]+):(\d+)\)$/

/** The kept Pebble a picture block names, by its answer and place. */
export async function keptPebble(answerId: string, index: number): Promise<PouchItem | undefined> {
  return (await window.otty.pouch()).find((p) => p.answerId === answerId && p.index === index)
}

function KeptPicture({ answerId, index, alt }: { answerId: string; index: number; alt: string }) {
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    let live = true
    void keptPebble(answerId, index).then(async (p) => {
      if (!p) return live && setGone(true)
      const d = await drawOne(p.drawing, p.code)
      if (live) setDrawn(d)
    })
    return () => {
      live = false
    }
  }, [answerId, index])
  if (gone || drawn?.kind === 'error') return <p className="md-picture">{alt ? t('A picture that isn’t in your Pouch any more: {name}', { name: alt }) : t('A picture that isn’t in your Pouch any more')}</p>
  if (!drawn) return <p className="md-picture">{alt}</p>
  return <div className="doc-picture">{drawn.kind === 'picture' ? <img src={drawn.dataUrl} alt={alt} draggable={false} /> : <SlideView page={drawn.pages[0]} />}</div>
}

function Pre({ children }: { children?: ReactNode }) {
  const code = (children as { props?: { className?: string; children?: unknown } } | undefined)?.props
  const lang = code?.className?.replace('language-', '') ?? null
  const kind = drawingKind(lang)
  if (kind && kind !== 'slides') return <DrawingCard kind={kind} code={(typeof code?.children === 'string' ? code.children : '').replace(/\n$/, '')} host={{ done: true, ask: () => {} }} />
  return <pre>{children}</pre>
}

const Link = ({ href, children }: { href?: string; children?: ReactNode }) => (
  <a href={href} tabIndex={-1} onClick={(e) => e.preventDefault()}>
    {children}
  </a>
)

/** A box that can be ticked; the editor finds which one by its place in the block. */
const Box = ({ checked }: { checked?: boolean }) => <input type="checkbox" className="check doc-check" checked={Boolean(checked)} readOnly aria-label={t('Done')} />

const components = { a: Link, img: NoRemoteImage, pre: Pre, input: Box }

export function DocBlock({ text }: { text: string }) {
  const picture = text.match(PEBBLE)
  if (picture) return <KeptPicture answerId={picture[2]} index={Number(picture[3])} alt={picture[1]} />
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]} rehypePlugins={[[rehypeKatex, { throwOnError: false }]]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  )
}
