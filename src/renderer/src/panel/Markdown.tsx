import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import 'katex/dist/katex.min.css'
import type { AnswerLanguage, ChartCard, StepCard, ConnectionKind, ConnectionView, HomeLanguage, QuickAction } from '../../../shared/types'
import type { MadePicture } from '../../../shared/pictures'
import { connectionDraft } from '../../../shared/connectionDraft'
import { ConnectForm } from '../components/ConnectForm'
import { pebbleIndex, pebblesOf } from '../../../shared/pebbles'
import { tablesOf } from '../../../shared/pouchText'
import { KeepList } from '../components/KeepList'
import { stripLineNumbers } from '../../../shared/code'
import { drawingKind, type DrawingKind } from '../../../shared/drawing'
import { DrawingCard } from '../draw/DrawingCard'
import { DocCard } from '../draw/DocCard'
import { decided, hunks, isChange, wordDiff, type Hunk } from '../../../shared/diff'
import { parseReasons, reasonsFor } from '../../../shared/reasons'
import { t } from '../../../shared/i18n'
import { SavePhrase } from '../components/SavePhrase'
import { LANGUAGE_SHORT } from '../../../shared/languages'
import { Icon } from '../components/Icon'
import { draftTile, WHEN_LABELS, type MyTile } from '../../../shared/tiles'
import { TileEditor } from './settings/Tiles'
import { closedMath } from '../lib/closedMath'
import { tidyMath } from '../lib/mathText'

/** Lets explain-term pop-ups send follow-up questions into the chat. */
export const AskContext = createContext<(text: string, action?: QuickAction) => void>(() => {})

/** The user's home language, so explain cards can offer the other language. null = English only. */
export const HomeContext = createContext<HomeLanguage | null>(null)

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node && typeof node === 'object' && 'props' in node) return textOf((node as any).props.children)
  return ''
}

/** Splits the `中文：…` line that main's explain prompt puts first when a home language is set. */
function splitGloss(text: string): { gloss: { lang: string; term: string } | null; body: string } {
  const m = text.match(/^(中文)\s*[：:]\s*(.+?)\s*(?:\n+|$)([\s\S]*)$/)
  return m ? { gloss: { lang: m[1], term: m[2] }, body: m[3].trim() } : { gloss: null, body: text }
}

