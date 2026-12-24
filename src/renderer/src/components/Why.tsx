import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { WhyKind, WhyStep } from '../../../shared/types'

// Why did you do that? (D-116): the few steps from what the user did to the change, oldest first, joined by a thin
// line. Every word comes from main; an Open link is there when there's a place to go.

interface Places {
  /** After a chat was opened. */
  onOpenChat?: () => void
  /** Only the Logbook can show one of its own entries. */
  onEntry?: (id: string) => void
  /** The entry already on show, which needs no link. */
  here?: string
}

export function WhySteps({ steps, onOpenChat, onEntry, here }: { steps: WhyStep[] } & Places) {
  return (
    <ol className="why" aria-label={t('Why')}>
      {[...steps].reverse().map((s, i) => {
        const open = s.open
        const go = !open
          ? null
          : 'chatId' in open
            ? () => void window.otty.openChat(open.chatId, open.messageId).then(() => onOpenChat?.())
            : onEntry && open.entry !== here
              ? () => onEntry(open.entry)
              : null
        return (
          <li key={i} className="why__step">
            <span className="why__line">
              {s.line}
              {s.when && <span className="why__when"> · {s.when}</span>}
            </span>
            {go && (
              <button type="button" className="why__open" aria-label={t('{label}: {text}', { label: t('Open'), text: s.line })} onClick={go}>
                {t('Open')}
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** Asks main when it's first shown. Nothing to show says so rather than leaving a gap. */
export function Why({ kind, id, otherwise, ...places }: { kind: WhyKind; id: string; otherwise?: string } & Places) {
  const [got, setGot] = useState<{ key: string; steps: WhyStep[] } | null>(null)
  const key = `${kind}:${id}`
  const steps = got?.key === key ? got.steps : null
  useEffect(() => {
    let on = true
    void window.otty.why(kind, id).then(
      (s) => on && setGot({ key: `${kind}:${id}`, steps: s }),
      () => on && setGot({ key: `${kind}:${id}`, steps: [] })
    )
    return () => {
      on = false
    }
  }, [kind, id])
  if (!steps) return null
  if (!steps.length) return <p className="hint">{otherwise ?? t('Otty can’t tell why any more.')}</p>
  return <WhySteps steps={steps} {...places} />
}
