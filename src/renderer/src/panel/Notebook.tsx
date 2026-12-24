import { useEffect, useState } from 'react'
import { t, uiLocale } from '../../../shared/i18n'
import type { Memory, MemoryKind, Phrase, Slip } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { Why } from '../components/Why'
import { RewindSheet } from '../components/RewindSheet'
import { Phrasebook } from './Phrasebook'
import { m } from 'motion/react'
import { glide, T } from '../lib/motion'

const GROUPS: { kind: MemoryKind; label: string }[] = [
  { kind: 'about', label: 'About you' },
  { kind: 'preference', label: 'How you like answers' },
  { kind: 'habit', label: 'How you work' },
  { kind: 'person', label: 'People' },
  { kind: 'goal', label: 'What you’re working towards' }
]

const shortDate = (at: number) => new Date(at).toLocaleDateString(uiLocale() ?? 'en-GB', { day: 'numeric', month: 'short' })

function Source({ memory: m, onOpenChat }: { memory: Memory; onOpenChat: () => void }) {
  if (m.origin === 'observed') return <span className="memory__source">{t('Noticed from how you use Otty')}</span>
  if (m.origin === 'settings') return <span className="memory__source">{t('Added by you')}</span>
  if (!m.sourceChatId) return <span className="memory__source">{t('From a chat on {date}', { date: shortDate(m.createdAt) })}</span>
  return (
    <button
      className="memory__source memory__source--link"
      onClick={() => {
        void window.otty.openChat(m.sourceChatId!)
        onOpenChat()
      }}
    >
      {t('From a chat on {date}', { date: shortDate(m.createdAt) })}
    </button>
  )
}

function Row({ memory: m, onChange, onOpenChat }: { memory: Memory; onChange: (list: Memory[]) => void; onOpenChat: () => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(m.text)
  const [why, setWhy] = useState(false)
  const [rewinding, setRewinding] = useState(false)
  const paused = m.status === 'paused'

  const save = async () => {
    setEditing(false)
    if (text.trim() && text !== m.text) onChange(await window.otty.updateMemory(m.id, { text: text.trim() }))
    else setText(m.text)
  }

  return (
    <li className={`memory${paused ? ' memory--paused' : ''}${why ? ' memory--why' : ''}`}>
      <div className="memory__body">
        {editing ? (
          <input
            className="field"
            autoFocus
            value={text}
            maxLength={200}
            aria-label={t('Edit what Otty knows')}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => void save()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void save()
              if (e.key === 'Escape') {
                e.stopPropagation()
                setText(m.text)
                setEditing(false)
              }
            }}
          />
        ) : (
          <span className="memory__text">{m.text}</span>
        )}
        <Source memory={m} onOpenChat={onOpenChat} />
      </div>
      <div className="memory__actions">
        <button className="icon-btn icon-btn--sm" title={t('Why Otty knows this')} aria-label={t('Why Otty knows this')} aria-expanded={why} onClick={() => setWhy(!why)}>
          <Icon name="interrogation" />
        </button>
        <button className="icon-btn icon-btn--sm" title={t('Edit')} onClick={() => setEditing(true)}>
          <Icon name="pencil" />
        </button>
        <button
          className="icon-btn icon-btn--sm"
          title={paused ? t('Use this again') : t('Pause: keep it, but don’t use it')}
          onClick={() => void window.otty.updateMemory(m.id, { status: paused ? 'active' : 'paused' }).then(onChange)}
        >
          <Icon name={paused ? 'play' : 'pause'} />
        </button>
        <button className="icon-btn icon-btn--sm" title={t('Delete')} onClick={() => void window.otty.removeMemory(m.id).then(onChange)}>
          <Icon name="trash" />
        </button>
      </div>
      {why && (
        <div className="memory__why why-inline">
          <Why kind="memory" id={String(m.id)} onOpenChat={onOpenChat} />
          <button className="btn btn--quiet btn--small" onClick={() => setRewinding(true)}>
            {t('Remove it and what rests on it')}
          </button>
        </div>
      )}
      {rewinding && (
        <RewindSheet
          kind="memory"
          id={String(m.id)}
          onClose={(changed) => {
            setRewinding(false)
            if (changed) void window.otty.listMemories().then(onChange)
          }}
        />
      )}
    </li>
  )
}