function ExplainTerm({
  term,
  around,
  language,
  children
}: {
  term: string
  around: string
  /** The answer's language: the card opens in it. */
  language: AnswerLanguage
  children: ReactNode
}) {
  const ask = useContext(AskContext)
  const home = useContext(HomeContext)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const [lang, setLang] = useState<AnswerLanguage>(language)
  /** Ignores a slow reply for a language the user has already switched away from. */
  const wanted = useRef(lang)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [viewport, setViewport] = useState(0)
  /** Bumped to re-place the card beside its term after the chat scrolls under it. */
  const [moved, setMoved] = useState(0)
  const anchor = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)

  const load = (l: AnswerLanguage) => {
    wanted.current = l
    setLang(l)
    setText(null)
    const show = (words: string) => {
      if (wanted.current === l) setText(words)
    }
    window.otty.explain(term, around, l).then(show, () => show(t('Otty couldn’t fetch that explanation right now.')))
  }

  const toggle = () => {
    if (open) return setOpen(false)
    setOpen(true)
    load(lang)
  }

  // Position the card under the term, kept inside the window.
  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const r = anchor.current.getBoundingClientRect()
    const w = Math.min(280, window.innerWidth - 24)
    const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12))
    const h = card.current?.offsetHeight ?? 140
    const below = r.bottom + 8
    const top = below + h > window.innerHeight - 12 ? Math.max(12, r.top - h - 8) : below
    setPos({ left, top })
  }, [open, text, viewport, moved])

  // The quick view grows its window when a card opens; re-place the card once it has.
  useLayoutEffect(() => {
    if (!open) return
    const onResize = () => setViewport(window.innerHeight)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!card.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) setOpen(false)
    }
    // A scroll closes the card only once its term has left the view. Otherwise the card follows it: opening a card
    // can grow the quick view's window, and that relayout scrolls the answer, which used to close the card at once.
    const scroller = document.querySelector('.chat, .quick__answer')
    const closeOnScroll = () => {
      const term = anchor.current?.getBoundingClientRect()
      const view = scroller?.getBoundingClientRect()
      if (!term || !view || term.bottom < view.top || term.top > view.bottom) setOpen(false)
      else setMoved((n) => n + 1)
    }
    // The quick view and the panel leave Esc to an open card (they check for `.explain-card`), so the card closes
    // first, focus goes back to its term, and the next Esc closes the window.
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      anchor.current?.focus()
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', closeOnEscape)
    scroller?.addEventListener('scroll', closeOnScroll)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', closeOnEscape)
      scroller?.removeEventListener('scroll', closeOnScroll)
    }
  }, [open])

  return (
    <>
      <button ref={anchor} type="button" className="explain-term" onClick={toggle} aria-expanded={open}>
        {children}
      </button>
      {open && (
        <div
          ref={card}
          className="explain-card"
          role="dialog"
          style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}
        >
          <div className="explain-card__title">
            <Icon name="book-alt" />
            <span className="explain-card__term">{term}</span>
            {home && (
              <div className="lang-pill" role="group" aria-label={t('Explanation language')}>
                {(['en', home] as AnswerLanguage[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    className="lang-pill__opt"
                    aria-pressed={lang === l}
                    title={t('Explain in {language}', { language: LANGUAGE_SHORT[l] })}
                    onClick={() => lang !== l && load(l)}
                  >
                    {l === 'en' ? 'EN' : LANGUAGE_SHORT[l]}
                  </button>
                ))}
              </div>
            )}
            {text !== null && <SavePhrase key={lang} term={term} lang={lang} />}
          </div>
          {text === null ? (
            <div className="explain-card__waiting" role="status" aria-label={t('Otty is thinking')}>
              <span />
              <span />
            </div>
          ) : (
            (() => {
              const { gloss, body } = splitGloss(text)
              return (
                <>
                  {gloss && (
                    <div className="explain-card__gloss">
                      <span className="explain-card__lang">{gloss.lang}</span>
                      {gloss.term}
                    </div>
                  )}
                  <div className="explain-card__body">{body}</div>
                </>
              )
            })()
          )}
          <button
            className="explain-card__more"
            onClick={() => {
              setOpen(false)
              // Asked in the card's language, so the typed-language rule answers in kind.
              ask(lang === 'en' ? `Tell me more about “${term}”.` : `請再詳細解釋「${term}」。`)
            }}
          >
            {t('Ask more about this')} <Icon name="arrow-small-right" />
          </button>
        </div>
      )}
    </>
  )
}

/** The answer being rendered, for the explain terms inside it. */
const AnswerContext = createContext<{ text: string; language: AnswerLanguage }>({ text: '', language: 'en' })

function MarkdownLink({ href, children }: { href?: string; children?: ReactNode }) {
  const { text, language } = useContext(AnswerContext)
  if (href === '#explain') {
    return (
      <ExplainTerm term={textOf(children)} around={text} language={language}>
        {children}
      </ExplainTerm>
    )
  }
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault()
        if (href) window.otty.openExternal(href)
      }}
    >
      {children}
    </a>
  )
}

/** A 💡 tip: "Good to know", surfacing once the answer has finished (Spec 03, V13). */
function TipCard({ children }: { children?: ReactNode }) {
  const { done } = useContext(ProofreadContext)
  if (!done) return null
  return (
    <aside className="tip-card">
      <div className="tip-card__label">{t('Good to know')}</div>
      <div className="tip-card__body">{children}</div>
    </aside>
  )
}

/** Answers never load remote pictures: the request alone would send whatever the address holds, with no click. */
export function NoRemoteImage({ alt }: { alt?: string }) {
  return (
    <span className="md-picture">
      <Icon name="picture" /> {alt ? t('Picture not shown, to keep you safe: {alt}', { alt }) : t('Picture not shown, to keep you safe')}
    </span>
  )
}

/** Answers never get a display-size heading: `#` is treated as `##`, and every level reads as one title size. */
const Heading = ({ children }: { children?: ReactNode }) => <h3>{children}</h3>

/** Tables scroll sideways inside their own box, never the column. */
function Table({ children, node }: { children?: ReactNode; node?: { position?: { start: { line: number } } } }) {
  return (
    <div className="md-table">
      <KeepTable line={node?.position?.start.line} />
      <table>{children}</table>
    </div>
  )
}

/** What the Markdown below was given, so a table can find itself in it. */
const SourceContext = createContext('')

