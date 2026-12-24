import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { contentSecurityPolicy } from './csp.config'

/** D-90: the brain runs without a Mac, so `electron` (or the shell) inside `src/core` fails the build. */
export const headlessCore = {
  name: 'otty-headless-core',
  enforce: 'pre' as const,
  resolveId(source: string, importer?: string) {
    if (importer?.includes('/src/core/') && (source === 'electron' || /(^|\/)\.\.\/main\//.test(source))) throw new Error(`${importer} imports ${source}. The brain (src/core) can't.`)
    return null
  }
}

export default defineConfig({
  main: {
    plugins: [headlessCore],
    build: {
      outDir: 'out/main',
      // The brain is a process of its own (D-90, brain.js). The file reader runs in its own utility process (src/main/files/index.ts forks fileWorker.js), and so does the
      // sandbox (D-119, src/main/sandboxOnMac.ts), the only place QuickJS is bundled.
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts'), brain: resolve(__dirname, 'src/main/brainProcess.ts'), fileWorker: resolve(__dirname, 'src/core/files/worker.ts'), sandboxWorker: resolve(__dirname, 'src/core/sandbox/worker.ts') }
      }
    }
  },
  preload: {
    build: { outDir: 'out/preload' }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    // Otty's rig and Rive's runtime (D-95), imported as bytes.
    assetsInclude: ['**/*.riv', '**/*.wasm'],
    build: {
      outDir: resolve(__dirname, 'out/renderer'),
      rollupOptions: { input: resolve(__dirname, 'src/renderer/index.html') }
    },
    plugins: [react(), contentSecurityPolicy]
  }
})
