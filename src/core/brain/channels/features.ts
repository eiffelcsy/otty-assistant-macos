import type { Json } from '../../../shared/features/kit'
import type { FeatureAction } from '../../../shared/types'
import { changeFeature, summaries } from '../../features/summary'
import * as settings from '../../settings'
import { featureWidgets, features, setHomeWidgets } from '../brain'
import { handle } from '../channels'

// D-55: your features. A window sends a feature's id and what was pressed; the code runs sealed off, in main's care.
export function registerFeatures(): void {
  handle('features:list', () => summaries(features))
  handle('features:view', (_e, id: string, version: number | null) => (version === null ? features.view(id) : features.preview(id, version)))
  handle('features:event', (_e, id: string, version: number | null, event: string, value: Json) =>
    version === null ? features.event(id, event, value) : features.preview(id, version, { event, value })
  )
  handle('features:change', (_e, id: string, action: FeatureAction, version: number) => {
    const before = features.store().get(id)
    changeFeature(features, id, action, version)
    // A new one with a widget puts it on Home; removing it takes it off.
    const widget = `feature:${id}` as const
    const shown = settings.getStored().homeWidgets
    const home = features.manifestOf(id, version)?.manifest.uses.includes('home')
    if (action === 'add' && before?.state === 'draft' && home) setHomeWidgets([...shown.filter((w) => w !== widget), widget])
    if ((action === 'remove' || action === 'dismiss') && !features.store().get(id) && shown.includes(widget)) setHomeWidgets(shown.filter((w) => w !== widget))
    return summaries(features)
  })
  handle('features:widgets', () => featureWidgets())
}
