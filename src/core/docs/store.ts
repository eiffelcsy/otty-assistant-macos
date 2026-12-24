import type { Db } from '../store/sqlite'
import { applyChanges, diffBlocks, docPreview, rebase } from '../../shared/docs/blocks'
import { applyDeck, deckFace, deckPreview, diffDecks, rebaseDeck } from '../../shared/docs/deck'
import { applySheetChanges, diffSheets, rebaseSheets, sheetPreview } from '../../shared/docs/sheet'
import type { DocKind, DocProposal, DocSummary, DocVersion, DocVersionInfo, DocView, OttyDoc } from '../../shared/types'

// Otty docs, slides and sheets (D-118). Every change is a version; Otty's are proposals until the user takes them.
// The rules are in `DocStore`; `SqliteDocs` and `MemoryDocs` only hold the rows. Kept whatever "Remember my chats"
// says, like the Pouch. Content is one string, so this is the same for every kind.

export const MAX_CONTENT = 2_000_000
/** Typing makes a new version at most this often. */
const WINDOW_MS = 2 * 60_000
const KEEP = 100
const UNDO_MS = 30_000

type DocHead = Omit<DocVersion, 'body'>

/** How each kind of document is compared, merged and shown in a list. */
const PROSE = { diff: diffBlocks, apply: applyChanges, rebase, preview: (body: string): { preview: string; face?: string } => ({ preview: docPreview(body) }) }
const DECK: typeof PROSE = { diff: diffDecks, apply: applyDeck, rebase: rebaseDeck, preview: (body) => ({ preview: deckPreview(body), face: deckFace(body) }) }
const SHEET: typeof PROSE = { diff: diffSheets, apply: applySheetChanges, rebase: rebaseSheets, preview: (body) => ({ preview: sheetPreview(body) }) }
const kindOf = (kind: DocKind) => ({ doc: PROSE, slides: DECK, sheet: SHEET })[kind]

export interface DocRows {
  all(): OttyDoc[]
  get(id: string): OttyDoc | undefined
  put(d: OttyDoc): void
  /** The document and its versions. */
  drop(id: string): void
  /** Oldest first, without their text: a document can have a hundred. */
  versions(id: string): DocHead[]
  version(id: string, n: number): DocVersion | undefined
  putVersion(v: DocVersion): void
  dropVersion(id: string, n: number): void
  clear(): void
}

export interface NewDoc {
  kind: DocKind
  title: string
  content: string
  madeBy: 'user' | 'otty'
  chatId?: string
}

const cleanTitle = (t: string): string => t.replace(/\s+/g, ' ').trim().slice(0, 120)

export class DocStore {
  /** The version being typed into, and since when. Gone on leaving the screen, so the next edit starts a new one. */
  private typing = new Map<string, { n: number; since: number }>()
  /** The version that holds the changes kept so far from a proposal, so keeping them one by one makes one version. */
  private kept = new Map<string, { proposal: number; n: number }>()
  private dropped = new Map<string, { doc: OttyDoc; versions: DocVersion[]; timer: ReturnType<typeof setTimeout> }>()

  constructor(
    private rows: DocRows,
    private changed: (id: string) => void = () => {},
    private now: () => number = Date.now
  ) {}

  list(): DocSummary[] {
    return this.rows
      .all()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((d) => ({ ...d, ...kindOf(d.kind).preview(this.content(d)), waiting: this.proposal(d.id)?.changes.length ?? 0 }))
  }

  doc(id: string): OttyDoc | undefined {
    return this.rows.get(id)
  }

  get(id: string): DocView | undefined {
    const doc = this.rows.get(id)
    if (!doc) return undefined
    const proposal = this.proposal(id)
    return { doc, body: this.content(doc), ...(proposal ? { proposal } : {}) }
  }

  version(id: string, n: number): DocVersion | undefined {
    return this.rows.version(id, n)
  }

  /** What was on show at some time, newest first. Proposals that never were aren't listed. */
  versions(id: string): DocVersionInfo[] {
    return this.rows
      .versions(id)
      .filter((v) => v.status === 'current' || v.status === 'accepted')
      .sort((a, b) => b.at - a.at || b.n - a.n)
      .map(({ n, madeBy, status, note, at }) => ({ n, madeBy, status, note, at }))
  }

