import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { SCENES } from './scenes'

// ROADMAP 5.5 (D-125): in Chinese, no scene shows the app's own English, cuts words off or runs off the side.
// What a user or a model wrote, or what main would send, is sample data in mock.ts and stays as it is.

const unescaped = (s: string) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, '\n').replace(/\\(['"`\\])/g, '$1')
// A template's `${…}` splits it, and each part is allowed on its own.
const MOCK = unescaped(readFileSync(join(__dirname, '../mock.ts'), 'utf8')).replace(/\s+/g, ' ')
const PARTS = MOCK.split(/\$\{[^}]*\}|['"`]/).map((p) => p.trim()).filter((p) => /[A-Za-z]{2}/.test(p))

/** Names that are the same in both languages: brands, keys and formats. */
const NAMES = /\b(?:Otty|Mac|macOS|Google|Canvas|Notion|Apple|Gmail|Microsoft|Slack|DeepSeek|Claude|OpenAI|Anthropic|Keynote|PowerPoint|Excel|Word|PDF|PNG|CSV|English|Esc|Tab|Space|Enter|fx|Ctrl|Shift|Option|Command)\b|https?:\/\/\S+/g

/** What's left once the sample data and the names are taken away. */
const english = (found: string): string => {
  let left = found.replace(/\s+/g, ' ').trim()
  if (MOCK.includes(left)) return ''
  for (const part of PARTS.filter((p) => p.length > 3 && left.includes(p)).sort((a, b) => b.length - a.length)) left = left.split(part).join(' ')
  return /[A-Za-z]{2}/.test(left.replace(NAMES, '')) ? found : ''
}

for (const [view, scenes] of Object.entries(SCENES)) {
  for (const scene of scenes) {
    test(`${view} ${scene}: all in Chinese, nothing cut off or off the side`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(`/?view=${view}&scene=${scene}&ui=zh`)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(400)
      const found = await page.evaluate(() => {
        const root = document.getElementById('root')!
        const words: string[] = []
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        while (walk.nextNode()) {
          // Code, formulas and drawings' own source aren't words of the app's.
          if (!walk.currentNode.parentElement!.closest('style, script, code, pre, kbd, .katex')) words.push(walk.currentNode.textContent!.trim())
        }
        for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [data-title]'))
          for (const name of ['title', 'aria-label', 'placeholder', 'data-title']) words.push(el.getAttribute(name) ?? '')
        const shown = (el: Element) => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[aria-hidden="true"], [inert]')
        }
        const cut = [...root.querySelectorAll('*')].filter((el) => {
          const style = getComputedStyle(el)
          const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
          return own && shown(el) && el.clientWidth > 1 && style.overflowX !== 'visible' && !/auto|scroll/.test(style.overflowX) && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1
        })
        return {
          words: [...new Set(words.filter((w) => /[A-Za-z]{2}/.test(w)))],
          cut: [...new Set(cut.map((el) => `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}"> ${el.textContent?.slice(0, 60)}`))],
          sideways: root.scrollWidth - root.clientWidth
        }
      })
      expect.soft(found.words.map(english).filter(Boolean), 'English still showing').toEqual([])
      expect.soft(found.cut, 'words cut off').toEqual([])
      expect.soft(found.sideways, 'the window scrolls sideways').toBeLessThanOrEqual(0)
    })
  }
}
