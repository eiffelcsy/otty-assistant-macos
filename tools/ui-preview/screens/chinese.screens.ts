import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { SCENES } from './scenes'

// ROADMAP 5.5 (D-125): in Chinese, no scene shows the app's own English, cuts words off or runs off the side.
// What a user or a model wrote, or what main would send, is sample data in mock.ts and stays as it is.

const unescaped = (s: string) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, '\n').replace(/\\(['"`\\])/g, '$1')
// A template's `${…}` splits it, and each part is allowed on its own.
// Markdown’s marks go too: a preview shows the words without them.
const MOCK = unescaped(readFileSync(join(__dirname, '../mock.ts'), 'utf8')).replace(/[#*]+/g, '').replace(/\s+/g, ' ')
const PARTS = MOCK.split(/\$\{[^}]*\}|['"`]/).map((p) => p.trim()).filter((p) => /[A-Za-z]{2}/.test(p))

/** Names that are the same in both languages: brands, keys, formats and another site’s button. */
const NAMES = /#(?:DIV\/0!|VALUE!|CIRC!|NAME\?|REF!)|\b(?:Otty|Mac|macOS|Google|Canvas|Notion|Apple|Gmail|Microsoft|Slack|Outlook|DeepSeek|Claude|OpenAI|Anthropic|Keynote|PowerPoint|Excel|Word|PDF|PNG|CSV|English|Escape|Esc|EN|MCP|API|AI|ChatGPT|Ollama|LM Studio|Wikipedia|DuckDuckGo|Gemini|Create new API key|hidden key|Tab|Space|Enter|fx|Ctrl|Shift|Option|Command|Control)\b|https?:\/\/\S+/g

/** Addresses, folders and paths, which are nobody’s words. */
const PLACES = /\b[\w@-]+(?:\.[\w-]+)+(?:\/[^\s，]*)?|\/[\w#/-]+|Documents › University › 2026/g

/** What the mock’s people wrote, wherever a Chinese line quotes it in pieces, and lines main sends that mock.ts keeps in English. */
const SAMPLES = ['upgrade', 'plan', 'trip', 'Best', 'passes', 'Tokyo', 'List issues', 'Delete issue', 'Noted', 'Opened', 'page 3 of about 6', 'reading 3 things at once', '14 pages', '(?:2 )?of 3 tools on', 'js', 'Mostly works in', 'and Safari', 'asks straight, still politely', 'gemini-nano-banana-3', '1 key hidden', 'possibly', 'please', 'Read it', 'Read your Safari window', 'Re: Picnic on Saturday', 'Example Mail']

/** What's left once the sample data and the names are taken away. */
const english = (found: string): string => {
  let left = found.replace(/\s+/g, ' ').trim()
  if (MOCK.includes(left)) return ''
  // Names go first, so no part of the mock can cut one in two.
  left = left.replace(NAMES, ' ')
  // A chart read out as “label value” pairs, with the mock’s own labels.
  if (/^\w+ \d+(, \w+ \d+)+$/.test(left) && left.split(', ').every((pair) => MOCK.includes(`'${pair.split(' ')[0]}'`))) return ''
  // Sample words inside a Chinese sentence (“閱讀 {title}”): each run between the Chinese is looked up whole first.
  // Only long runs, so one of the app’s own short words isn’t let off for turning up somewhere in the mock.
  left = left
    .split(/[\u3000-\u9fff\uff00-\uffef“”「」·]+/)
    .map((run) => run.trim())
    .filter((run) => !(run.length >= 8 && run.includes(' ') && MOCK.includes(run)))
    .join(' ')
  const drop = (samples: string[]) => {
    for (const sample of samples) left = left.replace(new RegExp(`(?<![A-Za-z])${sample}(?![A-Za-z])`, 'g'), ' ')
  }
  // A phrase goes before the mock's parts, which would cut it; a single word goes after.
  left = left.replace(PLACES, ' ')
  drop(SAMPLES.filter((w) => / |-/.test(w)))
  const whole = (part: string) => new RegExp(`(?<![A-Za-z])${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'g')
  for (const part of PARTS.filter((p) => p.length > 3 && left.includes(p)).sort((a, b) => b.length - a.length)) left = left.replace(whole(part), ' ')
  drop(SAMPLES.filter((w) => !/ |-/.test(w)))
  return /[A-Za-z]{2}/.test(left) ? found : ''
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
        const words: [string, string][] = []
        // The nearest class says which part of the window a line is in.
        const at = (el: Element) => el.closest('[class]')?.getAttribute('class')?.split(' ')[0] ?? ''
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        while (walk.nextNode()) {
          // Code, formulas, drawings' own source a document's text and a file card's paths aren't words of the app's.
          if (!walk.currentNode.parentElement!.closest('style, script, code, pre, kbd, .katex, .stone__doc, .practice, .ask-files')) words.push([walk.currentNode.textContent!.trim(), at(walk.currentNode.parentElement!)])
        }
        for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [data-title]'))
          for (const name of ['title', 'aria-label', 'placeholder', 'data-title']) words.push([el.getAttribute(name) ?? '', at(el)])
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
          words: words.filter(([w]) => /[A-Za-z]{2}/.test(w)),
          cut: [...new Set(cut.map((el) => `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}"> ${el.textContent?.slice(0, 60)}`))],
          sideways: root.scrollWidth - root.clientWidth
        }
      })
      expect.soft([...new Set(found.words.filter(([w]) => english(w)).map(([w, where]) => `.${where} ${w}`))], 'English still showing').toEqual([])
      expect.soft(found.cut, 'words cut off').toEqual([])
      expect.soft(found.sideways, 'the window scrolls sideways').toBeLessThanOrEqual(0)
    })
  }
}