  create({ kind, title, content, madeBy, chatId }: NewDoc): OttyDoc | undefined {
    if (content.length > MAX_CONTENT) return undefined
    const at = this.now()
    const doc: OttyDoc = { id: crypto.randomUUID(), kind, title: cleanTitle(title), ...(chatId ? { chatId } : {}), current: 1, createdAt: at, updatedAt: at }
    this.rows.put(doc)
    this.rows.putVersion({ docId: doc.id, n: 1, base: 0, body: content, madeBy, status: 'current', note: '', at })
    this.changed(doc.id)
    return doc
  }

  /** The user's own edit. `done`: they left the screen. */
  save(id: string, content: string, base: number, done = false): number | undefined {
    const doc = this.rows.get(id)
    if (!doc || content.length > MAX_CONTENT) return undefined
    const open = this.typing.get(id)
    const current = this.version(id, doc.current)
    if (current?.body !== content) {
      const at = this.now()
      const held = this.rows.versions(id).some((v) => v.status === 'proposed' && v.base === doc.current)
      if (current && open?.n === doc.current && base === doc.current && at - open.since < WINDOW_MS && !held) this.rows.putVersion({ ...current, body: content, at })
      else {
        const n = this.add(id, { base: doc.current, body: content, madeBy: 'user', status: 'current', note: '' })
        this.typing.set(id, { n, since: at })
        doc.current = n
      }
      this.touch(doc)
    }
    if (done) this.typing.delete(id)
    return doc.current
  }

  propose(id: string, content: string, note: string, base?: number): number | undefined {
    const doc = this.rows.get(id)
    if (!doc || content.length > MAX_CONTENT || content === this.content(doc)) return undefined
    this.close(id)
    this.typing.delete(id)
    const n = this.add(id, { base: base ?? doc.current, body: content, madeBy: 'otty', status: 'proposed', note: note.replace(/\s+/g, ' ').trim().slice(0, 160) })
    this.touch(doc)
    return n
  }

  proposal(id: string): DocProposal | undefined {
    const doc = this.rows.get(id)
    const open = doc && this.rows.versions(id).find((v) => v.status === 'proposed')
    const p = open && this.version(id, open.n)
    if (!doc || !p) return undefined
    const current = this.content(doc)
    const ops = kindOf(doc.kind)
    const placed = p.base === doc.current ? p.body : ops.rebase(this.version(id, p.base)?.body ?? '', current, p.body)
    if (placed === null) return { n: p.n, note: p.note, changes: [], stale: true }
    const changes = ops.diff(current, placed)
    return changes.length ? { n: p.n, note: p.note, changes, stale: false } : undefined
  }

  /** Takes all of proposal `n` (or `content`, a part of it) as what's on show. */
  accept(id: string, n: number, content?: string): boolean {
    const open = this.proposal(id)
    if (!open || open.n !== n || open.stale) return false
    return this.decide(id, n, open.changes.map((c) => c.id), true, content)
  }

  reject(id: string, n: number): boolean {
    const p = this.version(id, n)
    if (p?.status !== 'proposed') return false
    this.rows.putVersion({ ...p, status: 'rejected' })
    this.kept.delete(id)
    this.changed(id)
    return true
  }

  /** Keeps or leaves some of a proposal's changes. The last decision closes it. */
  decide(id: string, n: number, changeIds: string[], keep: boolean, content?: string): boolean {
    const open = this.proposal(id)
    const doc = this.rows.get(id)
    const p = this.version(id, n)
    if (!doc || !p || !open || open.n !== n || open.stale) return false
    const current = this.content(doc)
    const { apply } = kindOf(doc.kind)
    const chosen = new Set(open.changes.filter((c) => changeIds.includes(c.id)).map((c) => c.id))
    if (!chosen.size) return false
    const rest = new Set(open.changes.filter((c) => !chosen.has(c.id)).map((c) => c.id))
    this.typing.delete(id)
    const part = this.kept.get(id)?.proposal === n ? this.kept.get(id)!.n : undefined
    if (!keep) {
      if (!rest.size) return this.reject(id, n)
      this.rows.putVersion({ ...p, base: doc.current, body: apply(current, open.changes, rest) })
    } else {
      const now = content ?? apply(current, open.changes, chosen)
      const holds = part !== undefined && part === doc.current ? this.version(id, part) : undefined
      if (holds) this.rows.putVersion({ ...holds, body: now, at: this.now() })
      else if (rest.size) {
        const made = this.add(id, { base: doc.current, body: now, madeBy: 'otty', status: 'accepted', note: p.note })
        this.kept.set(id, { proposal: n, n: made })
        doc.current = made
      } else {
        this.rows.putVersion({ ...p, base: doc.current, body: now, status: 'accepted', at: this.now() })
        doc.current = n
      }
      // What's left is Otty's whole version, now measured from what was just kept.
      if (rest.size) this.rows.putVersion({ ...p, base: doc.current, body: apply(current, open.changes, new Set(open.changes.map((c) => c.id))) })
      else if (holds) this.rows.putVersion({ ...p, status: 'rejected' })
      if (!rest.size) this.kept.delete(id)
    }
    this.touch(doc)
    return true
  }

