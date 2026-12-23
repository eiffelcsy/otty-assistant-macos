// Otty's side of the head to head: every task that needs no screen, once. Spends real money (OTTY_EVAL_KEY).
//   node tools/head-to-head/run.mjs            OTTY_H2H_IDS=write-1,week-2 for some
import { spawnSync } from 'node:child_process'

if (!process.env.OTTY_EVAL_KEY) {
  console.error('Set OTTY_EVAL_KEY first. It is never written down.')
  process.exit(1)
}
const run = spawnSync('npx', ['vitest', 'run', '--config', 'tools/head-to-head/vitest.config.ts'], { stdio: 'inherit' })
process.exit(run.status ?? 1)
