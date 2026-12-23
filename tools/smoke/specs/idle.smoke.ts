// D-48, NFR-3: a stand-in for the idle budget that CPU noise can't flake. `npm run perf` measures the real number (25%
// of a core while Otty is on show, under 0.5% when nobody can see it). Here: what runs forever smoothly is only what was
// reviewed, and nothing runs at all with the screen locked.
import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'

/** Smooth and endless, measured and kept: the dozing breath and its snot bubble (Spec 13). */
const REVIEWED = ['pool-breathe', 'pool-snot']

const endless = (page: Page) =>
  page.evaluate((reviewed) =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity)
      // A stepped animation (`steps()`) redraws only on its steps.
      .filter((a) => !(a.effect as KeyframeEffect).getKeyframes().every((k) => k.easing.startsWith('steps')))
      .map((a) => (a as CSSAnimation).animationName ?? 'a script animation')
      .filter((name) => !reviewed.includes(name)), REVIEWED)

const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)

test('idle, Otty runs no unreviewed endless animation, and none at all with the screen locked', { tag: ['@step-1031'] }, async ({ otty }) => {
  const bubble = await otty.view('bubble')
  const panel = await otty.openPanel()
  await panel.keyboard.press('Meta+1')
  // Let the greeting, the arrival and any blink settle.
  await bubble.waitForTimeout(3_000)
  for (const page of [bubble, panel]) expect(await endless(page), 'a smooth infinite animation redraws all day: review it first').toEqual([])

  await otty.control((c) => c.power('lock-screen'))
  for (const page of [bubble, panel]) {
    await expect(page.locator('html')).toHaveAttribute('data-asleep', '')
    await expect.poll(() => running(page)).toBe(0)
  }
  await otty.control((c) => c.power('unlock-screen'))
  await expect(bubble.locator('html')).not.toHaveAttribute('data-asleep', '')
})
