import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, m } from 'motion/react'
import type { DocExportKind, DocExtras, DocVersion, DocVersionInfo, DocView } from '../../../shared/types'
import { isDrawn, splitBlocks } from '../../../shared/docs/blocks'
import { drawingKind } from '../../../shared/drawing'
import { t, uiLocale } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { MenuButton } from '../components/MenuButton'
import { MessageBox } from '../components/MessageBox'
import { Otter } from '../components/Otter'
import { T, ebb } from '../lib/motion'
import type { UiMessage } from '../lib/useChat'
import { Added, AssistantMessage, UserText } from '../panel/Messages'
import { parseDeck } from '../../../shared/docs/deck'
import { DeckEditor } from './deck/DeckEditor'
import { drawingOf, pageHtml, slidePages } from './deck/parts'
import { DocBlock, keptPebble } from './DocMarkdown'
import { Editor } from './Editor'
import { flaggedCells, flagLine, SheetView } from './SheetView'
import { parseSheet, shownRows, applySheetChanges } from '../../../shared/docs/sheet'

// A document's own page (D-118): the page itself, Otty's changes where they are, earlier versions, sending it out,
// and Otty beside it.

const AUTOSAVE_MS = 800
const SAVED_MS = 6000

/** A drawn block as a picture, or null when it can't be drawn. */
async function picture(block: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const render = await import('../draw/render')
  const kept = block.match(/\(pebble:([^:)]+):(\d+)\)$/)
  let drawing: string | null = null
  let code = ''
  if (kept) {
    const p = await keptPebble(kept[1], Number(kept[2]))
    drawing = p?.drawing ?? null
    code = p?.code ?? ''
  } else {
    drawing = block.match(/^(?:```|~~~)(\w+)/)?.[1] ?? null
    code = block.replace(/^.*\n/, '').replace(/\n(```|~~~)\s*$/, '')
  }
  const kind = drawingKind(drawing)
  if (!kind) return null
  const d = await render.draw(kind, code)
  return d.kind === 'picture' ? { dataUrl: d.dataUrl, width: d.width, height: d.height } : null
}

/** A deck's pages for the PDF, or its pictures (in slide order) for PowerPoint. */
async function deckExtras(how: DocExportKind, body: string): Promise<DocExtras> {
  const deck = parseDeck(body)
  if (how === 'pdf') return { html: pageHtml((await slidePages(deck)).join('')) }
  const pictures = []
  for (const s of deck.slides.filter((s) => s.picture)) {
    const p = await drawingOf(s.picture!.pebble)
    pictures.push(p && { kind: 'picture' as const, svg: p.dataUrl, width: p.width, height: p.height, background: 'rgb(255, 255, 255)', name: 'picture' })
  }
  return { pictures }
}

/** What main can't make itself: the page as HTML for the PDF, and the drawn blocks as pictures for Word. */
async function extrasFor(how: DocExportKind, body: string): Promise<DocExtras> {
  const blocks = splitBlocks(body)
  if (how === 'docx') {
    const pictures = []
    for (const b of blocks.filter(isDrawn)) {
      const p = await picture(b)
      pictures.push(p && { kind: 'picture' as const, svg: p.dataUrl, width: p.width, height: p.height, background: 'rgb(255, 255, 255)', name: 'picture' })
    }
    return { pictures }
  }
  if (how !== 'pdf') return {}
  const { renderToStaticMarkup } = await import('react-dom/server')
  const html = []
  for (const b of blocks) {
    const drawn = isDrawn(b) ? await picture(b) : null
    html.push(renderToStaticMarkup(drawn ? <img src={drawn.dataUrl} alt="" /> : <DocBlock text={b} />))
  }
  return { html: html.join('') }
}

/** Each sheet as a plain table, on landscape pages. */
async function sheetPages(body: string): Promise<string> {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const content = parseSheet(body)
  return `<style>@page{size:A4 landscape}table{border-collapse:collapse;font-size:9pt;margin-bottom:12pt}td{border:1px solid rgb(187,187,187);padding:2pt 5pt}</style>${renderToStaticMarkup(
    <>
      {content.sheets.map((s, i) => (
        <section key={s.name}>
          {content.sheets.length > 1 && <h2>{s.name}</h2>}
          <table>
            <tbody>
              {shownRows(content, i).map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  )}`
}

