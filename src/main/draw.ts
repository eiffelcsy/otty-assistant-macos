import { t } from '../shared/i18n'
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, nativeImage, screen, session } from 'electron'
import { writeFile } from 'fs/promises'
import { join } from 'path'
import type { DrawingExport, DrawingResult, DrawingView } from '../shared/types'
import { SLIDE_H, SLIDE_W } from '../shared/slides'
import { fitPage, MAX_PAGE_HTML, PAGE_SIZES, pageDocument, type PageSize } from '../shared/page'
import { isPng, withPngText } from '../core/images/png'

// Drawings leave the chat in three ways: a bigger view, Copy as picture, and Save as PNG or PDF (D-30).
// Pictures and PDFs are made here, in a hidden window that can't run scripts or reach the network, so the same
// drawing always comes out the same, and nothing a model wrote can do anything on the way.

/** A diagram is never drawn bigger than this, in points. */
const MAX_SIDE = 4000
/** A deck's HTML, all slides with their diagrams as pictures. */
const MAX_HTML = 20 * 1024 * 1024
const RASTER = /^data:image\/(png|jpeg|webp);base64,/

/** A session of its own, where every request that isn't a `data:` address is cancelled. */
function exportSession(): Electron.Session {
  const s = session.fromPartition('otty-export')
  if (!(s as { ottyLocked?: boolean }).ottyLocked) {
    s.webRequest.onBeforeRequest((details, done) => done({ cancel: !details.url.startsWith('data:') }))
    s.setPermissionRequestHandler((_wc, _p, done) => done(false))
    ;(s as { ottyLocked?: boolean }).ottyLocked = true
  }
  return s
}

const PAGE_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`

/** One picture, at its own size, on the given background. */
function pictureHtml(d: Extract<DrawingExport, { kind: 'picture' }>, w: number, h: number): string {
  return `<!doctype html><html><head><meta charset="utf-8">${PAGE_CSP}<style>@page{size:${w}px ${h}px;margin:0}*{margin:0;padding:0}html,body{width:${w}px;height:${h}px;overflow:hidden;background:${cssColor(d.background)};-webkit-print-color-adjust:exact}img{display:block;width:${w}px;height:${h}px}</style></head><body><img src="${d.svg.replace(/"/g, '&quot;')}"></body></html>`
}

/** Only a plain colour from the renderer's tokens, never anything that could carry a url(). */
function cssColor(c: string): string {
  return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(c.trim()) ? c.trim() : '#ffffff'
}

function size(d: Extract<DrawingExport, { kind: 'picture' }>): { w: number; h: number } {
  const scale = Math.min(1, MAX_SIDE / Math.max(d.width, d.height, 1))
  return { w: Math.max(1, Math.round(d.width * scale)), h: Math.max(1, Math.round(d.height * scale)) }
}

/** Checks what the renderer sent: a drawing is SVG as a data address, or a deck's HTML. Anything else is refused. */
export function validExport(d: unknown): DrawingExport | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  const name = typeof x.name === 'string' ? x.name.replace(/[/\\:]/g, ' ').slice(0, 80).trim() || t('Otty drawing') : t('Otty drawing')
  if (x.kind === 'picture') {
    if (typeof x.svg !== 'string' || !x.svg.startsWith('data:image/svg+xml') || x.svg.length > MAX_HTML) return null
    const width = Number(x.width)
    const height = Number(x.height)
    if (!(width > 0 && height > 0)) return null
    return { kind: 'picture', svg: x.svg, width, height, background: typeof x.background === 'string' ? x.background : '#ffffff', name }
  }
  if (x.kind === 'page') {
    if (typeof x.html !== 'string' || x.html.length > MAX_PAGE_HTML || typeof x.size !== 'string' || !Object.hasOwn(PAGE_SIZES, x.size)) return null
    return { kind: 'page', html: x.html, size: x.size as PageSize, name }
  }
  if (x.kind === 'image') {
    if (typeof x.src !== 'string' || x.src.length > MAX_HTML || !RASTER.test(x.src)) return null
    return { kind: 'image', src: x.src, by: typeof x.by === 'string' ? x.by.slice(0, 120) : '', name }
  }
  if (x.kind === 'slides' || x.kind === 'doc') {
    if (typeof x.html !== 'string' || x.html.length > MAX_HTML) return null
    return { kind: x.kind, html: x.html, name }
  }
  return null
}

