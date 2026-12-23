import { database } from '../store'
import { MemoryFeatures, SqliteFeatures, type FeatureStore } from './store'

/** Kept in `otty.db` whatever "Remember my chats" says; memory only if it fails. */
let saved: SqliteFeatures | null = null
const unsaved = new MemoryFeatures()
export function featureStore(): FeatureStore {
  try {
    return (saved ??= new SqliteFeatures(database()))
  } catch (err) {
    console.error('Could not open your features', err)
    return unsaved
  }
}
