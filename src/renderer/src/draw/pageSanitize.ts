import DOMPurify from 'dompurify'
import { cleanPageCss } from '../../../shared/page'

// A ```page block's HTML, cut down to what a poster needs (D-120). It is drawn by main's hidden window, which runs no
// scripts and fetches nothing; this is the belt to those braces, and it's what a saved file is made from.

const TAGS = (
  'div span p h1 h2 h3 h4 h5 h6 ul ol li table thead tbody tfoot tr td th caption colgroup col br hr wbr strong em b i u s small sup sub mark ' +
  'blockquote q cite section article header footer main figure figcaption aside nav dl dt dd time abbr code pre address img a style ' +
  'svg g path rect circle ellipse line polyline polygon text tspan textPath defs linearGradient radialGradient stop clipPath mask pattern ' +
  'marker title desc use symbol filter feGaussianBlur feOffset feMerge feMergeNode feColorMatrix feBlend feFlood feComposite feDropShadow'
).split(' ')

const ATTRS = (
  'class id style src alt width height colspan rowspan span lang dir role x y x1 y1 x2 y2 cx cy r rx ry dx dy d points transform viewBox ' +
  'preserveAspectRatio xmlns fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-opacity ' +
  'opacity offset stop-color stop-opacity gradientUnits gradientTransform patternUnits patternTransform clip-path clipPathUnits mask filter ' +
  'marker-start marker-mid marker-end markerWidth markerHeight refX refY orient markerUnits text-anchor dominant-baseline font-family font-size ' +
  'font-weight font-style letter-spacing href xlink:href stdDeviation in in2 result mode type values flood-color flood-opacity operator'
).split(' ')

const PICTURE = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=\s]*$/i

let purify: ReturnType<typeof DOMPurify> | null = null

/** Its own instance: the SVG one (`sanitize.ts`) has hooks that would drop the pictures a page is allowed. */
function instance(): ReturnType<typeof DOMPurify> {
  if (purify) return purify
  purify = DOMPurify(window)
  purify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'style') node.textContent = cleanPageCss(node.textContent ?? '')
  })
  purify.addHook('uponSanitizeAttribute', (node, data) => {
    const name = data.attrName.toLowerCase()
    if (name === 'href' || name === 'xlink:href') {
      // A link loses its address and stays as underlined words; only a shape may point at another shape.
      if (node.nodeName.toLowerCase() === 'a' || !/^\s*#[\w-]*\s*$/.test(data.attrValue)) data.keepAttr = false
    } else if (name === 'src') {
      if (!PICTURE.test(data.attrValue.trim())) data.keepAttr = false
    } else if (name === 'style' || /url|\\|image/i.test(data.attrValue)) data.attrValue = cleanPageCss(data.attrValue)
  })
  purify.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeName.toLowerCase() === 'a') node.setAttribute('class', `page-link ${node.getAttribute('class') ?? ''}`.trim())
  })
  return purify
}

/** The page's safe HTML, or '' when nothing is left to draw. */
export function sanitizePage(html: string): string {
  const clean = instance().sanitize(html, {
    ALLOWED_TAGS: [...TAGS, '#text'],
    ALLOWED_ATTR: ATTRS,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    // So a <style> before the first element isn't dropped with the head.
    FORCE_BODY: true,
    WHOLE_DOCUMENT: false
  })
  return clean.trim()
}
