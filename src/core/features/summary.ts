import type { FeatureAction, FeatureSummary } from '../../shared/types'
import type { FeatureHost } from './host'

/** Every feature, drafts too: a card has to know whether its own was added. */
export function summaries(host: FeatureHost): FeatureSummary[] {
  const store = host.store()
  return store.list().map((f) => {
    const versions = store.versions(f.id)
    // A draft shows its newest version; one added shows the one it runs.
    const manifest = host.manifestOf(f.id, f.version)?.manifest
    const counts = host.counts(f.id)
    return {
      id: f.id,
      name: f.name,
      icon: f.icon,
      about: manifest?.about ?? '',
      uses: manifest?.uses ?? [],
      version: f.version,
      state: f.state,
      versions: versions.map((v) => ({ n: v.n, asked: v.asked, at: v.at })),
      notified: counts.notified,
      asked: counts.asked
    }
  })
}

export function changeFeature(host: FeatureHost, id: string, action: FeatureAction, version: number): boolean {
  if (action === 'add') return host.use(id, version)
  if (action === 'dismiss') host.dismiss(id, version)
  else if (action === 'remove') host.remove(id)
  else host.setOn(id, action === 'on')
  return true
}
