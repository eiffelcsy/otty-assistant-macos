import { t } from '../../../shared/i18n'
import { useEffect, useRef, useState } from 'react'
import { pauseEnd, type PauseChoice } from '../../../shared/pauseUntil'
import { Icon } from './Icon'

// Pause everything (D-39), as a 32 px icon button with its three lengths in a menu. Once paused it says so and lets
// Otty carry on in one press. The same control as the otter's menu and the menu bar, which main keeps in step.

const choices = (): [PauseChoice, string][] => [
  ['hour', t('For an hour')],
  ['morning', t('Until tomorrow morning')],
  ['manual', t('Until I say')]
]

export function PauseButton({ paused }: { paused: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    // Esc closes the menu, and only the menu: without this it reached the window and closed it (found by D-67).
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc, true)
    return () => {
      window.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', esc, true)
    }
  }, [open])

  if (paused) {
    return (
      <button className="icon-btn icon-btn--on" data-tour="pause" title={t('Let Otty carry on')} aria-label={t('Let Otty carry on')} onClick={() => void window.otty.saveSettings({ workPaused: false })}>
        <Icon name="play" />
      </button>
    )
  }
  const choose = (choice: PauseChoice) => {
    setOpen(false)
    void window.otty.saveSettings({ workPaused: true, workPausedUntil: pauseEnd(choice) })
  }
  return (
    <div className="pause-btn" ref={ref} data-tour="pause">
      <button className="icon-btn" title={t('Pause everything')} aria-label={t('Pause everything')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="pause" />
      </button>
      {open && (
        <div className="menu pause-btn__menu" role="menu" aria-label={t('Pause everything')}>
          {choices().map(([choice, label]) => (
            <button key={choice} role="menuitem" className="menu__item" onClick={() => choose(choice)}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
