import { defineConfig } from 'vitest/config'

// `node tools/head-to-head/run.mjs`. Vitest runs it, as it does the eval, to mock the settings and the Mac.
export default defineConfig({ test: { include: ['tools/head-to-head/run.run.ts'], testTimeout: 60 * 60_000 } })
