import { useEffect, useState } from 'react'
import type { DocSummary, PendingFile, PouchItem } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { MenuButton } from '../components/MenuButton'
import { KIND_LABELS, kindLabel, type PebbleKind } from '../../../shared/pebbles'
import { findRanges, parseQuery } from '../../../shared/match'
import type { Band } from '../frame/bands'
import { Icon } from '../components/Icon'
import { Otter } from '../components/Otter'
import { DocStone, Stone } from './Stone'
import { StoneCard } from './StoneCard'

// The Pouch (D-77, Spec 12): what you kept, on shelves. It's a wall, not a file browser: no folders, no sort menu.
// The Put back line stays for six seconds, and Undo puts the stone back.

const OK_MS = 6000

export const keyOf = (i: PouchItem): string => `${i.answerId}:${i.index}`

/** Shelves in the order they were first used (each one's oldest keep), then the loose stones, which keep the Pouch's order. */
export function shelvesOf(items: PouchItem[]): { label: string | null; shelf: string | null; items: PouchItem[] }[] {
  const first = new Map<string, number>()
  for (const i of items) if (i.shelf) first.set(i.shelf, Math.min(first.get(i.shelf) ?? Infinity, i.kept))
  const names = [...first.keys()].sort((a, b) => first.get(a)! - first.get(b)!)
  const groups: { label: string | null; shelf: string | null; items: PouchItem[] }[] = names.map((shelf) => ({ label: shelf, shelf, items: items.filter((i) => i.shelf === shelf) }))
  const loose = items.filter((i) => !i.shelf)
  if (loose.length) groups.push({ label: names.length ? t('Not on a shelf') : null, shelf: null, items: loose })
  return groups
}

/** Search over the title, the kind's label, the shelf and the chat's title (`shared/match.ts`, as Find does). */
const matches = (i: PouchItem, terms: string[]): boolean =>
  terms.every((t) => findRanges([i.title, KIND_LABELS[i.kind], kindLabel(i.kind), i.shelf ?? '', i.chatTitle].join(' '), [t]).length > 0)

const docKind = (d: DocSummary): PebbleKind => (d.kind === 'slides' ? 'deck' : d.kind === 'sheet' ? 'table' : 'doc')

interface Props {
  band: Band
  onOpenChat: (chatId: string, answerId: string) => void
  onOpenDoc?: (id: string) => void
  /** A kept thing to ask about, for a new chat's box. */
  onAsk?: (file: PendingFile) => void
}

