import { useContext, useEffect, useRef, useState } from 'react'
import type { AppInfo, Capture, EditDraft, MemoryNote, RewindPlan, ScreenContext, ToolChipInfo, Twist, UsedMemory, Worked } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { Icon } from '../components/Icon'
import { Why } from '../components/Why'
import { RewindSheet } from '../components/RewindSheet'
import { HiddenSheet } from '../components/HiddenSheet'
import { MenuButton } from '../components/MenuButton'
import { StepCard } from '../components/StepCard'
import { FeatureCard } from '../features/FeatureCard'
import { FeatureAsk } from '../features/context'
import { KeepList } from '../components/KeepList'
import { pebblesOf } from '../../../shared/pebbles'
import { checklistCode, taskList } from '../../../shared/checklist'
import { ConfirmCard, ReceiptLine } from '../components/ConfirmCard'
import { useWorkContext } from '../lib/useWork'
import { WorkCard } from './WorkCard'
import { DrawingCard } from '../draw/DrawingCard'
import { DocAnswerCard } from '../docs/DocAnswerCard'
import { PictureCard } from '../components/PictureCard'
import { pebbleIndex } from '../../../shared/pebbles'
import { capturedText } from '../../../shared/captures'
import { withoutFixedFence } from '../../../shared/diff'
import type { Assistant, UiMessage } from '../lib/useChat'
import { AskContext, Markdown, ProofreadContext } from './Markdown'

/** Lines a question shows before it clips with a fade and "Show all" (Spec 03). */
const CLIP_LINES = 12

/** A question's words: past twelve lines they clip, and Show all opens the rest. */
export function UserText({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const line = parseFloat(getComputedStyle(el).lineHeight) || 23
    setLong(el.scrollHeight > line * CLIP_LINES + 24)
  }, [text])
  return (
    <>
      <div ref={ref} className={`msg__bubble${long && !open ? ' msg__bubble--clip' : ''}`}>
        {text}
      </div>
      {long && (
        <button className="msg__more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('Show less') : t('Show all')}
        </button>
      )}
    </>
  )
}

export function ContextPreview({ ctx, compact = false, fold = false }: { ctx: ScreenContext; compact?: boolean; fold?: boolean }) {
  if (ctx.kind === 'image' && !ctx.dataUrl) {
    // Saved chats never keep pictures.
    return (
      <div className="context-text">
        <span className="context-text__label">
          <Icon name={ctx.wholeScreen ? 'expand' : 'scissors'} /> {ctx.wholeScreen ? t('Whole screen (not saved)') : t('Screen snip (not saved)')}
        </span>
      </div>
    )
  }
  if (ctx.kind === 'image') {
    const { dataUrl } = ctx
    return (
      <div className="context-picture">
        {ctx.wholeScreen && (
          <span className="context-text__label context-picture__label">
            <Icon name="expand" /> {t('Whole screen')}
          </span>
        )}
        <button
          className="context-picture__open"
          title={t('Open larger')}
          aria-label={t('Open snip larger')}
          onClick={() => void window.otty.showDrawing({ kind: 'picture', dataUrl, width: 0, height: 0, screenshot: true })}
        >
          <img className="context-img" src={dataUrl} alt={t('Your screen snip')} />
        </button>
        <button className="icon-btn icon-btn--sm context-picture__pickup" title={t('Pick up text')} onClick={() => void window.otty.pickUpText(dataUrl)}>
          <Icon name="text" />
        </button>
      </div>
    )
  }
  if (fold) return <FoldedText text={ctx.text} />
  const max = compact ? 90 : 160
  return (
    <div className="context-text">
      <span className="context-text__label">
        <Icon name="highlighter" /> {t('Highlighted')}
      </span>
      <span className="context-text__body">{ctx.text.length > max ? ctx.text.slice(0, max) + '…' : ctx.text}</span>
    </div>
  )
}

/** A sent highlight: six lines with a fade, and Show all opens the rest (D-68). Find in chat unfolds one with a match. */
function FoldedText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setLong(el.scrollHeight > el.clientHeight + 1)
    const unfold = () => setOpen(true)
    el.addEventListener('otty-unfold', unfold)
    return () => el.removeEventListener('otty-unfold', unfold)
  }, [text])
  return (
    <div className="context-text">
      <span className="context-text__label">
        <Icon name="highlighter" /> {t('Highlighted')}
      </span>
      <span ref={ref} className={`context-text__body context-text__body--fold${open ? ' context-text__body--open' : ''}`}>
        {text}
      </span>
      {long && (
        <button className="msg__more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('Show less') : t('Show all')}
        </button>
      )}
    </div>
  )
}

