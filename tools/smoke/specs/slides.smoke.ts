// Slides (D-118b): Otty makes a deck from an attached table, the user edits and reorders it, saves it as PowerPoint,
// and takes some of Otty's changes. The numbers in its chart are only ever the table's.
import type { Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { readPptx } from '../../../src/core/files/pptx'
import { expect, test, type Otty } from '../fixtures'
import type { ModelBody, World } from '../world/server'

const turn = (needle: string) => (text: string, body: ModelBody) => body.stream === true && text.includes(needle)

const SALES = ['Month,Sales', 'Jan,100', 'Feb,70', 'Mar,200', 'Jan,50'].join('\n')

const SLIDES = [
  { id: 'open', layout: 'title', title: 'Sales review', sub: 'This spring' },
  { id: 'chart', layout: 'chart', title: 'By month', chart: { table: 'sales.csv', x: 'Month', y: 'Sales', type: 'bar' } },
  { id: 'next', layout: 'bullets', title: 'Next', body: ['Call Mei'] }
]

type Docs = { otty: { listDocs(): Promise<{ id: string }[]>; getDoc(id: string): Promise<{ body: string }> } }
const bodyOf = (panel: Page) =>
  panel.evaluate(async () => {
    const api = (window as unknown as Docs).otty
    const [doc] = await api.listDocs()
    return (await api.getDoc(doc.id)).body
  })
const titles = async (panel: Page) => (JSON.parse(await bodyOf(panel)) as { slides: { title: string }[] }).slides.map((s) => s.title)

/** Asks for slides of an attached table and opens them from their card. */
async function makeDeck(otty: Otty, world: World): Promise<Page> {
  world.reply(turn('slides of these sales'), { calls: [{ name: 'edit_document', args: { kind: 'slides', title: 'Sales review', content: JSON.stringify({ slides: SLIDES }), note: 'made' } }] }, { say: 'Your slides are ready.' })
  world.backgroundReply = 'Sales'
  const panel = await otty.openPanel()
  const path = join(otty.home, 'sales.csv')
  writeFileSync(path, SALES)
  await otty.control((c, p) => c.nextOpen(p), [path])
  await panel.getByRole('button', { name: 'Attach files' }).click()
  await expect(panel.getByRole('button', { name: /^Summarize/ })).toBeVisible()
  await otty.ask(panel, 'Make slides of these sales')
  await panel.locator('.doc-ref').getByRole('button', { name: 'Open' }).click()
  await expect(panel.locator('.deck-thumb')).toHaveCount(3)
  return panel
}

const thumb = (panel: Page, title: string) => panel.locator('.deck-thumb').getByRole('button', { name: new RegExp(title) })

test('a deck made from a table is edited and reordered, and stays that way', { tag: ['@step-1101'] }, async ({ otty, world }) => {
  let panel = await makeDeck(otty, world)
  await thumb(panel, 'Next').click()
  const title = panel.locator('.deck-slide').getByRole('textbox', { name: 'Title', exact: true })
  await title.click()
  await title.press('Meta+ArrowRight')
  await title.pressSequentially(' steps')
  // Narrow windows show one slide at a time.
  const all = panel.getByRole('button', { name: 'All slides' })
  if (await all.count()) await all.click()
  await thumb(panel, 'Next steps').press('Alt+ArrowUp')
  await expect.poll(() => titles(panel)).toEqual(['Sales review', 'Next steps', 'By month'])
  await otty.relaunch()
  panel = await otty.openPanel()
  await expect.poll(() => titles(panel)).toEqual(['Sales review', 'Next steps', 'By month'])
  // Its stone in the Pouch is its first slide.
  await otty.go(panel, 'Pouch')
  await expect(panel.locator('.stone .oslide')).toContainText('Sales review')
})

test('a deck saved as PowerPoint reads back with the table’s numbers', { tag: ['@step-1102'] }, async ({ otty, world }) => {
  const panel = await makeDeck(otty, world)
  const path = join(otty.home, 'Sales.pptx')
  await otty.control((c, p) => c.nextSave(p), path)
  await panel.getByRole('button', { name: 'Share out' }).click()
  await panel.getByRole('menuitem', { name: 'Save as PowerPoint' }).click()
  await expect(panel.locator('.doc-saved')).toContainText('Saved')
  const slides = readPptx(readFileSync(path))
  expect(slides.map((s) => s.title)).toEqual(['Sales review', 'By month', 'Next'])
  const chart = slides[1].body.join('\n')
  for (const row of ['| Mar | 200 |', '| Jan | 150 |', '| Feb | 70 |']) expect(chart).toContain(row)
})

test('Otty’s changes to a deck are kept or left slide by slide', { tag: ['@step-1103'] }, async ({ otty, world }) => {
  const panel = await makeDeck(otty, world)
  const deck = JSON.parse(await bodyOf(panel)) as { slides: { id: string; title: string }[] }
  const changed = { ...deck, slides: deck.slides.map((s) => (s.title === 'By month' ? s : { ...s, title: `${s.title}, shorter` })) }
  const id = await panel.evaluate(async () => (await (window as unknown as Docs).otty.listDocs())[0].id)
  world.reply(turn('tighten the headings'), { calls: [{ name: 'edit_document', args: { kind: 'slides', id, content: JSON.stringify(changed), note: 'tightened' } }] }, { say: 'Done.' })
  await otty.ask(panel, 'Please tighten the headings')
  await expect(panel.locator('.doc-bar')).toContainText('2 changes · tightened')
  await expect(panel.locator('.deck-thumb--changed')).toHaveCount(2)
  for (const [title, button] of [
    ['Sales review', 'Keep this change'],
    ['Next', 'Leave it as it was']
  ]) {
    await thumb(panel, title).click()
    await panel.getByRole('button', { name: button }).click()
    const all = panel.getByRole('button', { name: 'All slides' })
    if (await all.count()) await all.click()
  }
  await expect(panel.locator('.doc-bar')).toHaveCount(0)
  await expect.poll(() => titles(panel)).toEqual(['Sales review, shorter', 'By month', 'Next'])
})
