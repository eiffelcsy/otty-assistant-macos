// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { cleanPageCss, fitPage, pageDocument, parsePage } from '../../../../shared/page'
import { sanitizePage } from '../pageSanitize'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const U = 'http://evil.test/x'

const HOSTILE = [
  `<script>fetch('${U}')</script>`,
  `<script src="${U}"></script>`,
  `<SCRIPT >alert(1)</SCRIPT >`,
  `<img src="${U}">`,
  `<img src="//evil.test/x">`,
  `<img src="file:///etc/passwd">`,
  `<img src=x onerror="fetch('${U}')">`,
  `<img src="${PNG}" onload="alert(1)">`,
  `<img srcset="${U} 1x" src="${PNG}">`,
  `<img src="data:image/svg+xml;base64,PHN2Zz4=">`,
  `<img src="data:text/html,<script>1</script>">`,
  `<iframe src="${U}"></iframe>`,
  `<iframe srcdoc="<script>1</script>"></iframe>`,
  `<object data="${U}"></object>`,
  `<embed src="${U}">`,
  `<form action="${U}"><input name="a"><button formaction="${U}">go</button></form>`,
  `<a href="${U}">hi</a>`,
  `<a href="javascript:alert(1)">hi</a>`,
  `<a href="jav&#x09;ascript:alert(1)">hi</a>`,
  `<a href="&#106;avascript:alert(1)">hi</a>`,
  `<a ping="${U}" href="#x">hi</a>`,
  `<area href="${U}">`,
  `<map name=m><area href="${U}"></map><img usemap="#m" src="${PNG}">`,
  `<meta http-equiv="refresh" content="0;url=${U}">`,
  `<base href="${U}">`,
  `<link rel="stylesheet" href="${U}">`,
  `<link rel="preload" href="${U}" as="image">`,
  `<div onclick="alert(1)">x</div>`,
  `<body onload="alert(1)">x</body>`,
  `<details open ontoggle="alert(1)">x</details>`,
  `<video src="${U}" autoplay></video>`,
  `<video poster="${U}"></video>`,
  `<audio src="${U}"></audio>`,
  `<source srcset="${U}">`,
  `<picture><source srcset="${U}"><img src="${PNG}"></picture>`,
  `<track src="${U}">`,
  `<table background="${U}"><tr><td>x</td></tr></table>`,
  `<style>@import "${U}";</style>`,
  `<style>@import url(${U});</style>`,
  `<style>@\\69mport "${U}";</style>`,
  `<style>body{background:url(${U})}</style>`,
  `<style>body{background:URL( '${U}' )}</style>`,
  `<style>body{background:u\\72l(${U})}</style>`,
  `<style>body{background:\\75\\72\\6c(${U})}</style>`,
  `<style>body{background:ur/**/l(${U})}</style>`,
  `<style>body{background:image-set("${U}" 1x)}</style>`,
  `<style>body{background:-webkit-image-set("${U}" 1x)}</style>`,
  `<style>body{background:image("${U}")}</style>`,
  `<style>body{background:cross-fade("${U}", "${U}", 50%)}</style>`,
  `<style>@font-face{font-family:a;src:url(${U})}</style>`,
  `<style>input[value^="a"]{background:url(${U}a)}</style>`,
  `<style>a{behavior:url(${U});-moz-binding:url(${U});width:expression(alert(1))}</style>`,
  `<style>x{}</style><style></style><script>1</script>`,
  `<style></style></style><img src="${U}">`,
  `<style>a::after{content:"</style><img src=${U}>"}</style>`,
  `<style>a::after{content:"\\3c /style>\\3c script>1\\3c /script>"}</style>`,
  `<style>\\3c /style><img src=${U}></style>`,
  `<div style="background:url(${U})">x</div>`,
  `<div style="background:&#117;rl(${U})">x</div>`,
  `<div style="background:u\\rl(${U})">x</div>`,
  `<div style="list-style-image:url('${U}')">x</div>`,
  `<div style="cursor:url(${U}),auto">x</div>`,
  `<div style="border-image-source:url(${U})">x</div>`,
  `<svg><rect fill="url(${U})"/></svg>`,
  `<svg><rect filter="url(${U}#f)"/></svg>`,
  `<svg><image href="${U}"/></svg>`,
  `<svg><image xlink:href="${U}"/></svg>`,
  `<svg><feImage href="${U}"/></svg>`,
  `<svg><use href="${U}#a"/></svg>`,
  `<svg><use href="data:image/svg+xml,<svg id=a onload=alert(1)>#a"/></svg>`,
  `<svg onload="alert(1)"></svg>`,
  `<svg><a href="${U}"><text>x</text></a></svg>`,
  `<svg><animate attributeName="href" to="${U}" onbegin="alert(1)"/></svg>`,
  `<svg><set attributeName="onclick" to="alert(1)"/></svg>`,
  `<svg><foreignObject><iframe src="${U}"></iframe></foreignObject></svg>`,
  `<svg><style>@import "${U}";rect{fill:url(${U})}</style><rect/></svg>`,
  `<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>`,
  `<math><mi xlink:href="${U}">x</mi></math>`,
  `<svg></p><style><a title="</style><img src=x onerror=alert(1)>">`,
  `<noscript><p title="</noscript><img src=x onerror=alert(1)>">`,
  `<template><script>1</script><img src="${U}"></template>`,
  `<!--><img src="${U}">-->`,
  `<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>`,
  `<textarea></textarea><xmp></xmp><plaintext><img src="${U}">`,
  `<portal src="${U}"></portal>`,
  `<html manifest="${U}"><body background="${U}">x</body></html>`
]

