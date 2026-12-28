import { useState, type ClipboardEvent, type ReactNode, type Ref } from 'react'
import { Capsule } from './Capsule'
import { Icon } from './Icon'
import { t } from '../../../shared/i18n'

// The one message box (D-62, docs/design/specs/03-chat.md): the panel's composer, the quick view's first question and
// its follow-up. Enter sends, Shift-Enter makes a new line, and nothing is sent mid-composition (Chinese input).
// The text grows from one line to six, then scrolls.

interface Props {
  value: string
  onChange: (text: string) => void
  onSend: () => void
  placeholder: string
  label?: string
  /** There's something to send: text, or a tray that has a first quick action. */
  canSend: boolean
  /** An answer is running: Stop shows, and words typed now are added to it (D-115). */
  busy?: boolean
  onStop?: () => void
  /** Snip and Attach, in the panel. */
  tools?: { onSnip: () => void; onAttach: () => void }
  /** Captures, files and the tray's actions, inside the box over the text (Spec 03, Tray). */
  tray?: ReactNode
  /** Beside Send: the language choice for the next answer. */
  extra?: ReactNode
  /** Leave Send out, for a box whose sending lives elsewhere (the quick view's hint row). */
  noSend?: boolean
  /** No surface of its own, inside a card that already has one. */
  bare?: boolean
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void
  onBlur?: () => void
  /** Everything is paused (D-39): Send becomes "Paused · Carry on", and Enter sends nothing until it's pressed. */
  paused?: boolean
  /** ↑ in an empty box. */
  onArrowUp?: () => void
  inputRef?: Ref<HTMLTextAreaElement>
}

export function MessageBox({ value, onChange, onSend, placeholder, label, canSend, busy = false, onStop, tools, extra, noSend, bare, onPaste, onBlur, onArrowUp, paused = false, tray, inputRef }: Props) {
  // The liquid capsule: key presses nudge the outline, a send lets a drop go. A bare box has no outline of its own.
  const [nudges, setNudges] = useState(0)
  const [sends, setSends] = useState(0)
  // While answering, only words can be added: an empty box runs no quick action.
  const adding = busy && Boolean(value.trim())
  const send = () => {
    if (canSend && (!busy || adding)) setSends((n) => n + 1)
    onSend()
  }
  return (
    <div className={`message-box${bare ? ' message-box--bare' : ''}`}>
      {!bare && <Capsule nudges={nudges} sends={sends} />}
      {tray}
      <div className="composer__row">
        {tools && (
          <>
            <button className="composer__tool" data-tour="snip" title={t('Snip part of my screen')} aria-label={t('Snip part of my screen')} onClick={tools.onSnip}>
              <Icon name="scissors" />
            </button>
            <button className="composer__tool" data-tour="attach" title={t('Attach files')} aria-label={t('Attach files')} onClick={tools.onAttach}>
              <Icon name="clip" />
            </button>
          </>
        )}
        <textarea
          ref={inputRef}
          className="composer__input"
          rows={1}
          placeholder={paused ? t('Otty is paused') : busy && onStop ? t('Add something, or change course…') : placeholder}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={onPaste}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (e.key.length === 1 || e.key === 'Backspace') setNudges((n) => n + 1)
            if (e.key === 'ArrowUp' && !value && onArrowUp) {
              e.preventDefault()
              onArrowUp()
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!paused) send()
            }
          }}
        />
        {!paused && !(busy && onStop) && extra}
        {!noSend &&
          (paused ? (
            <button className="btn btn--quiet btn--small message-box__paused" title={t('Otty is paused. Let it carry on')} onClick={() => void window.otty.saveSettings({ workPaused: false })}>
              {t('Paused · Carry on')}
            </button>
          ) : busy && onStop ? (
            <>
              <button className="send-btn send-btn--stop" title={t('Stop')} aria-label={t('Stop')} onClick={onStop}>
                <Icon name="stop" solid />
              </button>
              {adding && (
                <button className="send-btn" title={t('Add this')} aria-label={t('Add this')} onClick={send}>
                  <Icon name="arrow-up" />
                </button>
              )}
            </>
          ) : (
            <button className="send-btn" title={t('Send')} aria-label={t('Send')} disabled={!canSend || busy} onClick={send}>
              <Icon name="arrow-small-up" />
            </button>
          ))}
      </div>
    </div>
  )
}
