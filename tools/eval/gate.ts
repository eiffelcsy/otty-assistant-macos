// `node tools/eval/gate.ts <results.json> <baseline.json>`: did a set score below the committed baseline? Prints the
// issue's text and exits 2 when one did. Case ids and scores only, never an answer or a prompt.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

interface Run {
  model: string
  results: { id: string; set: string; pass: boolean }[]
}

const rate = (rs: Run['results']) => rs.filter((r) => r.pass).length / rs.length
const score = (rs: Run['results']) => `${rs.filter((r) => r.pass).length}/${rs.length}`

/** A set the baseline never ran has to pass completely. Null when nothing dropped. */
export function drop(now: Run, baseline: Run): string | null {
  const sets = [...new Set(now.results.map((r) => r.set))]
  const low = sets.flatMap((set) => {
    const mine = now.results.filter((r) => r.set === set)
    const before = baseline.results.filter((r) => r.set === set)
    if (rate(mine) >= (before.length ? rate(before) : 1)) return []
    const failed = [...new Set(mine.filter((r) => !r.pass).map((r) => r.id))]
    return [
      `**${set}**: ${score(mine)} now, ${before.length ? score(before) : 'no'} baseline`,
      ...failed.map((id) => `- \`${id}\`: ${score(mine.filter((r) => r.id === id))}`)
    ]
  })
  return low.length ? [`Model: ${now.model}`, '', ...low].join('\n') : null
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [now, baseline] = process.argv.slice(2).map((p) => JSON.parse(readFileSync(p, 'utf8')) as Run)
  const said = drop(now, baseline)
  if (said) {
    console.log(said)
    process.exitCode = 2
  }
}