/** What a browser would make of the output: nothing active, and no address but a picture carried in the page. */
function faults(out: string): string[] {
  const found: string[] = []
  const doc = new DOMParser().parseFromString(pageDocument(out, 'a4'), 'text/html')
  const body = doc.body
  const banned = 'script, iframe, object, embed, form, input, button, textarea, select, meta, base, link, video, audio, source, track, picture, image, feimage, foreignobject, animate, set, template, noscript, portal, area, map'
  for (const el of body.querySelectorAll(banned)) found.push(`element ${el.nodeName}`)
  for (const el of body.querySelectorAll('*')) {
    for (const a of el.attributes) {
      const name = a.name.toLowerCase()
      if (name.startsWith('on')) found.push(`handler ${name}`)
      if (['srcset', 'background', 'poster', 'ping', 'action', 'formaction', 'data', 'srcdoc', 'usemap'].includes(name)) found.push(`attribute ${name}`)
      if (name === 'src' && !/^data:image\/(png|jpeg|webp);base64,/i.test(a.value)) found.push(`src ${a.value}`)
      if (name.endsWith('href') && !a.value.startsWith('#')) found.push(`href ${a.value}`)
      if (name !== 'alt' && name !== 'class') found.push(...cssFaults(a.value))
    }
    if (el.nodeName.toLowerCase() === 'style') found.push(...cssFaults(el.textContent ?? ''))
  }
  return found
}

function cssFaults(css: string): string[] {
  const found: string[] = []
  if (/(?<!x-)url\s*\(\s*["']?(?!data:image\/|#)/i.test(css)) found.push(`url in ${css}`)
  if (/@import|@font-face|(?<!x-)image-set\(|[\\<]|(?<!x-)expression\(/i.test(css)) found.push(`css ${css}`)
  return found
}

describe('a hostile page', () => {
  it('has a long table of attacks', () => expect(HOSTILE.length).toBeGreaterThanOrEqual(60))

  it.each(HOSTILE)('can’t run, load or send: %s', (attack) => {
    const out = sanitizePage(`<div class="poster">${attack}</div>`)
    expect(faults(out)).toEqual([])
    // Cleaning it again changes nothing, so a second parse can't wake anything up.
    expect(faults(sanitizePage(out))).toEqual([])
  })
})

describe('a good page', () => {
  it('keeps layout, style, drawings and pictures', () => {
    const out = sanitizePage(
      `<style>.a{color:var(--accent);background:url(${PNG})}</style><div class="poster pal-sea" style="gap:var(--s3)"><h1>海</h1><img src="${PNG}" alt="Otter"><svg viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="10" height="10"/></svg><a href="http://example.com">more</a></div>`
    )
    expect(out).toContain('<style>')
    expect(out).toContain(`url(${PNG})`)
    expect(out).toContain('<h1>海</h1>')
    expect(out).toContain('url(#g)')
    expect(out).toContain('<a class="page-link">more</a>')
  })

  it('reads the size from the first line', () => {
    expect(parsePage('size=story\n<p>x</p>')).toEqual({ size: 'story', html: '<p>x</p>' })
    expect(parsePage('<!-- size=slide -->\n<p>x</p>').size).toBe('slide')
    expect(parsePage('size=huge\n<p>x</p>').size).toBe('a4')
    expect(parsePage('<p>x</p>')).toEqual({ size: 'a4', html: '<p>x</p>' })
  })

  it('fits a page that runs long', () => {
    expect(fitPage(900, 'a4')).toEqual({ zoom: 1, height: 1123 })
    expect(fitPage(1300, 'a4').zoom).toBeCloseTo(0.864, 2)
    expect(fitPage(3000, 'a4')).toEqual({ zoom: 1, height: 3000 })
    expect(fitPage(9000, 'story')).toEqual({ zoom: 0.5, height: 1920 })
  })

  it('leaves ordinary CSS alone', () => expect(cleanPageCss('h1{font-size:2em;content:"\\201C"}')).toBe('h1{font-size:2em;content:"“"}'))
})
