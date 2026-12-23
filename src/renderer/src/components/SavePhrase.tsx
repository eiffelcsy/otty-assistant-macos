import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { AnswerLanguage, Phrase } from '../../../shared/types'
import { Icon } from './Icon'

/** The bookmark on an explain card or a looked-up word (ROADMAP 5.6): one tap saves, another takes it out. */
export function SavePhrase({ term, lang }: { term: string; lang: AnswerLanguage }) {
  const [phrases, setPhrases] = useState<Phrase[]>([])
  useEffect(() => {
    void window.otty.listPhrases().then(setPhrases, () => {})
  }, [])
  const saved = phrases.find((p) => p.term === term && p.lang === lang)
  const label = saved ? t('Remove from your phrasebook') : t('Save to your phrasebook')
  return (
    <button
      type="button"
      className="icon-btn icon-btn--sm save-phrase"
      title={label}
      aria-label={label}
      aria-pressed={Boolean(saved)}
      onClick={() => void (saved ? window.otty.removePhrase(saved.id) : window.otty.savePhrase(term, lang)).then(setPhrases)}
    >
      <Icon name="bookmark" solid={Boolean(saved)} />
    </button>
  )
}