/** Keep, on a table in a finished answer (D-121): the same number main counts to. */
function KeepTable({ line }: { line?: number }) {
  const { done, answer } = useContext(ProofreadContext)
  const { text } = useContext(AnswerContext)
  const source = useContext(SourceContext)
  if (!done || !answer || !line) return null
  const here = tablesOf(source).find((x) => x.from === line - 1)
  const index = here ? pebblesOf({ text, charts: answer.charts, pictures: answer.pictures, steps: answer.steps }).findIndex((p) => p.drawing === 'table' && p.code === here.csv) : -1
  return index >= 0 ? <KeepList answerId={answer.id} index={index} /> : null
}

/** A number reads right-aligned in tabular figures. */
const NUMBER = /^[\s$€£¥+\-−]*[\d.,]+\s*[%kKmM]?$/
const Cell = ({ children }: { children?: ReactNode }) => <td className={NUMBER.test(textOf(children)) ? 'md-num' : undefined}>{children}</td>

/** What the proofread card compares against: the text the user highlighted, and whether the answer has finished (drawings wait for that too). */
/** The answer around the text: whether it's finished, the highlight a proofread compares against, and which answer it is (for Pebbles). */
export const ProofreadContext = createContext<{ source: string; done: boolean; answer?: { id: string; charts?: ChartCard[]; pictures?: MadePicture[]; steps?: StepCard } }>({ source: '', done: true })

/** One change in a rewrite: press it to keep your own words, or to use Otty's again. */
function Change({ hunk, why, kept, onKeep }: { hunk: { was: string; now: string }; why?: string; kept: boolean; onKeep: (keep: boolean) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false)
    // Capture, so Esc closes this and not the window.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc, true)
    }
  }, [open])
  const pick = (keep: boolean, label: string) => (
    <button
      type="button"
      className="menu__item"
      role="menuitemradio"
      aria-checked={kept === keep}
      onClick={() => {
        onKeep(keep)
        setOpen(false)
      }}
    >
      {label}
    </button>
  )
  return (
    <span className="change" ref={box}>
      <button type="button" className={`change__mark${kept ? ' change__mark--kept' : ''}`} title={why} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
        {kept ? (
          hunk.was || <Icon name="minus-small" />
        ) : (
          <>
            {hunk.was && <del>{hunk.was}</del>}
            {hunk.now && <ins>{hunk.now}</ins>}
          </>
        )}
      </button>
      {open && (
        <span className="menu change__menu" role="menu">
          {pick(true, t('Keep mine'))}
          {pick(false, t('Use this'))}
        </span>
      )}
    </span>
  )
}

