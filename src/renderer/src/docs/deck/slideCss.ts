/**
 * How a slide looks, at 1280×720. A string, because the PDF and Present pages are on their own, without the app's
 * styles. The colours come from the deck's theme (`SlideFace` sets them), never the app's light or dark.
 */
export const SLIDE_CSS = `
.oslide{position:relative;width:1280px;height:720px;overflow:hidden;background:linear-gradient(160deg,var(--os-bg),var(--os-bg2));color:var(--os-text);font-family:'Avenir Next',Arial,'PingFang HK',sans-serif;text-align:left;font-weight:400;letter-spacing:normal;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.oslide *{box-sizing:border-box;margin:0;padding:0}
.oslide__box{position:absolute;overflow:hidden;overflow-wrap:anywhere}
.oslide__title{color:var(--os-heading);font-weight:700}
.oslide__sub{color:var(--os-muted)}
.oslide--title .oslide__title,.oslide--section .oslide__title{display:flex;flex-direction:column;justify-content:flex-end}
.oslide--section::before,.oslide--title::before{content:'';position:absolute;left:64px;top:152px;width:72px;height:8px;border-radius:4px;background:var(--os-accent)}
.oslide--section::before{top:200px}
.oslide--quote::before{content:'\\201C';position:absolute;left:48px;top:40px;font:200px/1 Georgia,serif;color:var(--os-accent)}
.oslide--quote .oslide__sub::before{content:'';display:block;width:48px;height:4px;margin-bottom:16px;background:var(--os-accent)}
.oslide__line{position:relative;margin-bottom:8px}
.oslide__list .oslide__line{padding-left:32px}
.oslide__list .oslide__line::before{content:'';position:absolute;left:4px;top:calc(.5lh - 5px);width:10px;height:10px;border-radius:50%;background:var(--os-accent)}
.oslide__list .oslide__line--in{padding-left:64px}
.oslide__list .oslide__line--in::before{left:40px;width:8px;height:8px;opacity:.6}
.oslide__words{white-space:pre-wrap;outline:none;min-height:1lh}
.oslide__words strong{color:var(--os-heading)}
.oslide__words code{font-family:ui-monospace,Menlo,monospace;font-size:.9em}
.oslide__words--edit:empty::before{content:attr(data-prompt);opacity:.45}
.oslide__words--edit:focus-visible{box-shadow:0 0 0 3px var(--os-accent);border-radius:6px}
.oslide ins{text-decoration:none;background:color-mix(in srgb,var(--os-accent) 28%,transparent);border-radius:4px}
.oslide del{opacity:.6;text-decoration:line-through}
.oslide del+ins{margin-left:.25em}
.oslide__chart{display:block;font-size:18px;fill:var(--os-text)}
.oslide__axis{stroke:var(--os-line);stroke-width:2}
.oslide__table{width:100%;border-collapse:collapse;table-layout:fixed}
.oslide__table th,.oslide__table td{padding:5px 12px;border-bottom:2px solid var(--os-line);text-align:left;vertical-align:top}
.oslide__table th{color:var(--os-heading);border-bottom-color:var(--os-accent)}
.oslide__picture{display:block;width:100%;height:100%;object-fit:contain}
.oslide__empty{display:flex;align-items:center;justify-content:center;height:100%;border:2px dashed var(--os-line);border-radius:18px;color:var(--os-muted);font-size:22px}
`