const when = (at: number): string => {
  const d = new Date(at)
  const time = d.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(uiLocale() ?? 'en-GB', { day: 'numeric', month: 'short' })}, ${time}`
}

const versionName = (v: DocVersionInfo): string => [v.madeBy === 'otty' ? 'Otty' : t('You'), v.note, when(v.at)].filter(Boolean).join(' · ')

interface Props {
  id: string
  width: number
  /** From 980 px Otty sits beside the page; narrower, its box is docked under it. */
  beside: boolean
  /** Where the header's title and actions go. */
  titleSlot: HTMLElement | null
  actionsSlot: HTMLElement | null
  /** The chat on show, which is this document's once it has one. */
  messages: UiMessage[]
  busy: boolean
  paused: boolean
}

export function DocPage({ id, width, beside, titleSlot, actionsSlot, messages, busy, paused }: Props) {
  const [view, setView] = useState<DocView | null | undefined>(undefined)
  const [body, setBody] = useState('')
  const [version, setVersion] = useState<DocVersion | null>(null)
  const [chatId, setChatId] = useState<string | null>(null)
  const [asking, setAsking] = useState(true)
  const [input, setInput] = useState('')
  const [saved, setSaved] = useState(false)
  const focus = useRef('')
  const ask = useRef<HTMLTextAreaElement>(null)
  const page = useRef<HTMLDivElement>(null)
  /** What main has, and what's typed but not yet sent to it. */
  const stored = useRef({ body: '', n: 0 })
  const pending = useRef<string | null>(null)
  const wrote = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const load = useCallback(async () => {
    const next = await window.otty.getDoc(id)
    setView(next ?? null)
    if (!next) return
    stored.current.n = next.doc.current
    // Words still on their way to main win over what it had before them.
    if (pending.current === null && next.body !== stored.current.body) {
      stored.current.body = next.body
      setBody(next.body)
    }
  }, [id])

  const flush = useCallback(
    async (done = false) => {
      clearTimeout(timer.current)
      const text = pending.current
      // Leaving only ever ends a version this visit typed into: before the page has loaded there's nothing to send.
      if (stored.current.n === 0 || (text === null && !(done && wrote.current))) return
      pending.current = null
      wrote.current = !done
      stored.current.body = text ?? stored.current.body
      const n = await window.otty.saveDoc(id, stored.current.body, stored.current.n, done)
      if (n) stored.current.n = n
    },
    [id]
  )

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- set once main has answered, never in this pass
    void load()
    void window.otty.docChat(id, false).then(setChatId)
    const off = window.otty.onDocs((e) => e.id === id && void load())
    return () => {
      off()
      // Leaving the page: what was typed is kept, and the next visit starts a new version.
      void flush(true)
    }
  }, [id, load, flush])

  const type = (text: string) => {
    setBody(text)
    pending.current = text
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS)
  }

  useEffect(() => {
    if (!saved) return
    const gone = setTimeout(() => setSaved(false), SAVED_MS)
    return () => clearTimeout(gone)
  }, [saved])

  // ⌘J: to Otty, quoting what's selected.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.key.toLowerCase() !== 'j') return
      e.preventDefault()
      const at = document.activeElement
      const picked =
        at instanceof HTMLTextAreaElement && at !== ask.current ? at.value.slice(at.selectionStart, at.selectionEnd) : (window.getSelection()?.toString() ?? '')
      if (picked.trim()) setInput((was) => `${picked.trim().replace(/^/gm, '> ')}\n\n${was}`)
      setAsking(true)
      requestAnimationFrame(() => ask.current?.focus())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const send = async () => {
    const text = input.trim()
    if (!text) return
    setInput('')
    await flush()
    const chat = await window.otty.docChat(id, true, focus.current)
    setChatId(chat)
    if (chat) void window.otty.sendMessage(text, [], { app: null })
  }

  const decide = async (ids: string[], keep: boolean) => {
    if (!view?.proposal) return
    await flush()
    await window.otty.decideDoc(id, view.proposal.n, ids, keep)
    await load()
  }

  const rename = async (title: string) => {
    if (title.trim() === view?.doc.title) return
    await window.otty.renameDoc(id, title)
    await load()
  }

  const share = async (how: DocExportKind) => {
    await flush()
    const text = stored.current.body
    const extras =
      view?.doc.kind === 'sheet' ? (how === 'pdf' ? { html: await sheetPages(text) } : { sheet: tab.current }) : await (view?.doc.kind === 'slides' ? deckExtras : extrasFor)(how, text)
    const result = await window.otty.exportDoc(id, how, extras)
    if (result === 'saved') setSaved(true)
  }

  const sheet = view?.doc.kind === 'sheet'
  const tab = useRef(0)
  const onTab = useCallback((i: number) => (tab.current = i), [])
  const proposal = view?.proposal
  const changes = useMemo(() => proposal?.changes ?? [], [proposal])
  const deck = view?.doc.kind === 'slides'
  const setFocus = useCallback((text: string) => (focus.current = text), [])
  const flagged = sheet && proposal?.changes.length ? flaggedCells(parseSheet(applySheetChanges(body, proposal.changes, new Set(proposal.changes.map((c) => c.id)))), proposal.changes) : []
  const step = useRef(-1)
  const walk = (by: number) => {
    const all = [...(page.current?.querySelectorAll<HTMLElement>('[data-change]') ?? [])]
    if (!all.length) return
    step.current = (step.current + by + all.length) % all.length
    all[step.current].focus({ preventScroll: true })
    all[step.current].scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }

  if (view === undefined) return <div className="frame__screen doc-screen" />
  if (view === null)
    return (
      <div className="frame__screen doc-screen">
        <div className="pouch-empty">
          <Otter state="idle" size={64} />
          <p className="pouch-empty__line">{t('This document was removed.')}</p>
        </div>
      </div>
    )

  const mine = chatId ? messages : []
  const last = [...mine].reverse().find((x) => x.role === 'assistant')
  const lastLine = last?.text.split('\n').find((l) => l.trim())
  const box = (
    <MessageBox
      inputRef={ask}
      value={input}
      onChange={setInput}
      onSend={() => void send()}
      canSend={Boolean(input.trim())}
      busy={busy}
      onStop={() => void window.otty.stop()}
      paused={paused}
      placeholder={deck ? t('Ask Otty about these slides') : sheet ? t('Ask Otty about this sheet') : t('Ask Otty about this document')}
      label={t('Ask Otty')}
    />
  )

  return (
    <div className={`frame__screen doc-screen${beside && asking ? ' doc-screen--beside' : ''}${sheet ? ' doc-screen--sheet' : ''}`}>
      {titleSlot && createPortal(<Title key={view.doc.title} title={view.doc.title} onRename={(v) => void rename(v)} />, titleSlot)}
      {actionsSlot &&
        createPortal(
          <>
            <button
              className={`icon-btn${beside && asking ? ' icon-btn--on' : ''}`}
              title={t('Ask Otty (⌘J)')}
              aria-label={t('Ask Otty')}
              aria-pressed={beside ? asking : undefined}
              onClick={() => (beside ? setAsking((a) => !a) : ask.current?.focus())}
            >
              <Icon name="comment-alt" />
            </button>
            <MenuButton glyph="share" label={t('Share out')} className="doc-menu-btn">
              {(close) =>
                (
                  deck
                    ? ([
                        ['pptx', t('Save as PowerPoint')],
                        ['pdf', t('Save as PDF')]
                      ] as const)
                    : sheet
                      ? ([
                          ['xlsx', t('Save as Excel')],
                          ['pdf', t('Save as PDF')],
                          ['csv', t('Save as CSV')],
                          ['copy', t('Copy')]
                        ] as const)
                      : ([
                          ['docx', t('Save as Word')],
                          ['pdf', t('Save as PDF')],
                          ['md', t('Save as Markdown')],
                          ['copy', t('Copy')]
                        ] as const)
                ).map(([how, label]) => (
                  <button key={how} className="menu__item" role="menuitem" onClick={() => (close(), void share(how))}>
                    {label}
                  </button>
                ))
              }
            </MenuButton>
            <MenuButton glyph="time-past" label={t('Versions')} className="doc-menu-btn">
              {(close) => <Versions id={id} current={view.doc.current} flush={flush} onPick={(v) => (close(), setVersion(v))} />}
            </MenuButton>
          </>,
          actionsSlot
        )}
      <div className="doc-main">
        <div className={`doc-scroll${deck ? ' doc-scroll--deck' : ''}`} ref={page}>
          <AnimatePresence initial={false}>
            {proposal && !version && (
              <m.div key="bar" className="doc-bar" role="region" aria-label={t('Otty’s changes')} exit={{ opacity: 0, y: -8, transition: { duration: T.quick, ease: ebb } }}>
                <Otter state="idle" size={20} />
                {proposal.stale ? (
                  <>
                    <span className="doc-bar__words">{t('The document changed since this. Ask again?')}</span>
                    <button className="btn btn--quiet btn--small" onClick={() => void decide([], false)}>
                      {t('OK')}
                    </button>
                  </>
                ) : (
                  <>
                    <span className="doc-bar__words">
                      {changes.length === 1 ? t('1 change') : t('{n} changes', { n: changes.length })}
                      {proposal.note && ` · ${proposal.note}`}
                      {flagged.length > 0 && (
                        <span className="doc-bar__flag" title={flagged.join(', ')}>
                          {' · '}
                          {flagLine(flagged.length)}
                        </span>
                      )}
                    </span>
                    <button className="icon-btn icon-btn--sm" title={t('Previous change')} aria-label={t('Previous change')} onClick={() => walk(-1)}>
                      <Icon name="arrow-small-up" />
                    </button>
                    <button className="icon-btn icon-btn--sm" title={t('Next change')} aria-label={t('Next change')} onClick={() => walk(1)}>
                      <Icon name="arrow-small-down" />
                    </button>
                    <button className="btn btn--primary btn--small" onClick={() => void decide(changes.map((c) => c.id), true)}>
                      {t('Keep all')}
                    </button>
                    <button className="btn btn--quiet btn--small" onClick={() => void decide(changes.map((c) => c.id), false)}>
                      {t('Leave all')}
                    </button>
                  </>
                )}
              </m.div>
            )}
          </AnimatePresence>
          {version && (
            <div className="doc-bar">
              <span className="doc-bar__words">{t('From {when}', { when: when(version.at) })}</span>
              <button
                className="btn btn--primary btn--small"
                onClick={() => {
                  setVersion(null)
                  void window.otty.restoreDoc(id, version.n).then(load)
                }}
              >
                {t('Bring this back')}
              </button>
              <button className="btn btn--quiet btn--small" onClick={() => setVersion(null)}>
                {t('Close')}
              </button>
            </div>
          )}
          {deck ? (
            <DeckEditor
              key={version ? `v${version.n}` : id}
              body={version ? version.body : body}
              onChange={version ? () => {} : type}
              changes={version ? undefined : changes}
              onDecide={(ids, keep) => void decide(ids, keep)}
              onFocusSlide={setFocus}
              readOnly={Boolean(version)}
              width={width}
            />
          ) : (
          <article className="doc-page">
            {sheet ? (
              <SheetView
                key={version ? `v${version.n}` : id}
                body={version ? version.body : body}
                onChange={type}
                readOnly={Boolean(version)}
                changes={version ? undefined : changes}
                onDecide={(ids, keep) => void decide(ids, keep)}
                onTab={onTab}
              />
            ) : version ? (
              <Editor key={`v${version.n}`} body={version.body} onChange={() => {}} readOnly />
            ) : (
              <Editor key={id} body={body} onChange={type} changes={changes} onDecide={(ids, keep) => void decide(ids, keep)} onFocusBlock={(text) => (focus.current = text)} />
            )}
          </article>
          )}
        </div>
        {saved && (
          <div className="ok-card doc-saved" role="status">
            <span>{t('Saved')}</span>
            <button className="btn btn--quiet btn--small" onClick={() => void window.otty.revealExport()}>
              {t('Show in Finder')}
            </button>
          </div>
        )}
        {!beside && (
          <footer className="composer doc-dock">
            {lastLine && <p className="doc-dock__last">{lastLine.replace(/[*_`#>]/g, '')}</p>}
            {box}
          </footer>
        )}
      </div>
      {beside && asking && (
        <aside className="doc-ask" aria-label={t('Ask Otty')}>
          <div className="chat doc-ask__chat">
            {mine.map((x) =>
              x.role === 'user' ? (
                <div key={x.id} className="msg msg--user">
                  <UserText text={x.text} />
                  <Added joined={x.joined} />
                </div>
              ) : (
                <AssistantMessage key={x.id} m={x} latest={x.id === last?.id} />
              )
            )}
          </div>
          <footer className="composer">{box}</footer>
        </aside>
      )}
    </div>
  )
}

