import type { Plugin } from 'vite'

// Built pages only reach their own files, so nothing in an answer can call out to another server.
// Build-only because Vite's dev server needs inline scripts and a socket.
export const CSP = [
  "default-src 'none'",
  // Otty's rig runs on Rive's WebAssembly, compiled from bytes in our own bundle (D-95); nothing is fetched.
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  // blob: is made only by our own scripts: Rive decodes the rig's embedded pictures through it (D-95).
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

export const contentSecurityPolicy: Plugin = {
  name: 'otty-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }
  ]
}