/** A doc on A4 pages (D-87): the window's HTML in plain print type. Printed with no scripts and nothing fetched. */
const docPage = (html: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:18mm 20mm}body{font:11pt/1.55 -apple-system,"Helvetica Neue","PingFang HK",sans-serif;color:#221f20}h1{font-size:20pt;line-height:1.25;margin:0 0 10pt}h2{font-size:14pt;margin:16pt 0 6pt}h3{font-size:12pt;margin:12pt 0 4pt}p,ul,ol,table{margin:0 0 8pt}a{color:#2f5d3a;text-decoration:none}table{border-collapse:collapse}td,th{border:0.5pt solid #ccc;padding:3pt 6pt}pre{font-size:9.5pt;white-space:pre-wrap}img{max-width:100%}img:not([src^="data:"]){display:none}button{all:unset}</style></head><body>${html}</body></html>`

async function render<T>(html: string, w: number, h: number, work: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const win = new BrowserWindow({
    show: false,
    width: w,
    height: h,
    useContentSize: true,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, session: exportSession(), spellcheck: false }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    return await work(win)
  } finally {
    win.destroy()
  }
}

/** D-109: a document's HTML as A4 pages, for a PDF saved into a folder. */
export const pdfOf = (html: string): Promise<Buffer> => render(docPage(html), 794, 1123, (win) => win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true }))

/** A sharp picture: drawn at twice its size. */
export async function png(d: Extract<DrawingExport, { kind: 'picture' }>): Promise<Buffer> {
  const { w, h } = size(d)
  return render(pictureHtml(d, w * 2, h * 2), w * 2, h * 2, async (win) => {
    const shot = await win.webContents.capturePage()
    return shot.resize({ width: w * 2, height: h * 2, quality: 'best' }).toPNG()
  })
}

/**
 * A page (D-120), laid out at its own size and, if it runs long, shrunk or let grow (`fitPage`). The page's HTML goes
 * in through the DevTools protocol, because a `data:` address stops at 2 MB and a page can carry pictures.
 */
async function layOutPage<T>(d: { html: string; size: PageSize }, work: (win: BrowserWindow, height: number, cdp: Electron.Debugger) => Promise<T>): Promise<T> {
  const { w, h } = PAGE_SIZES[d.size]
  return render('<!doctype html>', w, h, async (win) => {
    const cdp = win.webContents.debugger
    cdp.attach('1.3')
    await cdp.sendCommand('Page.enable')
    await cdp.sendCommand('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false })
    const { frameTree } = await cdp.sendCommand('Page.getFrameTree')
    const set = (zoom: number) => cdp.sendCommand('Page.setDocumentContent', { frameId: frameTree.frame.id, html: pageDocument(d.html, d.size, zoom) })
    await set(1)
    const fit = fitPage((await cdp.sendCommand('Page.getLayoutMetrics')).cssContentSize.height, d.size)
    if (fit.zoom !== 1) await set(fit.zoom)
    return work(win, fit.height, cdp)
  })
}

async function pagePng(d: { html: string; size: PageSize }): Promise<{ bytes: Buffer; width: number; height: number }> {
  const { w } = PAGE_SIZES[d.size]
  return layOutPage(d, async (_win, height, cdp) => {
    const shot = await cdp.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height, scale: 1 } })
    return { bytes: Buffer.from(shot.data, 'base64'), width: w, height }
  })
}

/** The card's picture of a page. Null when it couldn't be drawn. */
export async function drawPage(html: string, size: PageSize): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const { bytes, width, height } = await pagePng({ html, size })
    return { dataUrl: `data:image/png;base64,${bytes.toString('base64')}`, width, height }
  } catch (err) {
    console.error('Could not draw a page', err)
    return null
  }
}

/** A made picture as a PNG that says where it came from. */
function stamped(d: { src: string; by: string }): Buffer {
  const raw = Buffer.from(d.src.slice(d.src.indexOf(',') + 1), 'base64')
  const bytes = isPng(raw) ? raw : nativeImage.createFromBuffer(raw).toPNG()
  return withPngText(bytes, { Software: 'Otty', Source: d.by })
}

async function pdf(d: Exclude<DrawingExport, { kind: 'image' }>): Promise<Buffer> {
  if (d.kind === 'page') return layOutPage(d, (win) => win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }))
  if (d.kind === 'picture') {
    const { w, h } = size(d)
    return render(pictureHtml(d, w, h), w, h, (win) => win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }))
  }
  if (d.kind === 'doc') return render(docPage(d.html), 794, 1123, (win) => win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true }))
  return render(d.html, SLIDE_W, SLIDE_H, (win) => win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }))
}