export function Pouch({ band, onOpenChat, onOpenDoc, onAsk }: Props) {
  const [docs, setDocs] = useState<DocSummary[]>([])
  useEffect(() => {
    const load = () => void window.otty.listDocs().then(setDocs, () => setDocs([]))
    load()
    return window.otty.onDocs(load)
  }, [])
  const newDoc = async (kind: 'doc' | 'slides' | 'sheet') => {
    const id = await window.otty.createDoc(kind)
    if (id) onOpenDoc?.(id)
  }
  const compact = band === 'compact'
  const [all, setAll] = useState<PouchItem[] | null>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [ok, setOk] = useState<PouchItem | null>(null)

  useEffect(() => {
    void window.otty.pouch().then(setAll, () => setAll([]))
  }, [])

  // A look-up that finishes while the Pouch is open leaves its new version on the stone.
  const checking = all?.some((i) => i.refresh?.checking)
  useEffect(() => {
    if (checking) return window.otty.onActivity(() => void window.otty.pouch().then(setAll, () => undefined))
  }, [checking])

  // Main reads inside the things themselves; titles are matched here, at once.
  const [hits, setHits] = useState<{ query: string; keys: ReadonlySet<string> }>({ query: '', keys: new Set() })
  useEffect(() => {
    if (!query.trim()) return
    let live = true
    void window.otty.searchPouch(query.slice(0, 200)).then((keys) => live && setHits({ query, keys: new Set(keys) }), () => undefined)
    return () => {
      live = false
    }
  }, [query])
  const [only, setOnly] = useState<PebbleKind | null>(null)
  const [problem, setProblem] = useState('')

  // The Put back line goes after OK_MS, or at the next Put back.
  useEffect(() => {
    if (!ok) return
    const t = setTimeout(() => setOk(null), OK_MS)
    return () => clearTimeout(t)
  }, [ok])

  const putBack = async (item: PouchItem) => {
    setOpen(null)
    const gone = await window.otty.putBack(item.answerId, item.index).catch(() => false)
    if (!gone) return
    setAll((list) => list?.filter((i) => keyOf(i) !== keyOf(item)) ?? null)
    setOk(item)
  }
  const undo = async () => {
    const item = ok
    if (!item) return
    setOk(null)
    const back = await window.otty.undoPutBack(item.answerId, item.index).catch(() => false)
    if (back) void window.otty.pouch().then(setAll, () => undefined)
  }
  const shelve = (item: PouchItem, shelf: string | null) => {
    void window.otty.setShelf(item.answerId, item.index, shelf).then(setAll, () => undefined)
  }

  const items = all ?? []
  const inside = hits.query === query ? hits.keys : new Set<string>()
  const terms = parseQuery(query)
  const shown = items.filter((i) => (!only || i.kind === only) && (!terms.length || inside.has(keyOf(i)) || matches(i, terms)))
  const found = docs.filter(
    (d) => (!only || docKind(d) === only) && (!terms.length || inside.has(`doc:${d.id}`) || terms.every((term) => findRanges(`${d.title} ${d.kind} ${d.preview}`, [term]).length > 0))
  )
  const kinds = [...new Set([...items.map((i) => i.kind), ...docs.map(docKind)])]
  const groups = shelvesOf(shown)
  // Documents sit with the loose stones, ahead of them.
  if (found.length && !groups.some((g) => g.shelf === null)) groups.push({ label: groups.length ? t('Not on a shelf') : null, shelf: null, items: [] })
  const total = items.length + docs.length
  const shelves = shelvesOf(items).flatMap((g) => (g.shelf ? [g.shelf] : []))
  const current = open ? items.find((i) => keyOf(i) === open) : undefined

  return (
    <div className={`frame__screen pouch${compact ? ' pouch--list' : ''}`}>
      {total > 0 && (
        <div className="pouch-bar">
          <span className="pouch-bar__count">{total === 1 ? t('1 thing') : t('{n} things', { n: total })}</span>
          <label className="set-find pouch-find" data-tour="pouch-keep">
            <Icon name="search" />
            <input
              placeholder={t('Find in your Pouch')}
              aria-label={t('Find in your Pouch')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation()
                  setQuery('')
                }
              }}
            />
          </label>
          {(kinds.length > 1 || only) && (
            <MenuButton
              glyph="apps"
              label={t('Show one kind')}
              className="pouch-kind"
              trigger={{
                className: 'btn btn--quiet btn--small',
                content: (
                  <>
                    {only ? kindLabel(only) : t('All kinds')}
                    <Icon name="angle-small-down" />
                  </>
                )
              }}
            >
              {(close) =>
                [null, ...kinds].map((k) => (
                  <button key={k ?? 'all'} className="menu__item" role="menuitemradio" aria-checked={only === k} onClick={() => (close(), setOnly(k))}>
                    {k ? kindLabel(k) : t('All kinds')}
                    {only === k && <Icon name="check" />}
                  </button>
                ))
              }
            </MenuButton>
          )}
          <div data-tour="pouch-new">
            <MenuButton glyph="plus" label={t('New')} className="pouch-new">
              {(close) => (
                <>
                  <button className="menu__item" role="menuitem" onClick={() => (close(), void newDoc('doc'))}>
                    {t('Doc')}
                  </button>
                  <button className="menu__item" role="menuitem" onClick={() => (close(), void newDoc('slides'))}>
                    {t('Slides')}
                  </button>
                  <button className="menu__item" role="menuitem" onClick={() => (close(), void newDoc('sheet'))}>
                    {t('Sheet')}
                  </button>
                </>
              )}
            </MenuButton>
          </div>
        </div>
      )}
      {ok && (
        <div className="ok-card pouch-ok">
          <span className="pouch-ok__text">{t('Put back “{title}”', { title: ok.title })}</span>
          <button className="btn btn--quiet btn--small" aria-label={t('Undo')} onClick={() => void undo()}>
            {t('Undo')}
          </button>
        </div>
      )}
      {all && total === 0 && (
        <div className="pouch-empty" data-tour="pouch-keep">
          <Otter state="idle" size={96} />
          <h2>{t('Nothing in your Pouch yet')}</h2>
          <p>{t('Press Keep under a chart, a picture or slides, and it lands here. Or start something of your own.')}</p>
          <div className="pouch-empty__new" data-tour="pouch-new">
            <button type="button" className="btn btn--primary" onClick={() => void newDoc('doc')}>
              {t('New doc')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => void newDoc('slides')}>
              {t('New slides')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => void newDoc('sheet')}>
              {t('New sheet')}
            </button>
          </div>
        </div>
      )}
      {total > 0 && terms.length > 0 && shown.length + found.length === 0 && <div className="pouch-note">{t('Nothing in your Pouch matches “{query}”.', { query: query.trim() })}</div>}
      {total > 0 && only && !terms.length && shown.length + found.length === 0 && <div className="pouch-note">{t('Nothing of this kind is in your Pouch.')}</div>}
      {total > 0 && <div className="pouch-body">
        {groups.map((g, n) => (
          <section key={`${n}:${g.label ?? ''}`} className="pouch-group">
            {g.label && <div className="set-group__label">{g.label}</div>}
            <div className="pouch-grid">
              {g.shelf === null && found.map((d) => <DocStone key={d.id} doc={d} onOpen={() => onOpenDoc?.(d.id)} />)}
              {g.items.map((i) => (
                <Stone
                  key={keyOf(i)}
                  item={i}
                  onOpen={() => {
                    setProblem('')
                    setOpen(keyOf(i))
                  }}
                />
              ))}
            </div>
          </section>
        ))}
      </div>}
      {current && (
        <StoneCard
          key={keyOf(current)}
          item={current}
          shelves={shelves}
          problem={problem}
          onAsk={(file) => {
            setOpen(null)
            onAsk?.(file)
          }}
          onRefresh={() =>
            void window.otty.refreshKept(current.answerId, current.index).then((r) => {
              setAll(r.items)
              setProblem(r.problem ?? '')
            }, () => undefined)
          }
          onTake={(use) => void window.otty.takeFresh(current.answerId, current.index, use).then(setAll, () => undefined)}
          onClose={() => setOpen(null)}
          onShelf={(shelf) => shelve(current, shelf)}
          onOpenChat={(chatId, answerId) => {
            setOpen(null)
            onOpenChat(chatId, answerId)
          }}
          onPutBack={() => void putBack(current)}
          onCheck={(step, on) => void window.otty.checkKept(current.answerId, current.index, step, on).then(setAll, () => undefined)}
          onDo={() =>
            void window.otty.doKept(current.answerId, current.index).then((made) => {
              if (!made) return
              setOpen(null)
              onOpenChat(made.chatId, made.answerId)
            }, () => undefined)
          }
        />
      )}
    </div>
  )
}
