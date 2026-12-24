import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import { Icon } from './Icon'

/** Keep, for a checklist (D-113): the same Pebble as a drawing's, named only by its tooltip. */
export function KeepList({ answerId, index }: { answerId: string; index: number }) {
  const [kept, setKept] = useState(false)
  useEffect(() => {
    void window.otty.keptPebbles(answerId).then(
      (list) => setKept(list.includes(index)),
      () => {}
    )
  }, [answerId, index])
  const name = kept ? t('Kept in your Pouch. Take it out') : t('Keep in your Pouch')
  return (
    <button
      className={`icon-btn keep-list${kept ? ' icon-btn--on' : ''}`}
      title={name}
      aria-label={name}
      aria-pressed={kept}
      onClick={() => void window.otty.keepPebble(answerId, index, !kept).then((ok) => ok && setKept(!kept))}
    >
      <Icon name="bookmark" />
    </button>
  )
}
