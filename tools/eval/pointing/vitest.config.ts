import { defineConfig } from 'vitest/config'

// Calls a real model, so it's apart from `npm test`.
export default defineConfig({ test: { include: ['tools/eval/pointing/pointing.run.ts'], testTimeout: 10 * 60_000 } })