  restore(id: string, n: number): boolean {
    const doc = this.rows.get(id)
    const v = this.version(id, n)
    if (!doc || !v) return false
    doc.current = this.add(id, { base: doc.current, body: v.body, madeBy: 'user', status: 'current', note: '' })
    this.typing.delete(id)
    this.touch(doc)
    return true
  }

  rename(id: string, title: string): boolean {
    const doc = this.rows.get(id)
    if (!doc) return false
    doc.title = cleanTitle(title)
    this.touch(doc)
    return true
  }

  setChat(id: string, chatId: string): void {
    const doc = this.rows.get(id)
    if (doc) this.rows.put({ ...doc, chatId })
  }

  /** Gone, but kept in memory 30 s for Undo, like the Pouch's put back. */
  remove(id: string): boolean {
    const doc = this.rows.get(id)
    if (!doc) return false
    const versions = this.rows.versions(id).flatMap((v) => this.version(id, v.n) ?? [])
    this.rows.drop(id)
    const timer = setTimeout(() => this.dropped.delete(id), UNDO_MS)
    timer.unref?.()
    this.dropped.set(id, { doc, versions, timer })
    this.changed(id)
    return true
  }

  undoRemove(id: string): boolean {
    const found = this.dropped.get(id)
    if (!found) return false
    clearTimeout(found.timer)
    this.dropped.delete(id)
    this.rows.put(found.doc)
    for (const v of found.versions) this.rows.putVersion(v)
    this.changed(id)
    return true
  }

  count(): number {
    return this.rows.all().length
  }

  clear(): void {
    for (const d of this.dropped.values()) clearTimeout(d.timer)
    this.dropped.clear()
    this.typing.clear()
    this.kept.clear()
    const ids = this.rows.all().map((d) => d.id)
    this.rows.clear()
    for (const id of ids) this.changed(id)
  }

  private content(doc: OttyDoc): string {
    return this.version(doc.id, doc.current)?.body ?? ''
  }

  /** At most one proposal is open: the one before is left. */
  private close(id: string): void {
    for (const v of this.rows.versions(id)) if (v.status === 'proposed') this.rows.putVersion({ ...this.version(id, v.n)!, status: 'rejected' })
    this.kept.delete(id)
  }

  private add(id: string, v: Omit<DocVersion, 'docId' | 'n' | 'at'>): number {
    const all = this.rows.versions(id)
    const n = (all.at(-1)?.n ?? 0) + 1
    this.rows.putVersion({ ...v, docId: id, n, at: this.now() })
    this.prune(id, n)
    return n
  }

  /** The newest 100, and every change of Otty's that was taken. Older ones of the user's go first. */
  private prune(id: string, newest: number): void {
    const all = this.rows.versions(id)
    let over = all.length - KEEP
    if (over <= 0) return
    const needed = new Set([this.rows.get(id)?.current, newest, ...all.filter((v) => v.status === 'proposed').flatMap((v) => [v.n, v.base])])
    for (const v of all) {
      if (over <= 0) return
      if (needed.has(v.n) || v.status === 'accepted') continue
      this.rows.dropVersion(id, v.n)
      over--
    }
  }

  private touch(doc: OttyDoc): void {
    doc.updatedAt = this.now()
    this.rows.put(doc)
    this.changed(doc.id)
  }
}

interface DocRow {
  id: string
  kind: DocKind
  title: string
  chat_id: string | null
  current: number
  created_at: number
  updated_at: number
}

