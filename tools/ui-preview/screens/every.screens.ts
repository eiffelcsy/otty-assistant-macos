import { expect, test } from '@playwright/test'
import { SCENES } from './scenes'

// ROADMAP 6.1 and 6.5: what must hold in every scene, whatever it draws. No screenshots here.
// - every control says what it is, so VoiceOver can read it out
// - nothing runs off the side of its window
// - no words are cut off without an ellipsis
// - React has nothing to say about how it's built, such as a button inside a button

/** `TIGHT=1 npm run screens -- every`: the smallest floating window (360 × 420) holding the largest text (1.3). */
const tight = Boolean(process.env.TIGHT)

for (const [view, scenes] of Object.entries(SCENES)) {
  for (const scene of scenes) {
    test(`${view} ${scene}: every control has a name, and nothing runs off the side`, async ({ page }) => {
      const built: string[] = []
      page.on('console', (m) => {
        if (m.type() === 'error' && /descendant|cannot contain a nested|same key|unique "key"|validateDOMNesting/.test(m.text())) built.push(m.text().slice(0, 300))
      })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(`/?view=${view}&scene=${scene}${tight && view === 'panel' ? '&w=277&h=323' : ''}`)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(400)
      const found = await page.evaluate(() => {
        const shown = (el: Element) => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[aria-hidden="true"], [inert]')
        }
        const said = (el: Element): string => {
          const by = el.getAttribute('aria-labelledby')?.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
          const labels = [...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent).join(' ')
          return [el.getAttribute('aria-label'), by, labels, el.getAttribute('title'), el.getAttribute('placeholder'), el.getAttribute('alt'), el.querySelector('img[alt]:not([alt=""])')?.getAttribute('alt'), el.matches('input, textarea, select, [contenteditable="true"]') ? '' : el.textContent].join('').trim()
        }
        const where = (el: Element) => `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}">`
        const controls = [...document.querySelectorAll('button, a[href], input:not([type="hidden"]), textarea, select, [contenteditable="true"], [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="radio"], [role="checkbox"], [role="dialog"], [role="slider"]')]
        const root = document.getElementById('root')!
        const cut = [...root.querySelectorAll('*')].filter((el) => {
          const style = getComputedStyle(el)
          const words = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
          return words && shown(el) && el.clientWidth > 1 && style.overflowX !== 'visible' && !/auto|scroll/.test(style.overflowX) && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1
        })
        return {
          cut: [...new Set(cut.map((el) => `${where(el)} ${el.textContent?.slice(0, 60)}`))],
          unnamed: [...new Set(controls.filter((el) => shown(el) && !said(el)).map(where))],
          sideways: root.scrollWidth - root.clientWidth
        }
      })
      expect(built, 'what React says is built wrong').toEqual([])
      expect(found.unnamed, 'controls VoiceOver can’t name').toEqual([])
      expect(found.cut, 'words cut off').toEqual([])
      expect(found.sideways, 'the window scrolls sideways').toBeLessThanOrEqual(0)
    })
  }
}
