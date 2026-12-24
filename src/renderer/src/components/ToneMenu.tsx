import { t } from '../../../shared/i18n'
import { tones, type ToneAction } from '../../../shared/tone'
import type { Capture } from '../../../shared/types'
import { MenuButton } from './MenuButton'

/** "Change how it sounds": one button with the five ways under it (ROADMAP 4.11). */
export function ToneMenu({ onPick, trigger, className = '' }: { onPick: (action: ToneAction, label: string) => void; trigger?: { className: string; content: React.ReactNode }; className?: string }) {
  return (
    <MenuButton glyph="text-check" label={t('Change how it sounds')} className={`tone-menu ${className}`} trigger={trigger}>
      {(close) =>
        tones().map(({ action, label }) => (
          <button
            key={action}
            type="button"
            className="menu__item"
            role="menuitem"
            onClick={() => {
              close()
              onPick(action, label)
            }}
          >
            {label}
          </button>
        ))
      }
    </MenuButton>
  )
}

/** Words typed in the box that read like writing to work on, not a short question: sent as if highlighted. */
export function ownWriting(text: string): Capture[] | null {
  const words = text.trim()
  const long = (words.match(/\p{Script=Han}/gu)?.length ?? 0) >= 8 || words.split(/\s+/).length >= 6
  return long ? [{ id: crypto.randomUUID(), context: { kind: 'text', text: words }, app: null }] : null
}