/** The fixes Otty keeps making (ROADMAP 4.11), once there are enough to be worth a look. */
function Writing() {
  const [slips, setSlips] = useState<Slip[]>([])
  useEffect(() => {
    void window.otty.listSlips().then(setSlips)
  }, [])
  if (slips.length < 3) return null
  return (
    <section className="memory-group writing">
      <h3 className="memory-group__label">{t('Writing')}</h3>
      <p className="hint">{t('What Otty has fixed for you more than once.')}</p>
      <ul className="memory-list">
        {slips.map((s) => (
          <li key={s.id} className="memory writing__row">
            <div className="memory__body">
              <span className="memory__text">
                “{s.was}” → “{s.now}”
              </span>
              <span className="memory__source">{t('{n} times', { n: s.count })}</span>
            </div>
            <div className="memory__actions writing__actions">
              <button className="icon-btn icon-btn--sm" title={t('Delete')} aria-label={t('Delete')} onClick={() => void window.otty.removeSlip(s.id).then(setSlips)}>
                <Icon name="trash" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * The Notebook: what Otty knows about the user, opened from Settings › Privacy and a Noted line's Edit (D-61). A plain
 * list until the Otty window gives it a screen of its own. Changes apply at once, and the next answer uses them.
 */
/** `onBack` only when it was opened from Settings: as a screen of its own (⌘4, the nav) there's nothing to go back to. */
export function Notebook({ onOpenChat, onBack, practise = false, onPractised }: { onOpenChat: () => void; onBack?: () => void; practise?: boolean; onPractised?: () => void }) {
  const [phrases, setPhrases] = useState<Phrase[]>([])
  const [tab, setTab] = useState<'notes' | 'phrases'>(practise ? 'phrases' : 'notes')
  const [practising, setPractising] = useState(practise)
  useEffect(() => {
    void window.otty.listPhrases().then(setPhrases)
    onPractised?.()
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const shownTab = phrases.length ? tab : 'notes'
  const [memories, setMemories] = useState<Memory[] | null>(null)
  const [adding, setAdding] = useState('')
  const [refused, setRefused] = useState(false)

  useEffect(() => {
    void window.otty.listMemories().then(setMemories)
  }, [])

  const add = async () => {
    const text = adding.trim()
    if (!text) return
    const list = await window.otty.addMemory(text)
    const kept = list.length !== memories?.length
    setRefused(!kept)
    if (kept) setAdding('')
    setMemories(list)
  }

  return (
    <div className="settings notebook">
      <div className="set-bar">
        {onBack && (
          <button className="icon-btn icon-btn--sm" title={t('All settings')} aria-label={t('All settings')} onClick={onBack}>
            <Icon name="angle-small-left" />
          </button>
        )}
        <h2 className="set-bar__title">{t('What Otty knows about you')}</h2>
      </div>
      {phrases.length > 0 && (
        <div className="lang-pill notebook__tabs" role="group" aria-label={t('Notebook section')}>
          {(['notes', 'phrases'] as const).map((id) => (
            <button key={id} type="button" className="lang-pill__opt" aria-pressed={shownTab === id} onClick={() => setTab(id)}>
              {shownTab === id && <m.span layoutId="notebook-tab" className="lang-pill__mark" transition={{ duration: T.quick, ease: glide }} />}
              {id === 'notes' ? t('Notes') : t('Phrasebook')}
            </button>
          ))}
        </div>
      )}
      {shownTab === 'phrases' ? (
        <Phrasebook phrases={phrases} onChange={setPhrases} practising={practising} onPractising={setPractising} />
      ) : (
        <>
      {memories?.length === 0 && <p className="hint">{t('Nothing yet. What Otty notes stays on this Mac, and only goes to your service with your questions.')}</p>}
      {GROUPS.map(({ kind, label }) => {
        const group = memories?.filter((m) => m.kind === kind) ?? []
        if (!group.length) return null
        return (
          <div key={kind} className="memory-group">
            <div className="memory-group__label">{t(label)}</div>
            <ul className="memory-list">
              {group.map((m) => (
                <Row key={m.id} memory={m} onChange={setMemories} onOpenChat={onOpenChat} />
              ))}
            </ul>
          </div>
        )
      })}
      <div className="memory-add">
        <input
          className="field"
          placeholder={t('Add something, like “I’m a nurse”')}
          aria-label={t('Add something Otty should know')}
          maxLength={200}
          value={adding}
          onChange={(e) => {
            setAdding(e.target.value)
            setRefused(false)
          }}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
        <button className="btn btn--soft btn--small" disabled={!adding.trim()} onClick={() => void add()}>
          {t('Add')}
        </button>
      </div>
      {refused && <p className="hint hint--warn">{t('Otty never keeps passwords, keys or codes.')}</p>}
      <Writing />
        </>
      )}
    </div>
  )
}
