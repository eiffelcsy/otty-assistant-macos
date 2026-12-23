import { useCallback, useEffect, useState } from 'react'
import type { Json } from '../../../shared/features/kit'
import type { FeaturePageView, FeatureSummary, FeatureWidget } from '../../../shared/types'
import { t } from '../../../shared/i18n'

/** Every feature, drafts too, asked again whenever main says one changed. */
export function useFeatures(): [FeatureSummary[] | null, (next: FeatureSummary[]) => void] {
  const [list, setList] = useState<FeatureSummary[] | null>(null)
  useEffect(() => {
    let live = true
    const load = () => void Promise.resolve(window.otty.features?.()).then((l) => live && l && setList(l), () => {})
    load()
    const off = window.otty.onFeaturesChanged?.(load)
    return () => {
      live = false
      off?.()
    }
  }, [])
  return [list, setList]
}

/** One feature's page. `version` is a card's preview of it, which saves nothing. */
export function usePage(id: string, version: number | null, on = true) {
  const [view, setView] = useState<FeaturePageView | null>(null)
  const load = useCallback(() => {
    void window.otty.featureView(id, version).then(setView, () => setView({ broken: 'gone' }))
  }, [id, version])
  useEffect(() => {
    if (!on) return
    load()
    // A preview keeps its own presses; only the real page follows what happens to the feature.
    return version === null ? window.otty.onFeaturesChanged(load) : undefined
  }, [load, on, version])
  const press = (event: string, value: Json) => void window.otty.featureEvent(id, version, event, value).then(setView, () => {})
  return { view, press, reload: load }
}

/** Home's widgets from features. */
export function useWidgets(on: string): FeatureWidget[] {
  const [widgets, setWidgets] = useState<FeatureWidget[]>([])
  useEffect(() => {
    let live = true
    const load = () => void Promise.resolve(window.otty.featureWidgets?.()).then((w) => live && w && setWidgets(w), () => {})
    load()
    const off = window.otty.onFeaturesChanged?.(load)
    return () => {
      live = false
      off?.()
    }
  }, [on])
  return widgets
}

/** What a feature says it can do, in words. */
export function canWords(uses: readonly string[]): string {
  const words: Record<string, string> = {
    storage: t('keep its own notes'),
    timer: t('run a timer'),
    notify: t('remind you'),
    ask: t('ask Otty for help'),
    calendar: t('see today’s calendar'),
    home: t('show on Home')
  }
  return uses.map((u) => words[u]).join(' · ')
}