interface VersionRow {
  doc_id: string
  n: number
  base: number
  content: string
  made_by: DocVersion['madeBy']
  status: DocVersion['status']
  note: string
  at: number
}

const DOC_COLS = 'id, kind, title, chat_id, current, created_at, updated_at'
const fromRow = (r: DocRow): OttyDoc => ({ id: r.id, kind: r.kind, title: r.title, ...(r.chat_id ? { chatId: r.chat_id } : {}), current: r.current, createdAt: r.created_at, updatedAt: r.updated_at })

const headFrom = (r: Omit<VersionRow, 'content'>): DocHead => ({ docId: r.doc_id, n: r.n, base: r.base, madeBy: r.made_by, status: r.status, note: r.note, at: r.at })

export class SqliteDocs implements DocRows {
  constructor(private db: Db) {}

  all(): OttyDoc[] {
    return (this.db.prepare(`select ${DOC_COLS} from docs`).all() as unknown as DocRow[]).map(fromRow)
  }

  get(id: string): OttyDoc | undefined {
    const row = this.db.prepare(`select ${DOC_COLS} from docs where id = ?`).get(id) as DocRow | undefined
    return row && fromRow(row)
  }

  put(d: OttyDoc): void {
    this.db
      .prepare(`insert into docs(${DOC_COLS}) values (?, ?, ?, ?, ?, ?, ?) on conflict(id) do update set title = excluded.title, chat_id = excluded.chat_id, current = excluded.current, updated_at = excluded.updated_at`)
      .run(d.id, d.kind, d.title, d.chatId ?? null, d.current, d.createdAt, d.updatedAt)
  }

  drop(id: string): void {
    this.db.prepare('delete from doc_versions where doc_id = ?').run(id)
    this.db.prepare('delete from docs where id = ?').run(id)
  }

  versions(id: string): DocHead[] {
    return (this.db.prepare('select doc_id, n, base, made_by, status, note, at from doc_versions where doc_id = ? order by n').all(id) as unknown as Omit<VersionRow, 'content'>[]).map(headFrom)
  }

  version(id: string, n: number): DocVersion | undefined {
    const row = this.db.prepare('select doc_id, n, base, content, made_by, status, note, at from doc_versions where doc_id = ? and n = ?').get(id, n) as VersionRow | undefined
    return row && { ...headFrom(row), body: row.content }
  }

  putVersion(v: DocVersion): void {
    this.db
      .prepare(
        `insert into doc_versions(doc_id, n, base, content, made_by, status, note, at) values (?, ?, ?, ?, ?, ?, ?, ?)
         on conflict(doc_id, n) do update set base = excluded.base, content = excluded.content, status = excluded.status, note = excluded.note, at = excluded.at`
      )
      .run(v.docId, v.n, v.base, v.body, v.madeBy, v.status, v.note, v.at)
  }

  dropVersion(id: string, n: number): void {
    this.db.prepare('delete from doc_versions where doc_id = ? and n = ?').run(id, n)
  }

  clear(): void {
    this.db.exec('delete from doc_versions; delete from docs')
  }
}

export class MemoryDocs implements DocRows {
  private docs = new Map<string, OttyDoc>()
  private byDoc = new Map<string, Map<number, DocVersion>>()

  all(): OttyDoc[] {
    return [...this.docs.values()].map((d) => ({ ...d }))
  }

  get(id: string): OttyDoc | undefined {
    const d = this.docs.get(id)
    return d && { ...d }
  }

  put(d: OttyDoc): void {
    this.docs.set(d.id, { ...d })
  }

  drop(id: string): void {
    this.docs.delete(id)
    this.byDoc.delete(id)
  }

  version(id: string, n: number): DocVersion | undefined {
    const v = this.byDoc.get(id)?.get(n)
    return v && { ...v }
  }

  versions(id: string): DocHead[] {
    return [...(this.byDoc.get(id)?.values() ?? [])].sort((a, b) => a.n - b.n).map((v) => ({ ...v }))
  }

  putVersion(v: DocVersion): void {
    let m = this.byDoc.get(v.docId)
    if (!m) this.byDoc.set(v.docId, (m = new Map()))
    m.set(v.n, { ...v })
  }

  dropVersion(id: string, n: number): void {
    this.byDoc.get(id)?.delete(n)
  }

  clear(): void {
    this.docs.clear()
    this.byDoc.clear()
  }
}
