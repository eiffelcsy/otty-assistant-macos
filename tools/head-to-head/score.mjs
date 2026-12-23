// `node tools/head-to-head/score.mjs tools/head-to-head/results/<date> ballot.json [more.json]`
// Win, tie or loss for Otty against the best of the others, per task by the ballots' majority, then per use case.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const [dir, ...files] = process.argv.slice(2)
if (!dir || !files.length) {
  console.error('Usage: node tools/head-to-head/score.mjs <results/date> <ballot.json>…')
  process.exit(1)
}
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const key = read(join(dir, 'key.json'))
const ballots = files.map(read)
const tasks = read(new URL('./tasks.json', import.meta.url))
// ROADMAP, "Head to head: the task set".
const should = (useCase) => (['Understand what’s on screen', 'Get through an app', 'Look after it for me'].includes(useCase) ? 'Win clearly' : 'Tie or win')

const rows = new Map()
for (const task of tasks) {
  const letters = key[task.id]
  if (!letters) continue
  const votes = ballots.flatMap((b) => {
    const ranked = Object.entries(b[task.id]?.ranks ?? {})
    const otty = ranked.find(([l]) => letters[l] === 'otty')?.[1]
    const others = ranked.filter(([l]) => letters[l] && letters[l] !== 'otty').map(([, r]) => r)
    return otty && others.length ? [Math.sign(Math.min(...others) - otty)] : []
  })
  if (!votes.length) continue
  const verdict = Math.sign(votes.reduce((a, b) => a + b, 0))
  const row = rows.get(task.useCase) ?? { win: 0, tie: 0, loss: 0, lost: [] }
  rows.set(task.useCase, row)
  row[verdict > 0 ? 'win' : verdict < 0 ? 'loss' : 'tie']++
  if (verdict < 0) row.lost.push(task.id)
}
console.log('use case | win | tie | loss | Otty should | lost')
for (const [useCase, r] of rows) console.log(`${useCase} | ${r.win} | ${r.tie} | ${r.loss} | ${should(useCase)} | ${r.lost.join(', ') || '-'}`)
