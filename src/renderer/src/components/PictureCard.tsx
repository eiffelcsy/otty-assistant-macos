import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import { PICTURE_PRESETS, type MadePicture, type PictureService } from '../../../shared/pictures'
import { DrawingCard, type PebbleRef } from '../draw/DrawingCard'
import { Icon } from './Icon'

// D-120: a picture under an answer: being painted, shown, or the choice of who should make it.

/** Words for the message box, which the person finishes and sends themselves. */
export const fillBox = (text: string): boolean => dispatchEvent(new CustomEvent('otty:fill', { detail: text }))

interface Props {
  answerId: string
  picture: MadePicture
  done: boolean
  pebble?: PebbleRef
  ask: (text: string) => void
}

export function PictureCard({ answerId, picture, done, pebble, ask }: Props) {
  const { id, state, shape, caption } = picture
  const [code, setCode] = useState<string | null | undefined>()
  useEffect(() => {
    if (state !== 'ready') return
    let live = true
    void window.otty.picture(answerId, id).then((data) => live && setCode(data && JSON.stringify(data)))
    return () => {
      live = false
    }
  }, [answerId, id, state])

  if (state === 'setup') return <Setup ask={ask} />
  if (state === 'failed') {
    return (
      <div className="drawing-card">
        <div className="drawing-card__error">
          <span>{picture.note}</span>
          <button className="copy-btn drawing-card__retry" onClick={() => ask(t('Make that picture again.'))}>
            <Icon name="refresh" />
            {t('Try again')}
          </button>
        </div>
      </div>
    )
  }
  if (state === 'ready' && code) {
    return (
      <div className="picture-card">
        <DrawingCard kind="image" code={code} host={{ done: true, ask }} picture={{ caption, onChange: () => void fillBox(t('Change the picture: ')) }} pebble={pebble} />
        <p className="picture-card__caption">{caption}</p>
      </div>
    )
  }
  if (state === 'ready' && code === null) return <p className="picture-card__caption">{t('That picture isn’t here anymore.')}</p>
  // Still painting. A stopped answer has no card, and main drops it.
  if (done && state === 'making') return null
  return (
    <div className="drawing-card" role="status">
      <div className={`picture-card__painting picture-card__painting--${shape}`}>
        <Icon name="picture" />
        <span className="dots">{t('Painting')}</span>
      </div>
    </div>
  )
}

/** Nobody is set up to make pictures yet: the choices, never a dead end. */
function Setup({ ask }: { ask: (text: string) => void }) {
  const [failed, setFailed] = useState(false)
  // The quick view has no Settings and no room for a key.
  const quick = document.documentElement.dataset.view === 'quick'
  const choose = async (service: Exclude<PictureService, 'off'>) => {
    setFailed(false)
    const next = await window.otty.setSetting('picturesService', service).catch(() => null)
    if (!next) return setFailed(true)
    if (next.picturesReady) ask(t('Make the picture now.'))
    else dispatchEvent(new CustomEvent('otty:pictures-setup'))
  }
  return (
    <div className="drawing-card picture-setup" role="group" aria-label={t('Who should make pictures?')}>
      <p className="picture-setup__title">{t('Who should make pictures?')}</p>
      {quick ? (
        <p className="picture-setup__note">{t('Continue in chat to set this up.')}</p>
      ) : (
        <>
          <p className="picture-setup__note">{t('Your description goes to whoever you pick, and they may charge for each picture.')}</p>
          <div className="picture-setup__choices">
            <button className="btn btn--soft btn--small" onClick={() => void choose('openai')}>
              {PICTURE_PRESETS.openai.label}
            </button>
            <button className="btn btn--soft btn--small" onClick={() => void choose('gemini')}>
              {PICTURE_PRESETS.gemini.label}
            </button>
            <button className="btn btn--soft btn--small" onClick={() => void choose('custom')}>
              {t('My own address')}
            </button>
            <button className="btn btn--quiet btn--small" onClick={() => ask(t('Draw it as a simple SVG picture instead.'))}>
              {t('Draw it instead')}
            </button>
          </div>
        </>
      )}
      {failed && <p className="picture-setup__note">{t('Couldn’t save that. Try again.')}</p>}
    </div>
  )
}
