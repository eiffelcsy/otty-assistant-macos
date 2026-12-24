// Otty's den (D-124): both stores keep the same rules. Nothing runs out, and only eating lowers a count.
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { setUiLanguage } from '../../shared/i18n'
import { KEEPSAKES, keepsakeWords, SNACKS_WAITING } from '../../shared/den'
import { den as zh } from '../../shared/zh/den'
import { createDen, MemoryDen, SqliteDen, type DenStore } from '../den'
import { openDatabase } from '../store/db'

const DAY = 864e5
const START = new Date(2026, 2, 10, 9).getTime()

describe.each([
  ['memory', () => new MemoryDen()],
  ['sqlite', () => new SqliteDen(openDatabase(':memory:'))]
])('den: %s', (_name, make: () => DenStore) => {
  let now = START
  let on = true
  const den = (store = make()) => createDen(() => store, () => on, () => now)
  afterEach(() => {
    now = START
    on = true
  })

  it('gives one snack of each kind a day, caps the basket, and only eating takes one', () => {
    const d = den()
    d.did('question')
    d.did('question')
    expect(d.page()!.snacks).toBe(1)
    for (const e of ['highlight', 'snip', 'file', 'phrase', 'lookup'] as const) d.did(e)
    expect(d.page()!.snacks).toBe(SNACKS_WAITING)
    now += 30 * DAY
    d.did('question')
    expect(d.page()!.snacks).toBe(SNACKS_WAITING)
    expect(d.eat()!.snacks).toBe(SNACKS_WAITING - 1)
  })

  it('earns a keepsake the first time only, shining once', () => {
    const d = den()
    d.did('snip')
    expect(d.page()!.keepsakes).toEqual([{ id: 'snip', at: START, fresh: true }])
    now += DAY
    d.did('snip')
    expect(d.page()!.keepsakes).toEqual([{ id: 'snip', at: START, fresh: false }])
  })

  it('starts promises fresh next morning and says nothing about the missed ones', () => {
    const d = den()
    d.promise('A walk', true)
    d.promise('  Water  ', false)
    d.promise('Pages', false)
    expect(d.promise('A fourth', false)!.promises).toHaveLength(3)
    const [walk] = d.page()!.promises
    expect(d.tick(walk.id, true)!.snacks).toBe(1)
    d.tick(walk.id, false)
    expect(d.tick(walk.id, true)!.snacks).toBe(1)
    now += DAY
    expect(d.page()!.promises).toEqual([{ id: walk.id, text: 'A walk', everyDay: true, kept: false }])
    expect(d.page()!.snacks).toBe(1)
  })

  it('tells a story of dates, with a month and a year', () => {
    const d = den()
    d.did('question')
    now = new Date(2027, 2, 11).getTime()
    expect(d.page()!.story.map((s) => s.kind)).toEqual(['year', 'month', 'keepsake'])
  })

  it('is silent while off, and starting again empties it', () => {
    const d = den()
    on = false
    d.did('question')
    expect(d.page()).toBeNull()
    on = true
    expect(d.page()!.snacks).toBe(0)
    d.did('question')
    d.promise('A walk', true)
    now += 1000
    expect(d.reset()).toMatchObject({ keepsakes: [], snacks: 0, promises: [] })
  })
})

describe('den: what the other stores remember', () => {
  it('finds first goals and words, and a hundred things', () => {
    const db = openDatabase(':memory:')
    db.exec("insert into goals(id, title, state, created_at, updated_at) values ('g', 'Thesis', 'done', 5, 50)")
    for (let i = 0; i < 100; i++) db.prepare('insert into phrases(id, term, lang, meaning, due_at, created_at) values (?, ?, ?, ?, ?, ?)').run(String(i), `w${i}`, 'en', 'm', 0, 40)
    const page = createDen(() => new SqliteDen(db), () => true, () => START).page()!
    expect(page.keepsakes.map((k) => k.id).sort()).toEqual(['goal', 'hundred', 'word'])
    expect(page.story).toContainEqual({ kind: 'goal', title: 'Thesis', at: 50 })
  })
})

describe('den: kind words only, and no model', () => {
  const GUILT = /hungry|starv|\bsad\b|lonely|miss(ed|es|ing)? you|streak|\blost\b|waiting for you|forg[eo]t|price|\bpay|\bbuy|coin|肚餓|飢|傷心|難過|寂寞|孤單|掛念|想念|連續|等你|忘記|價|付款|購買|金幣/i
  const files = [
    'src/core/den.ts',
    'src/shared/den.ts',
    'src/shared/zh/den.ts',
    'src/core/brain/channels/den.ts',
    ...readdirSync('src/renderer/src/den', { withFileTypes: true }).filter((f) => f.isFile()).map((f) => `src/renderer/src/den/${f.name}`)
  ]

  it('never guilts or charges, in either language', () => {
    const said = [...Object.entries(zh).flat(), ...KEEPSAKES.flatMap((id) => Object.values(keepsakeWords(id)))]
    setUiLanguage('en')
    expect(said.filter((s) => GUILT.test(s))).toEqual([])
    const code = files.filter((f) => !f.includes('/zh/')).map((f) => readFileSync(f, 'utf8'))
    expect(code.filter((c) => GUILT.test(c))).toEqual([])
  })

  it('reaches no model or network', () => {
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/from '[./]*(core\/)?(providers|net|llm)/)
  })
})