/** The corrected or rewritten text of an answer, marked up here so the marks are always true to what changed. */
function FixedCard({ text }: { text: string }) {
  const { source, done, answer } = useContext(ProofreadContext)
  const { text: whole } = useContext(AnswerContext)
  const [copied, setCopied] = useState(false)
  const [kept, setKept] = useState<ReadonlySet<number>>(new Set())
  const parts = done && source ? wordDiff(source, text) : null
  const all: Hunk[] | null = parts && hunks(parts)
  const reasons = done ? parseReasons(whole) : []
  const why = all ? reasonsFor(all, reasons) : []
  // With nothing to compare against, the reasons are still worth reading.
  const listed = all ? all.filter(isChange).flatMap((h, i) => (why[i] ? [{ ...h, why: why[i] }] : [])) : reasons
  // Each change's place among the changes, which is what `decided` and the reasons count by.
  const changes = all?.filter(isChange) ?? []
  return (
    <div className="fixed-card">
      <p className="fixed-card__text">
        {all
          ? all.map((h, i) => {
              if (!isChange(h)) return h.same
              const n = changes.indexOf(h)
              return <Change key={i} hunk={h} why={why[n]} kept={kept.has(n)} onKeep={(keep) => setKept((k) => new Set(keep ? [...k, n] : [...k].filter((x) => x !== n)))} />
            })
          : text}
      </p>
      {listed.length > 0 && (
        <details className="fixed-card__why">
          <summary>{t('Why these changes')}</summary>
          <ul>
            {listed.map((r, i) => (
              <li key={i}>
                {!r.now.trim()
                  ? t('“{words}” taken out: {why}', { words: r.was.trim(), why: r.why })
                  : !r.was.trim()
                    ? t('“{words}” added: {why}', { words: r.now.trim(), why: r.why })
                    : t('“{was}” → “{now}”: {why}', { was: r.was.trim(), now: r.now.trim(), why: r.why })}
              </li>
            ))}
          </ul>
        </details>
      )}
      {done && (
        <button
          className="copy-btn"
          onClick={() => {
            void window.otty.copyText(all ? decided(all, kept) : text)
            if (answer && all) void window.otty.learnSlips(answer.id, [...kept])
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          <Icon name={copied ? 'check' : 'copy-alt'} />
          {copied ? t('Copied') : reasons.length ? t('Copy text') : t('Copy fixed text')}
        </button>
      )}
    </div>
  )
}

/** `language-python` → "python", for the label over a code block. */
export function codeLabel(className?: string): string | null {
  const m = className?.match(/(?:^|\s)language-([\w+#.-]+)/)
  return m ? m[1] : null
}

/** A code block in an answer, with its language and a Copy button: copying code by hand is easy to get wrong. */
function CopyableCode({ label, children }: { label: string | null; children?: ReactNode }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="code-block">
      <div className="code-block__bar">
        <span className="code-block__lang">{label ?? t('Code')}</span>
        <button
          className="icon-btn icon-btn--sm"
          title={copied ? t('Copied') : t('Copy code')}
          aria-label={copied ? t('Copied') : t('Copy code')}
          onClick={() => {
            void window.otty.copyText(stripLineNumbers(textOf(children).replace(/\n$/, '')))
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
          }}
        >
          <Icon name={copied ? 'check' : 'copy-alt'} />
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  )
}

/** A ```mermaid, ```svg or ```slides block becomes a drawing once the answer has finished. */
function Drawing({ kind, code }: { kind: DrawingKind; code: string }) {
  const { done, answer } = useContext(ProofreadContext)
  const { text } = useContext(AnswerContext)
  const ask = useContext(AskContext)
  const index = answer ? pebbleIndex({ text, charts: answer.charts, pictures: answer.pictures }, code) : -1
  return <DrawingCard kind={kind} code={code} host={{ done, ask: (text) => ask(text) }} pebble={answer && index >= 0 ? { answerId: answer.id, index } : undefined} />
}

/** A ```doc block (D-87): a look-up's report, as a doc card with its Pebble number. */
function Doc({ code }: { code: string }) {
  const { done, answer } = useContext(ProofreadContext)
  const { text } = useContext(AnswerContext)
  const index = answer ? pebbleIndex({ text, charts: answer.charts }, code) : -1
  return <DocCard code={code} done={done} pebble={answer && index >= 0 ? { answerId: answer.id, index } : undefined} />
}

/** A ```tile block (D-56): the model's draft of a tile, kept only when the user presses Save. */
function TileCard({ code }: { code: string }) {
  const { done } = useContext(ProofreadContext)
  const [said, setSaid] = useState<string | null>(null)
  const tile = draftTile(code)
  if (!done || !tile) return null
  if (said) return <p className="tile-card tile-card--said">{said}</p>
  const save = async (mine: MyTile) => {
    const now = await window.otty.getSettings()
    const next = await window.otty.setSetting('myTiles', [...now.myTiles, mine]).catch(() => null)
    setSaid(next ? t('Saved “{name}” to My tiles. It shows under {when} you send.', { name: mine.name, when: WHEN_LABELS[mine.when].toLowerCase() }) : t('Couldn’t save that tile. Add it in Settings › My tiles.'))
  }
  return (
    <div className="tile-card">
      <TileEditor tile={tile} saveLabel={t('Save tile')} onSave={(mine) => void save(mine)} />
    </div>
  )
}

const CONNECT_NAMES: Record<Exclude<ConnectionKind, 'mcp'>, string> = { apple: 'Apple Calendar', google: 'Google Calendar', gmail: 'Gmail', applemail: 'Apple Mail', microsoft: 'Microsoft 365', slack: 'Slack', canvas: 'Canvas', notion: 'Notion' }
const CONNECT_GLYPH: Record<ConnectionKind, string> = { apple: 'brand-apple', google: 'brand-google', gmail: 'brand-gmail', applemail: 'brand-applemail', microsoft: 'brand-microsoft', slack: 'brand-slack', canvas: 'brand-canvas', notion: 'brand-notion', mcp: 'puzzle-alt' }

/** A ```connection block (D-54): a form to connect, filled from the draft. Keys are typed here, never shown again. */
function ConnectCard({ code }: { code: string }) {
  const { done } = useContext(ProofreadContext)
  const draft = connectionDraft(code)!
  const [made, setMade] = useState<ConnectionView | null>(null)
  const [have, setHave] = useState(false)
  useEffect(() => {
    if (!done || draft.kind === 'mcp') return
    void window.otty.connections().then((s) => setHave(s.connected.some((c) => c.kind === draft.kind)), () => {})
  }, [done, draft.kind])
  if (!done) return null
  // The quick view is too small for a form, and a key typed there would be one window too many (Spec 10, Part 4).
  const quick = document.documentElement.dataset.view === 'quick'
  const name = draft.kind === 'mcp' ? draft.name : CONNECT_NAMES[draft.kind]
  const title = draft.kind === 'mcp' ? t('Add “{name}”', { name: draft.name }) : t('Connect {name}', { name })
  const host = draft.kind === 'mcp' ? new URL(draft.url).host : null
  const manage = t('Manage it in Settings › Connections.')
  return (
    <div className="tile-card connect-card">
      <div className="connect-card__head">
        <Icon name={CONNECT_GLYPH[draft.kind]} />
        <div>
          <div className="connect-card__title">{title}</div>
          {host && <div className="connect-card__host">{host}</div>}
        </div>
      </div>
      {made ? (
        <p className="tile-card--said">{t('{name} is connected.', { name })} {manage}</p>
      ) : have && draft.kind !== 'mcp' ? (
        <p className="tile-card--said">{t('{name} is already connected.', { name })} {manage}</p>
      ) : quick ? (
        <p className="tile-card--said">{t('Continue in chat to set this up.')}</p>
      ) : (
        <ConnectForm kind={draft.kind} draft={draft} onDone={(view) => setMade(view)} />
      )}
    </div>
  )
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const code = children as { props?: { className?: string } } | undefined
  if (code?.props?.className === 'language-fixed') return <FixedCard text={textOf(children).replace(/\n$/, '')} />
  // The reasons are drawn on the card above.
  if (code?.props?.className === 'language-why') return null
  if (code?.props?.className === 'language-tile') return <TileCard code={textOf(children)} />
  if (code?.props?.className === 'language-doc') return <Doc code={textOf(children).replace(/\n$/, '')} />
  if (code?.props?.className === 'language-connection') {
    const text = textOf(children)
    return connectionDraft(text) ? <ConnectCard code={text} /> : <CopyableCode label={codeLabel(code.props.className)}>{children}</CopyableCode>
  }
  const drawing = drawingKind(codeLabel(code?.props?.className))
  if (drawing) return <Drawing kind={drawing} code={textOf(children).replace(/\n$/, '')} />
  return <CopyableCode label={codeLabel(code?.props?.className)}>{children}</CopyableCode>
}

// Module-level, so a re-render doesn't hand react-markdown new component types and remount
// every explain term (which closed an open card whenever the quick view re-rendered).
const components = { a: MarkdownLink, blockquote: TipCard, img: NoRemoteImage, pre: CodeBlock, h1: Heading, h2: Heading, h3: Heading, h4: Heading, h5: Heading, h6: Heading, table: Table, td: Cell }
const remarkPlugins = [remarkGfm]
// Only $$…$$ is math, so "$5 and $10" stays text.
const mathRemarkPlugins = [remarkGfm, [remarkMath, { singleDollarTextMath: false }] as never]
const mathRehypePlugins = [[rehypeKatex, { throwOnError: false }] as never]

export function Markdown({ text, language = 'en' }: { text: string; language?: AnswerLanguage }) {
  // Most answers have no math, so they skip the plugins altogether.
  const tidy = tidyMath(text)
  const math = tidy.includes('$$')
  const { source, done, answer } = useContext(ProofreadContext)
  // A looked-up word ("What does it mean?") can go in the phrasebook.
  const word = done && answer && text.startsWith('**Meaning:**') ? source.trim() : ''
  // Tips arrive as `> 💡 **Good to know:** …` (prompts.ts); the card draws its own label, so drop both.
  const shownSource = (math ? closedMath(tidy) : tidy).replace(/^(\s*>\s*)💡\s*(\*\*Good to know:?\*\*:?\s*)?/gm, '$1')
  return (
    <div className="md">
      <AnswerContext.Provider value={{ text, language }}>
        <SourceContext.Provider value={shownSource}>
          <ReactMarkdown remarkPlugins={math ? mathRemarkPlugins : remarkPlugins} rehypePlugins={math ? mathRehypePlugins : undefined} components={components}>
            {shownSource}
          </ReactMarkdown>
        </SourceContext.Provider>
      </AnswerContext.Provider>
      {word && word.length <= 60 && <SavePhrase term={word} lang={language} />}
    </div>
  )
}
