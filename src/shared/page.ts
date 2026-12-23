// Posters and one-page explainers (D-120): the model writes HTML and CSS in a ```page fence. It is never put into the
// window: the renderer cleans it, and only main's hidden window (no scripts, no network) draws it.

export type PageSize = 'a4' | 'a4-landscape' | 'square' | 'story' | 'slide'

/** In CSS pixels at 96 to the inch, so A4 is real A4. */
export const PAGE_SIZES: Record<PageSize, { w: number; h: number }> = {
  a4: { w: 794, h: 1123 },
  'a4-landscape': { w: 1123, h: 794 },
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
  slide: { w: 1280, h: 720 }
}

/** A picture made earlier in the chat, named in a page as `pebble:<id>`. */
export const PEBBLE_REF = /pebble:([0-9a-f]{8}-[0-9a-f-]{27})/g

export const MAX_PAGE_CHARS = 60_000
/** Once the pictures it names are put in, a page can be this big. */
export const MAX_PAGE_HTML = 20 * 1024 * 1024

const asSize = (x: string | undefined): PageSize => (x && Object.hasOwn(PAGE_SIZES, x) ? (x as PageSize) : 'a4')

/** The first line may say `size=story`; the rest is the page. */
export function parsePage(code: string): { size: PageSize; html: string } {
  const head = code.match(/^\s*(?:<!--\s*)?size=([a-z0-9-]+)\s*(?:-->)?[ \t]*(?:\n|$)/i)
  return { size: asSize(head?.[1].toLowerCase()), html: head ? code.slice(head[0].length) : code }
}

/**
 * CSS with every way out removed. Escapes are read first, so `u\72l(` is seen as `url(`, and afterwards no `\` or `<`
 * is left, so nothing can spell a second escape or close the style block.
 */
export function cleanPageCss(css: string): string {
  return (
    css
      .replace(/\/\*[\s\S]*?(\*\/|$)/g, '')
      .replace(/\\(?:([0-9a-f]{1,6})[ \t\n]?|([\s\S]))/gi, (_, hex: string | undefined, ch: string) =>
        hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : ch
      )
      .replace(/[\\<]/g, '')
      .replace(/@(import|font-face|namespace|charset|document)/gi, '@x-$1')
      // Anything in url() but a picture carried in the text itself, or a shape in the same page.
      .replace(/url\s*\((?!\s*["']?(?:data:image\/(?:png|jpeg|webp);base64,|#))/gi, 'x-url(')
      .replace(/(?:-webkit-)?(image-set|cross-fade|paint|element|image|src)\s*\(/gi, 'x-$1(')
      .replace(/expression\s*\(/gi, 'x-expression(')
      .replace(/-moz-binding|behavior\s*:/gi, 'x-blocked:')
  )
}

/** The kit every page gets, so a poster looks good from a few class names. Fonts are all on the Mac already. */
const KIT = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--s1:8px;--s2:16px;--s3:24px;--s4:40px;--s5:64px;--bg:#fbf6ec;--ink:#2b2622;--accent:#c4562f;--soft:#eee3cf}
.pal-cream{--bg:#fbf6ec;--ink:#2b2622;--accent:#c4562f;--soft:#eee3cf}
.pal-sea{--bg:#eaf4f4;--ink:#10333a;--accent:#0f766e;--soft:#cfe6e4}
.pal-night{--bg:#141a2b;--ink:#f3efe6;--accent:#ffb454;--soft:#232c45}
.pal-berry{--bg:#fff1f4;--ink:#3b1424;--accent:#b0245a;--soft:#fbd5df}
.pal-forest{--bg:#f1f5ec;--ink:#1d2b1a;--accent:#3f6b2a;--soft:#dbe5cf}
.pal-mono{--bg:#ffffff;--ink:#111111;--accent:#111111;--soft:#ededed}
html,body{background:var(--bg);color:var(--ink);-webkit-print-color-adjust:exact;font:18px/1.45 "Avenir Next","PingFang HK",sans-serif}
.type-bold{font-family:"Avenir Next","PingFang HK",sans-serif}
.type-serif{font-family:ui-serif,"New York","Songti TC",serif}
.type-classic{font-family:"Songti TC",ui-serif,serif}
.type-classic p,.type-classic li{font-family:"PingFang HK",sans-serif}
.poster{display:grid;grid-template-rows:auto 1fr auto;gap:var(--s4);padding:var(--s5);min-height:var(--page-h);background:var(--bg);color:var(--ink)}
h1{font-size:4.2em;line-height:1.05;letter-spacing:-0.01em}
h2{font-size:1.9em;line-height:1.15;color:var(--accent)}
h3{font-size:1.3em;line-height:1.25}
.lede{font-size:1.5em;line-height:1.35}
.kicker{font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:var(--accent)}
.big{font-size:5em;font-weight:800;line-height:1;color:var(--accent)}
.row{display:flex;gap:var(--s3)}.row>*{flex:1;min-width:0}
.stack{display:flex;flex-direction:column;gap:var(--s2);justify-content:center}
.box{background:var(--soft);border-radius:var(--s2);padding:var(--s3)}
.foot{font-size:0.9em;opacity:0.75}
img,svg{max-width:100%}
ul,ol{padding-left:1.3em}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid var(--soft);padding:var(--s1) var(--s2);text-align:left}
a,.page-link{color:inherit;text-decoration:underline}
`

/** The whole document main's hidden window loads. `zoom` shrinks a page that runs a little long. */
export function pageDocument(html: string, size: PageSize, zoom = 1): string {
  const { w, h } = PAGE_SIZES[size]
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>@page{size:${w}px ${h}px;margin:0}:root{--page-w:${w}px;--page-h:${h / zoom}px}${KIT}html{zoom:${zoom}}</style></head><body>${html}</body></html>`
}

/**
 * How a page that came out `content` tall is fitted: shrunk when that keeps it at 80% or more. Longer than that, an A4
 * page runs on to more pages, and any other shape is shrunk as far as half, because it can't grow.
 */
export function fitPage(content: number, size: PageSize): { zoom: number; height: number } {
  const { h } = PAGE_SIZES[size]
  if (content <= h + 2) return { zoom: 1, height: h }
  const zoom = h / content
  if (zoom >= 0.8) return { zoom, height: h }
  return size.startsWith('a4') ? { zoom: 1, height: Math.min(Math.ceil(content), h * 6) } : { zoom: Math.max(0.5, zoom), height: h }
}
