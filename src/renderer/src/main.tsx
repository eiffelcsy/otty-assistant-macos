import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Bubble } from './bubble/Bubble'
import { Panel } from './panel/Panel'
import { Pickup } from './pickup/Pickup'
import { Quick } from './quick/Quick'
import { Viewer } from './viewer/Viewer'
import { Say } from './say/Say'
import { Point } from './point/Point'
import { Broken } from './components/Broken'
import { installTooltips } from './lib/tooltips'
import { MotionRoot } from './lib/motion'
import { coveGlass, coveTime, untilNextCove } from './lib/cove'
import './styles.css'
import './styles/all'
import { setUiLanguage } from '../../shared/i18n'

const view = new URLSearchParams(location.search).get('view') ?? 'panel'
document.documentElement.dataset.view = view

// The bubble's and the speech box's windows are too small for a tooltip of Otty's own.
if (view !== 'bubble' && view !== 'say' && view !== 'point') installTooltips()

/** Spec 08: every window takes the hour's mist from the cove's clock (`data-time`, `data-glass` on the root). One timer. */
function followHour(): void {
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)')
  const set = () => {
    const time = coveTime(new Date())
    document.documentElement.dataset.time = time
    document.documentElement.dataset.glass = coveGlass(time, dark?.matches ?? false)
  }
  const tick = () => {
    set()
    setTimeout(tick, untilNextCove(new Date()))
  }
  tick()
  dark?.addEventListener('change', set)
}
if (view !== 'bubble') followHour()

window.otty.onWindowVisible((visible) => document.documentElement.toggleAttribute('data-asleep', !visible))
window.otty.onWindowBeside((beside) => document.documentElement.toggleAttribute('data-beside', beside))

const draw = () => (
  <StrictMode>
    <MotionRoot key={document.documentElement.lang}>
      <Broken>
        {view === 'bubble' ? <Bubble /> : view === 'quick' ? <Quick /> : view === 'pickup' ? <Pickup /> : view === 'viewer' ? <Viewer /> : view === 'say' ? <Say /> : view === 'point' ? <Point /> : <Panel />}
      </Broken>
    </MotionRoot>
  </StrictMode>
)

/** The app's language (ROADMAP 5.5): a change draws the window again, so every word follows. */
const speak = (shown: 'en' | 'zh-Hant') => {
  setUiLanguage(shown)
  document.documentElement.lang = shown === 'zh-Hant' ? 'zh-Hant-HK' : 'en'
}
speak(new URLSearchParams(location.search).get('ui') === 'zh' ? 'zh-Hant' : 'en')
const root = createRoot(document.getElementById('root')!)
root.render(draw())
window.otty.onSettings?.((s) => {
  if (document.documentElement.lang.startsWith('zh') === (s.uiShown === 'zh-Hant')) return
  speak(s.uiShown)
  root.render(draw())
})
