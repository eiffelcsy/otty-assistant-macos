import { t } from '../../../shared/i18n'
import { useEffect, useState } from 'react'
import type { CapStatus, Permissions, PublicSettings } from '../../../shared/types'
import { healthProblem } from '../../../shared/health'
import { HOTKEYS } from '../../../shared/hotkeys'
import { capNear, capPassed, monthKey } from '../../../shared/cap'
import { Icon } from '../components/Icon'
import { keyWords, prettyKey } from '../lib/keys'

/**
 * Looks again whenever the panel comes back into view, so allowing something in System Settings clears it, and the
 * monthly limit again when an answer or a look finishes, since that's what passes it while the panel stays open.
 * No polling.
 */
function useHealth(): { perms: Permissions | null; cap: CapStatus | null } {
  const [perms, setPerms] = useState<Permissions | null>(null)
  const [cap, setCap] = useState<CapStatus | null>(null)
  useEffect(() => {
    const checkCap = () => void window.otty.getUsage().then((u) => setCap(u.cap ?? null))
    const check = () => {
      void window.otty.getPermissions().then(setPerms)
      checkCap()
    }
    check()
    const onVisible = () => document.visibilityState === 'visible' && check()
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', onVisible)
    const offChat = window.otty.onChatEvent((e) => {
      if (e.type === 'done') checkCap()
    })
    const offActivity = window.otty.onActivity(checkCap)
    return () => {
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', onVisible)
      offChat()
      offActivity()
    }
  }, [])
  return { perms, cap }
}

/** One quiet 40px line at the top of the chat when something the user will try won't work yet, with the fix one tap away. */
export function HealthBanner({ settings, onOpenSettings }: { settings: PublicSettings; onOpenSettings: (section: 'keys' | 'usage') => void }) {
  const { perms, cap } = useHealth()
  const [dismissed, setDismissed] = useState<string | null>(null)
  const found = healthProblem(perms, settings, cap)
  // D-80: the free shortcut for a taken one, asked once per taken key.
  const takenKey = found?.kind === 'hotkey' ? HOTKEYS.find((k) => settings[k] === found.hotkey) : undefined
  const [free, setFree] = useState<{ key: string; accel: string | null } | null>(null)
  useEffect(() => {
    if (takenKey) void window.otty.suggestHotkey(takenKey).then((accel) => setFree({ key: takenKey, accel }), () => {})
  }, [takenKey])
  const problem = found?.kind === 'hotkey' && free?.key === takenKey ? { ...found, free: free?.accel } : found
  if (!problem) return null
  const id = problem.kind === 'hotkey' ? `hotkey:${problem.hotkey}` : problem.kind
  // Seen: the heads-up doesn't come back this month (D-57). Main saves it, and every window hears the change.
  const noticed = () => void window.otty.setSetting('capNoticed', monthKey())
  if (dismissed === id) return null

  const text =
    problem.kind === 'stopped'
      ? t('Otty had to stop. Your chats are safe.')
      : problem.kind === 'database' && problem.locked
      ? t('Your Mac’s Keychain wouldn’t open Otty’s saved chats. They’re still there. Restart Otty, or restore a backup in Settings.')
      : problem.kind === 'database'
      ? t('Otty couldn’t open its saved chats, notes and calendar. Anything new will be lost when Otty quits.')
      : problem.kind === 'saving'
        ? t('Otty can’t save this chat. Your Mac may be out of space. It tries again with your next message.')
      : problem.kind === 'accessibility'
        ? t('{key} can’t read highlighted text until Otty is allowed under Accessibility.', { key: prettyKey(settings.askHotkey) })
        : problem.kind === 'screen'
          ? t('Snips can only see your wallpaper. Allow Screen Recording, then reopen Otty.')
          : problem.kind === 'cap'
            ? capPassed(problem.cap)
            : problem.kind === 'near'
              ? capNear(problem.cap)
              : [t('Another app uses {key}, so it won’t work for {what}.', { key: keyWords(problem.hotkey), what: t(problem.what) }), ...(problem.free ? [t('{key} is free.', { key: keyWords(problem.free) })] : [])].join(' ')

  return (
    <div className="health" role="status">
      {/* The row is inside, so it can lay itself out by the line's width. */}
      <div className="health__row">
        <Icon name="triangle-warning" />
        <p className="health__text">{text}</p>
        {problem.kind !== 'saving' && (
          <span className="health__actions">
            {problem.kind === 'hotkey' || problem.kind === 'cap' || problem.kind === 'near' ? (
              <button
                className="btn btn--primary btn--small"
                onClick={() => {
                  if (problem.kind === 'near') noticed()
                  onOpenSettings(problem.kind === 'hotkey' ? 'keys' : 'usage')
                }}
              >
                {problem.kind === 'hotkey' ? t('Change it') : t('Change the limit')}
              </button>
            ) : problem.kind !== 'database' && problem.kind !== 'stopped' ? (
              <button className="btn btn--primary btn--small" onClick={() => void window.otty.openPermissionSettings(problem.kind)}>
                {t('Allow')}
              </button>
            ) : null}
            {(problem.kind === 'screen' || problem.kind === 'database' || problem.kind === 'stopped') && (
              <button className="btn btn--soft btn--small" onClick={() => void window.otty.relaunch()}>
                {t('Reopen Otty')}
              </button>
            )}
          </span>
        )}
        <button
          className="icon-btn icon-btn--sm health__close"
          title={t('Not now')}
          onClick={() => {
            if (problem.kind === 'near') noticed()
            setDismissed(id)
          }}
        >
          <Icon name="cross-small" />
        </button>
      </div>
    </div>
  )
}