/** A drawing as a file's bytes, for dragging a kept thing out (D-121). Null for what has none. */
export async function drawingBytes(raw: unknown, as: 'png' | 'pdf'): Promise<Buffer | null> {
  const d = validExport(raw)
  if (!d) return null
  if (as === 'pdf') return d.kind === 'image' ? null : pdf(d)
  if (d.kind === 'picture') return png(d)
  if (d.kind === 'page') return (await pagePng(d)).bytes
  return d.kind === 'image' ? stamped(d) : null
}

/** Copy as picture, or Save as PNG or PDF through the Mac's own save dialog (the user's click is the confirm). */
export async function exportDrawing(raw: unknown, how: 'copy' | 'png' | 'pdf', parent: BrowserWindow | null, saved?: (path: string) => void): Promise<DrawingResult> {
  const d = validExport(raw)
  if (!d) return 'failed'
  const picture = async () => (await drawingBytes(d, 'png'))!
  const hasPicture = d.kind === 'picture' || d.kind === 'page' || d.kind === 'image'
  try {
    if (how === 'copy') {
      if (!hasPicture) return 'failed'
      const bytes = await picture()
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(bytes)], { type: 'image/png' }) })])
      return 'copied'
    }
    if (how === 'png' ? !hasPicture : d.kind === 'image') return 'failed'
    const ext = how === 'png' ? 'png' : 'pdf'
    const options: Electron.SaveDialogOptions = {
      title: how === 'png' ? t('Save picture') : t('Save as PDF'),
      defaultPath: join(app.getPath('downloads'), `${d.name}.${ext}`),
      filters: [{ name: how === 'png' ? t('PNG picture') : 'PDF', extensions: [ext] }]
    }
    const { canceled, filePath } = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (canceled || !filePath) return 'cancelled'
    const bytes = how === 'png' ? await picture() : await pdf(d as Exclude<DrawingExport, { kind: 'image' }>)
    await writeFile(filePath, bytes)
    saved?.(filePath)
    return 'saved'
  } catch (err) {
    console.error('Drawing export failed', err)
    return 'failed'
  }
}

// --- The bigger view: one window for Show big and Present.

let viewer: BrowserWindow | null = null
let shown: DrawingView | null = null

export function validView(v: unknown): DrawingView | null {
  if (!v || typeof v !== 'object') return null
  const x = v as Record<string, unknown>
  if (x.kind === 'picture' && typeof x.dataUrl === 'string' && x.dataUrl.startsWith('data:image/svg+xml')) {
    return { kind: 'picture', dataUrl: x.dataUrl, width: Number(x.width) || 800, height: Number(x.height) || 600 }
  }
  if (x.kind === 'picture' && typeof x.dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(x.dataUrl)) {
    return { kind: 'picture', dataUrl: x.dataUrl, width: Number(x.width) || 800, height: Number(x.height) || 600, ...(x.made === true ? { made: true } : { screenshot: true }) }
  }
  if (x.kind === 'slides' && Array.isArray(x.pages) && x.pages.every((p) => typeof p === 'string')) {
    const notes = Array.isArray(x.notes) ? x.notes.map((n) => (Array.isArray(n) ? n.filter((s): s is string => typeof s === 'string') : [])) : []
    return { kind: 'slides', pages: x.pages as string[], notes, present: x.present === true }
  }
  if (x.kind === 'doc' && typeof x.text === 'string' && x.text.length <= MAX_HTML) {
    return { kind: 'doc', title: typeof x.title === 'string' ? x.title.slice(0, 80) : t('Report'), text: x.text }
  }
  return null
}

export function showDrawing(raw: unknown, load: (win: BrowserWindow) => void, webPreferences: Electron.WebPreferences): void {
  const v = validView(raw)
  if (!v) return
  shown = v
  viewer?.close()
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const wa = display.workArea
  const present = v.kind === 'slides' && v.present
  const win = new BrowserWindow({
    ...(present
      ? { x: display.bounds.x, y: display.bounds.y, width: display.bounds.width, height: display.bounds.height, simpleFullscreen: true }
      : { width: Math.round(wa.width * 0.8), height: Math.round(wa.height * 0.8), center: true }),
    title: v.kind === 'slides' ? t('Otty slides') : v.kind === 'doc' ? v.title : v.screenshot ? t('Otty snip') : v.made ? t('Otty picture') : t('Otty drawing'),
    backgroundColor: '#1f1c1d',
    show: false,
    webPreferences
  })
  viewer = win
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  load(win)
  win.once('ready-to-show', () => {
    if (present) win.setSimpleFullScreen(true)
    win.show()
    win.focus()
  })
  win.on('closed', () => {
    if (viewer !== win) return
    viewer = null
    shown = null
  })
}

export const viewerContent = (): DrawingView | null => shown
export const closeViewer = (): void => viewer?.close()
export const getViewer = (): BrowserWindow | null => viewer
