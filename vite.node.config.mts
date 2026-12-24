import { resolve } from 'path'
import { defineConfig } from 'vite'
import { headlessCore } from './electron.vite.config'
import pkg from './package.json'

// D-90: `npm run build:node`, the brain for plain Node (`src/node`). Never shipped.
export default defineConfig({
  plugins: [headlessCore],
  // As the app's main build: only `dependencies` stay outside the bundle.
  ssr: { noExternal: true, external: Object.keys(pkg.dependencies) },
  build: {
    ssr: resolve(import.meta.dirname, 'src/node/index.ts'),
    outDir: 'out-node',
    target: 'node22',
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'otty.js' } }
  }
})