/** A quiet line under an answer whose numbers came from code (D-119): tap it to see how. */
function HowWorked({ worked }: { worked: Worked[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="worked">
      <button className="worked__line" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="calculator" />
        <span>{t('How this was worked out')}</span>
        <Icon name={open ? 'angle-small-up' : 'angle-small-down'} />
      </button>
      {open &&
        worked.map((w, i) => {
          // A fence longer than any run of backticks inside, so the code can't end its own block.
          const fence = '`'.repeat(Math.max(3, ...(w.code.match(/`+/g) ?? []).map((run) => run.length + 1)))
          return (
            <div key={i} className="worked__run">
              {w.explain && <p className="worked__explain">{w.explain}</p>}
              <Markdown text={`${fence}js\n${w.code}\n${fence}`} />
            </div>
          )
        })}
    </div>
  )
}

/**
 * Captures with the app each came from: in the tray (removable, when `onRemove` is set) and on a sent message.
 * `onForgetApp` lets the user stop Otty being told about one capture's app.
 */
export function CaptureList({
  captures,
  compact = false,
  onRemove,
  onForgetApp
}: {
  captures: Capture[]
  compact?: boolean
  onRemove?: (id: string) => void
  onForgetApp?: (id: string) => void
}) {
  return (
    <div className={`captures${captures.length > 1 ? ' captures--many' : ''}`}>
      {captures.map((c) => (
        <div key={c.id} className="capture">
          {c.app && <AppTag app={c.app} onRemove={onForgetApp && (() => onForgetApp(c.id))} />}
          <ContextPreview ctx={c.context} compact={compact} fold={!compact && !onRemove} />
          {onRemove && (
            <button className="context-card__x" title={t('Remove')} onClick={() => onRemove(c.id)}>
              <Icon name="cross-small" />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/** “In Safari · Page title”: which app Otty will be told about. `onRemove` makes it dismissable. */
export function AppTag({ app, onRemove }: { app: AppInfo; onRemove?: () => void }) {
  const detail = app.title || (app.url && hostOf(app.url))
  return (
    <span className="app-tag" title={[app.title, app.url].filter(Boolean).join('\n') || app.name}>
      <Icon name={app.url ? 'globe' : 'apps'} />
      <span className="app-tag__text">
        {t('In')} <b>{app.name}</b>
        {detail && <> · {detail}</>}
      </span>
      {onRemove && (
        <button className="app-tag__x" title={t('Don’t tell Otty about this app')} onClick={onRemove}>
          <Icon name="cross-small" />
        </button>
      )}
    </span>
  )
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** "In 中文, please": asks for the last answer again in the other language. Only offered on the latest answer. */
export interface AgainOffer {
  label: string
  onClick: () => void
}

/** The text the user highlighted for this answer, so a proofread card can show what changed. */
export function sourceFor(messages: UiMessage[], id: string): string {
  const asked = messages
    .slice(
      0,
      messages.findIndex((m) => m.id === id)
    )
    .reverse()
    .find((m) => m.role === 'user')
  return asked?.role === 'user' ? capturedText(asked.captures) : ''
}

function ToolChip({ tool }: { tool: ToolChipInfo }) {
  const [copied, setCopied] = useState(false)
  const words = (
    <>
      <Icon name={copied ? 'check' : (tool.icon ?? 'tools')} />
      {copied ? t('Copied') : tool.label}
      {tool.status === 'running' && '…'}
      {tool.status === 'denied' && ` ${t('(skipped)')}`}
      {tool.status === 'error' && ` ${t('(didn’t work)')}`}
    </>
  )
  if (tool.open)
    return (
      <button className="tool-chip tool-chip--tap tool-chip--source" title={t('Open that chat')} onClick={() => void window.otty.openChat(tool.open!.chatId, tool.open!.messageId)}>
        <Icon name={tool.icon ?? 'tools'} />
        <span>{tool.label}</span>
      </button>
    )
  if (!tool.copy) return <span className={`tool-chip tool-chip--${tool.status}`}>{words}</span>
  return (
    <button
      className={`tool-chip tool-chip--${tool.status} tool-chip--tap`}
      title={t('Copy the result')}
      onClick={() => {
        void window.otty.copyText(tool.copy!)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {words}
    </button>
  )
}

const noted = (): Record<MemoryNote['action'], string> => ({ added: t('Noted'), updated: t('Updated'), forgotten: t('Forgot') })

/**
 * What Otty just learned, in the open, in full (Spec 01, N1–N3). Trust comes from seeing it and being able to take it
 * back, not from being asked. `fresh` draws the underline once, on an answer arriving now.
 */
function MemoryLine({ answerId, note, fresh }: { answerId: string; note: MemoryNote; fresh: boolean }) {
  const words = t('{label}: {text}', { label: noted()[note.action], text: note.text })
  const [why, setWhy] = useState(false)
  return (
    <>
    <div className={`memory-line${note.undone ? ' memory-line--undone' : ''}${fresh ? ' memory-line--fresh' : ''}`}>
      <Icon name="notebook" />
      <span className="memory-line__text">
        <span className="memory-line__label">{noted()[note.action]}:</span> <span className="memory-line__fact">{note.text}</span>
        {note.action === 'updated' && note.before && <span className="memory-line__was"> {t('(was: {before})', { before: note.before })}</span>}
        <span className="memory-line__actions">
          {note.undone ? (
            <span className="memory-line__done">{note.action === 'forgotten' ? t('Remembered again') : t('Forgotten')}</span>
          ) : (
            <>
              <button className="memory-line__btn" aria-label={t('Undo: {what}', { what: words })} onClick={() => void window.otty.undoMemory(answerId, note.memoryId)}>
                {t('Undo')}
              </button>
              {note.action !== 'forgotten' && (
                <button className="icon-btn icon-btn--sm memory-line__icon" title={t('Why Otty knows this')} aria-label={t('Why Otty knows this')} aria-expanded={why} onClick={() => setWhy(!why)}>
                  <Icon name="interrogation" />
                </button>
              )}
              {note.action !== 'forgotten' && (
                <button className="icon-btn icon-btn--sm memory-line__icon" title={t('Edit in the Notebook')} onClick={() => void window.otty.openMemories()}>
                  <Icon name="pencil" />
                </button>
              )}
            </>
          )}
        </span>
      </span>
    </div>
    {why && !note.undone && (
      <div className="why-inline">
        <Why kind="memory" id={String(note.memoryId)} />
      </div>
    )}
    </>
  )
}

/** The notes an answer read, folded into one button in the action row; its menu lists them (UX_REVIEW #6). */
function UsedMarker({ used }: { used: UsedMemory[] }) {
  const label = used.length === 1 ? t('Used 1 note from your Notebook') : t('Used {n} notes from your Notebook', { n: used.length })
  return (
    <MenuButton glyph="notebook" label={label} className="used">
      {() => (
        <>
          {used.map((u) => (
            <div key={u.memoryId} className="menu__item menu__item--text" role="menuitem">
              {u.text}
            </div>
          ))}
          <button className="menu__item" role="menuitem" onClick={() => void window.otty.openMemories()}>
            {t('Open the Notebook')}
          </button>
        </>
      )}
    </MenuButton>
  )
}

/** Under a question: keys Otty took out of what was typed or highlighted before sending it (D-32). */
/** D-115: under a message that joined an answer under way. */
export function Added({ joined }: { joined?: true }) {
  return joined ? <span className="msg__added">{t('Added')}</span> : null
}

export function HiddenLine({ id, hidden }: { id: string; hidden?: number }) {
  const [open, setOpen] = useState(false)
  if (!hidden) return null
  return (
    <>
      <button
        className="hidden-line"
        aria-expanded={open}
        title={t('Things that looked like keys or passwords became [hidden key], here and in what was sent. Tap to see which lines.')}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="shield-check" />
        <span>{hidden === 1 ? t('1 key hidden') : t('{n} keys hidden', { n: hidden })}</span>
      </button>
      {open && <HiddenSheet id={id} />}
    </>
  )
}

/** A sum Otty worked out by itself, with no model call. */
function CalcCard({ calc }: { calc: NonNullable<Assistant['calc']> }) {
  return (
    <div className="calc-card">
      <div className="calc-card__sum">{calc.expression}</div>
      <div className="calc-card__result">= {calc.result}</div>
    </div>
  )
}

type RewindMode = 'retry' | 'edit'

/** Try again with a twist (D-58): the same question, asked for another shape. */
const TWISTS: [Twist, string, string][] = [
  ['shorter', 'Shorter', 'compress'],
  ['simpler', 'Simpler', 'feather'],
  ['detail', 'In more detail', 'expand']
]

/**
 * Before Try again or Edit replaces an answer (D-36): what it did that Otty can take back, ticked by default, and
 * what it can't. Only shown when there's something to say.
 */
function RewindCard({ mode, plan, onGo, onCancel }: { mode: RewindMode; plan: RewindPlan; onGo: (undo: string[]) => void; onCancel: () => void }) {
  const [ticked, setTicked] = useState(() => new Set(plan.undo.map((u) => u.id)))
  const card = useRef<HTMLDivElement>(null)
  // It opens under the last answer, which may be scrolled off the bottom. Only the chat scrolls, never the window.
  useEffect(() => {
    const el = card.current
    const chat = el?.closest<HTMLElement>('.chat, .quick__answer')
    if (el && chat) chat.scrollTo({ top: chat.scrollTop + el.getBoundingClientRect().bottom - chat.getBoundingClientRect().bottom + 12, behavior: 'smooth' })
  }, [])
  const flip = (id: string) =>
    setTicked((t) => {
      const next = new Set(t)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  return (
    <div className="confirm-card rewind-card" ref={card} role="group" aria-label={mode === 'retry' ? t('Try this again?') : t('Edit your question?')}>
      <div className="ask__title">{mode === 'retry' ? t('Try this again?') : t('Edit your question?')}</div>
      <div className="ask__sub">{mode === 'edit' ? t('This answer goes, and your question comes back to the box.') : t('This answer goes.')}</div>
      {plan.undo.length > 0 && (
        <div className="rewind-card__list">
          <div className="rewind-card__label">{t('Otty will also undo')}</div>
          {plan.undo.map((u) => (
            <label key={u.id} className="rewind-card__item">
              <input type="checkbox" className="check" checked={ticked.has(u.id)} onChange={() => flip(u.id)} />
              <span>{u.label}</span>
            </label>
          ))}
        </div>
      )}
      {plan.lasting.length > 0 && (
        <div className="rewind-card__list">
          <div className="rewind-card__label">{t('Can’t be undone')}</div>
          {plan.lasting.map((l, i) => (
            <div key={i} className="rewind-card__item rewind-card__item--lasting">
              <Icon name="lock" />
              <span>{l}</span>
            </div>
          ))}
        </div>
      )}
      <div className="confirm-card__row">
        <button className="btn btn--primary" onClick={() => onGo([...ticked])}>
          {mode === 'retry' ? t('Try again') : t('Edit question')}
        </button>
        <button className="btn btn--soft" onClick={onCancel}>
          {t('Keep this answer')}
        </button>
      </div>
    </div>
  )
}

export function AssistantMessage({
  m,
  again,
  found,
  source = '',
  latest = false,
  onEdit,
  onSettings
}: {
  m: Assistant
  again?: AgainOffer
  found?: boolean
  source?: string
  /** The chat's last answer: it can be tried again or have its question edited (D-36). */
  latest?: boolean
  /** Puts an edited question back in the box. Left out, there's no Edit (the quick view). */
  onEdit?: (draft: EditDraft) => void
  /** Opens Settings at Connection, for an answer that failed on its key. */
  onSettings?: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [rewinding, setRewinding] = useState<{ mode: RewindMode; plan: RewindPlan; twist?: Twist } | null>(null)
  const ask = useContext(AskContext)
  const changeFeature = useContext(FeatureAsk)
  const go = async (mode: RewindMode, undo: string[], twist?: Twist) => {
    setRewinding(null)
    const draft = await window.otty.rewind(m.id, undo, mode, twist)
    if (mode === 'edit' && draft) onEdit?.(draft)
  }
  const rewind = async (mode: RewindMode, twist?: Twist) => {
    const plan = await window.otty.rewindPlan(m.id)
    if (!plan) return
    if (plan.undo.length || plan.lasting.length) setRewinding({ mode, plan, twist })
    else await go(mode, [], twist)
  }
  // A report has no question of its own to try again (D-87).
  const canRewind = latest && !m.streaming && !m.calc && !m.report
  // D-116: only an answer that changed something has anything to rewind.
  const changedThings = Boolean(m.memories?.length || m.jobs?.length || m.docs?.length || m.receipts?.some((r) => r.allowed))
  const [rewindingFrom, setRewindingFrom] = useState(false)
  // Look-ups this answer started, drawn as work cards in place of the card's "Started" receipt (D-87).
  const { items } = useWorkContext()
  const work = (m.jobs ?? []).flatMap((j) => {
    const item = items.get(j.id)
    return item?.work ? [item] : []
  })
  const started = new Set(work.map((w) => `“${w.title}”`))
  const receipts = (m.receipts ?? []).map((r, i) => ({ r, i })).filter(({ r }) => !(r.allowed && r.verb === 'Started' && started.has(r.what)))
  const copy = () => {
    if (!m.text) return
    window.otty.copyText(m.calc?.result ?? withoutFixedFence(m.text).replace(/\[([^\]]+)\]\(#explain\)/g, '$1'))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  // ⇧⌘C copies the latest answer and ⌘R tries it again (D-85), wherever the focus is in this window.
  const keys = useRef({ copy, retry: () => {}, edit: () => {} })
  useEffect(() => {
    keys.current = { copy, retry: () => canRewind && !m.error && void rewind('retry'), edit: () => void rewind('edit') }
  })
  // ↑ in an empty box asks for this: Edit question lives in the More menu, so there's no button to press.
  const canEdit = canRewind && Boolean(onEdit)
  useEffect(() => {
    if (!canEdit) return
    const onEditKey = () => keys.current.edit()
    window.addEventListener('otty:edit-question', onEditKey)
    return () => window.removeEventListener('otty:edit-question', onEditKey)
  }, [canEdit])
  useEffect(() => {
    if (!latest || m.streaming) return
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.altKey || e.ctrlKey) return
      const k = e.key.toLowerCase()
      if (k === 'c' && e.shiftKey) keys.current.copy()
      else if (k === 'r' && !e.shiftKey) keys.current.retry()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [latest, m.streaming])
  const tasks = taskList(m.text)
  // Whether the whole answer is in the Pouch (D-121), asked when More is first opened.
  const [kept, setKept] = useState<boolean | null>(null)
  const keepAt = m.text && !m.calc && !m.error ? pebblesOf(m).findIndex((p) => p.drawing === 'note') : -1
  const language = m.calc ? undefined : again
  const canTwist = canRewind && !m.error
  const moreAbove = keepAt >= 0 || canEdit || Boolean(language) || changedThings
  const askKept = () => keepAt >= 0 && kept === null && void window.otty.keptPebbles(m.id).then((list) => setKept(list.includes(keepAt)), () => {})
  const menuItem = (close: () => void, icon: string, label: string, onClick: () => void, solid?: boolean) => (
    <button
      key={label}
      className="menu__item"
      role="menuitem"
      onClick={() => {
        close()
        onClick()
      }}
    >
      <Icon name={icon} solid={solid} />
      {label}
    </button>
  )
  return (
    <div className={`msg msg--otty${found ? ' msg--found' : ''}${latest ? ' msg--latest' : ''}${m.streaming ? ' msg--streaming' : ''}`} data-msg-id={m.id} data-report-job={m.report?.jobId}>
      {m.tools.length > 0 && (
        <div className="tool-chips">
          {m.tools.map((t) => (
            <ToolChip key={t.callId} tool={t} />
          ))}
        </div>
      )}
      {receipts.length ? (
        <div className="receipts">
          {receipts.map(({ r, i }) => (
            <ReceiptLine key={i} answerId={m.id} at={i} receipt={r} fresh={Boolean(m.live)} />
          ))}
        </div>
      ) : null}
      {work.map((item) => (
        <WorkCard key={item.id} item={item} />
      ))}
      {m.calc && <CalcCard calc={m.calc} />}
      {m.text && !m.calc && (
        <div className="msg__bubble">
          <ProofreadContext.Provider value={{ source, done: !m.streaming, answer: { id: m.id, charts: m.charts, pictures: m.pictures, steps: m.steps } }}>
            <Markdown text={m.text} language={m.language} />
          </ProofreadContext.Provider>
        </div>
      )}
      {m.charts?.map((c, i) => (
        <DrawingCard key={i} kind="mermaid" code={c.code} chart={{ table: c.table }} host={{ done: !m.streaming, ask: (text) => ask(text) }} pebble={{ answerId: m.id, index: i }} />
      ))}
      {m.mismatch && !m.streaming && (
        <p className="answer-mismatch" role="note">
          <Icon name="triangle-warning" />
          <span>{m.mismatch}</span>
        </p>
      )}
      {m.features?.map((f) => (
        <FeatureCard key={f.card} card={f} onChangeIt={changeFeature ?? undefined} />
      ))}
      {m.pictures?.map((p) => {
        const index = pebbleIndex({ text: m.text, charts: m.charts, pictures: m.pictures }, p.id)
        return <PictureCard key={p.id} answerId={m.id} picture={p} done={!m.streaming} ask={(text) => ask(text)} pebble={index >= 0 ? { answerId: m.id, index } : undefined} />
      })}
      {m.worked?.length && !m.streaming ? <HowWorked worked={m.worked} /> : null}
      {m.docs?.map((d) => (
        <DocAnswerCard key={d.id} doc={d} />
      ))}
      {!m.streaming && tasks && <KeepList answerId={m.id} index={pebblesOf(m).findIndex((p) => p.code === tasks)} />}
      {m.steps && <StepCard answerId={m.id} card={m.steps} guiding={m.guiding} stuck={!m.streaming} keepAt={m.streaming ? -1 : pebblesOf(m).findIndex((p) => p.code === checklistCode(m.steps!))} />}
      {m.confirm && <ConfirmCard key={m.confirm.confirmId} {...m.confirm} />}
      {m.stopped && !m.error && <div className="msg__stopped">{t('You stopped this answer.')}</div>}
      {m.error && (
        <div className="error-card" role="alert">
          <Icon name="sad" />
          <span className="error-card__text">
            {m.error}
            {m.errorKind === 'key' && onSettings ? (
              <button className="btn btn--primary btn--small" onClick={onSettings}>
                {t('Open Settings')}
              </button>
            ) : m.errorKind === 'too-long' ? (
              <button className="btn btn--primary btn--small" onClick={() => void window.otty.resetChat()}>
                {t('Start a new chat')}
              </button>
            ) : (
              canRewind && (
                <button className="btn btn--primary btn--small" onClick={() => void rewind('retry')}>
                  {t('Try again')}
                </button>
              )
            )}
          </span>
        </div>
      )}
      {!m.streaming && (m.text || canRewind || changedThings || m.used?.length) && (
        // D-85, Spec 03: at most three icon buttons and the used marker; everything else is in More, in words.
        <div className="msg__actions">
          {m.text && (
            <button className="icon-btn icon-btn--sm" title={copied ? t('Copied') : t('Copy')} aria-label={t('Copy')} data-keys={latest ? '⇧⌘C' : undefined} onClick={copy}>
              <Icon name={copied ? 'check' : 'copy-alt'} />
            </button>
          )}
          {canRewind && !m.error && (
            <button className="icon-btn icon-btn--sm" title={t('Try again')} data-keys="⌘R" onClick={() => void rewind('retry')}>
              <Icon name="refresh" />
            </button>
          )}
          {m.calc && (
            <button className="icon-btn icon-btn--sm" title={t('Explain the working')} onClick={() => ask('Explain the working', 'working')}>
              <Icon name="list" />
            </button>
          )}
          {(moreAbove || canTwist) && (
            <span onClick={askKept}>
              <MenuButton glyph="menu-dots" label={t('More')}>
                {(close) => (
                  <>
                    {keepAt >= 0 &&
                      menuItem(
                        close,
                        'pouch',
                        kept ? t('Kept in your Pouch. Take it out') : t('Keep this answer'),
                        () => void window.otty.keepPebble(m.id, keepAt, !kept).then((ok) => ok && setKept(!kept)),
                        Boolean(kept)
                      )}
                    {canEdit && menuItem(close, 'edit', t('Edit question'), () => void rewind('edit'))}
                    {language && menuItem(close, 'language', language.label, language.onClick)}
                    {changedThings && menuItem(close, 'time-past', t('Rewind from here'), () => setRewindingFrom(true))}
                    {canTwist && (
                      <>
                        {moreAbove && <div className="menu__sep" role="separator" />}
                        <div className="menu__label" role="presentation">
                          {t('Try another way')}
                        </div>
                        {TWISTS.map(([twist, label, icon]) => menuItem(close, icon, t(label), () => void rewind('retry', twist)))}
                      </>
                    )}
                  </>
                )}
              </MenuButton>
            </span>
          )}
          {m.used?.length ? <UsedMarker used={m.used} /> : null}
          {/* Outside the menu, which closes when an item is pressed. */}
          {rewindingFrom && <RewindSheet kind="from" id={m.id} onClose={() => setRewindingFrom(false)} />}
        </div>
      )}
      {rewinding && (
        <RewindCard mode={rewinding.mode} plan={rewinding.plan} onGo={(undo) => void go(rewinding.mode, undo, rewinding.twist)} onCancel={() => setRewinding(null)} />
      )}
      {m.memories?.length ? (
        <div className="memory-lines" aria-live="polite">
          {m.memories.map((n) => (
            <MemoryLine key={n.memoryId} answerId={m.id} note={n} fresh={Boolean(m.live)} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