/** The name in the header; click to change it, Enter keeps it, Esc leaves it. */
function Title({ title, onRename }: { title: string; onRename: (title: string) => void }) {
  const [editing, setEditing] = useState(false)
  const done = useRef(false)
  const shown = title || t('Untitled')
  if (!editing)
    return (
      <h1 className="panel__title doc-title">
        <button title={t('Rename')} onClick={() => ((done.current = false), setEditing(true))}>
          {shown}
        </button>
      </h1>
    )
  const finish = (value: string | null) => {
    if (done.current) return
    done.current = true
    setEditing(false)
    if (value !== null) onRename(value)
  }
  return (
    <input
      className="field doc-title__input"
      aria-label={t('Name')}
      defaultValue={title}
      autoFocus
      onBlur={(e) => finish(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') finish(e.currentTarget.value)
        else if (e.key === 'Escape') {
          e.stopPropagation()
          finish(null)
        }
      }}
    />
  )
}

function Versions({ id, current, flush, onPick }: { id: string; current: number; flush: () => Promise<void>; onPick: (v: DocVersion | null) => void }) {
  const [list, setList] = useState<DocVersionInfo[]>([])
  useEffect(() => {
    void flush()
      .then(() => window.otty.docVersions(id))
      .then(setList)
  }, [id, flush])
  return (
    <div className="doc-versions">
      <button className="menu__item" role="menuitem" onClick={() => onPick(null)}>
        {t('Now')}
      </button>
      {list
        .filter((v) => v.n !== current)
        .map((v) => (
          <button key={v.n} className="menu__item" role="menuitem" onClick={() => void window.otty.docVersion(id, v.n).then((full) => onPick(full ?? null))}>
            {versionName(v)}
          </button>
        ))}
    </div>
  )
}
