// Draws six app-like windows with one control to find in each, into tools/eval/pointing/cases. They're stand-ins that
// check the kit works: they say nothing about any real app. `node tools/eval/pointing/draw.mjs`
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const out = join(import.meta.dirname, 'cases')
const page = (body, dark) => `<style>
  body{margin:0;width:900px;height:600px;font:13px -apple-system,sans-serif;background:${dark ? '#2b2b2b' : '#f4f4f4'};color:${dark ? '#ddd' : '#222'}}
  .bar{display:flex;gap:12px;align-items:center;height:40px;padding:0 12px;border-bottom:1px solid #8884}
  .side{position:absolute;top:41px;bottom:0;width:200px;border-right:1px solid #8884;padding:12px;line-height:28px}
  .main{position:absolute;top:41px;bottom:0;left:225px;right:0;padding:16px}
  button{font:inherit;padding:4px 12px;border:1px solid #8886;border-radius:6px;background:${dark ? '#444' : '#fff'};color:inherit}
</style>${body}`
const bar = (names, target) => `<div class="bar">${names.map((n) => `<button${n === target ? ' id="target"' : ''}>${n}</button>`).join('')}</div>`
const side = (names, target) => `<div class="side">${names.map((n) => `<div${n === target ? ' id="target"' : ''}>${n}</div>`).join('')}</div>`

const cases = [
  ['editor-toolbar', 'Export As', page(bar(['Open', 'Save', 'Export As', 'Share'], 'Export As') + side(['Layers', 'Background', 'Title']), true)],
  ['editor-layers', 'Background copy', page(bar(['Open', 'Save']) + side(['Layers', 'Title', 'Background copy', 'Background'], 'Background copy'), true)],
  ['sheet-toolbar', 'Wrap Text', page(bar(['Bold', 'Italic', 'Merge Cells', 'Wrap Text', 'Sum'], 'Wrap Text'), false)],
  ['video-export', 'Render', page(bar(['Import', 'Cut', 'Titles']) + '<div class="main" style="display:flex;align-items:flex-end;justify-content:flex-end"><button id="target">Render</button></div>', true)],
  ['settings-pane', 'Night Shift', page(bar(['Back']) + side(['General', 'Displays', 'Sound']) + '<div class="main"><h3>Displays</h3><button>Resolution</button> <button id="target">Night Shift</button></div>', false)],
  ['dialog', 'Replace', page(bar(['File', 'Edit']) + '<div class="main"><p>“Report.pdf” already exists.</p><button>Cancel</button> <button id="target">Replace</button></div>', false)]
]

const browser = await chromium.launch(process.env.CHROME ? { channel: 'chrome' } : {})
const tab = await browser.newPage({ viewport: { width: 900, height: 600 } })
for (const [name, label, html] of cases) {
  await tab.setContent(html)
  const b = await tab.locator('#target').boundingBox()
  await tab.screenshot({ path: join(out, `${name}.png`) })
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ png: `${name}.png`, label, box: { x: b.x / 900, y: b.y / 600, w: b.width / 900, h: b.height / 600 } }) + '\n')
}
await browser.close()
