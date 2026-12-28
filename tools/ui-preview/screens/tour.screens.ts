import { expect, test } from '@playwright/test'

// D-129, Spec 15: at each width, every stop from the first to the end by the primary button alone. Each stop's control
// is found, the ring is on it, and the box is inside the window.

/** Stops whose control the sample data hasn't got: an empty chat has no answer, and no words are saved. */
const WITHOUT = ['Under each answer', 'Words you’re learning', 'That’s all of it']

for (const width of [420, 760, 1280]) {
  test(`the whole tour at ${width}`, async ({ page }) => {
    test.setTimeout(240_000)
    await page.setViewportSize({ width: 1320, height: 760 })
    await page.goto(`/?view=panel&scene=tour&w=${width}&h=640`)
    await page.locator('.tour-page__buttons .btn--primary').click()
    const box = page.locator('.tour__box')
    const title = box.locator('.tour__title')
    let was = ''
    for (let n = 0; n < 60; n++) {
      await expect(title).not.toHaveText(was)
      await expect(box).not.toHaveClass(/tour__box--unplaced/)
      was = await title.innerText()
      // A screen that reads before it draws is found a moment later.
      if (!WITHOUT.includes(was)) {
        await expect.soft(page.locator('.tour .point__ring'), `${was}: its control`).toHaveCount(1, { timeout: 4000 })
        await expect
          .soft(box, `${was}: the box is placed by its control`)
          .toHaveClass(/tour__box--(below|above)/)
        const cut = () => page.evaluate(() => {
          const tour = document.querySelector('.tour')!.getBoundingClientRect()
          const ring = document.querySelector<HTMLElement>('.tour .point__ring')!
          const top = parseFloat(ring.style.top)
          return top < 0 || top + parseFloat(ring.style.height) > tour.height - 1
        })
        // A screen still arriving carries its control the last few pixels.
        await expect.poll(cut, { message: `${was}: its control is wholly in the window`, timeout: 4000 }).toBe(false)
      }
      await page.waitForTimeout(150)
      const off = await page.evaluate(() => {
        const tour = document.querySelector('.tour')!.getBoundingClientRect()
        const b = document.querySelector('.tour__box')!.getBoundingClientRect()
        return b.left < tour.left - 1 || b.top < tour.top - 1 || b.right > tour.right + 1 || b.bottom > tour.bottom + 1
      })
      expect.soft(off, `${was}: the box is inside the window`).toBe(false)
      const primary = box.locator('.tour__primary')
      const done = (await primary.innerText()) === 'Done'
      await primary.click()
      if (done) break
    }
    await expect(box).toHaveCount(0)
    await expect(page.locator('.tour-page__start')).toContainText('Start again')
  })
}
