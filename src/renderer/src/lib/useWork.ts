import { createContext, useContext, useEffect, useState } from 'react'
import type { ActivityItem } from '../../../shared/types'

// D-87: look-ups started in a chat, by id, as main words them (the same items as the Logbook's). The panel provides
// them; a view that doesn't (the quick view) simply draws no work cards.

export type WorkItems = ReadonlyMap<string, ActivityItem>

export interface Work {
  items: WorkItems
  /** Opens the Logbook at this look-up. */
  showLog?: (id: string) => void
}

export const WorkContext = createContext<Work>({ items: new Map() })

export const useWorkContext = (): Work => useContext(WorkContext)

/** Every look-up with a card in a chat, kept current by main's activity events. */
export function useWork(): WorkItems {
  const [items, setItems] = useState<WorkItems>(new Map())
  useEffect(() => {
    const take = (all: ActivityItem[]) => setItems(new Map(all.flatMap((i) => (i.work ? [[i.id, i] as const] : []))))
    void window.otty.listActivity().then(take).catch(() => {})
    return window.otty.onActivity(take)
  }, [])
  return items
}

/** The look-ups the chat on show started (its answers name them), still going or waiting, waiting ones first. */
export function liveWork(items: WorkItems, ids: readonly string[]): ActivityItem[] {
  const live = ids.flatMap((id) => {
    const item = items.get(id)
    return item?.work && !item.work.ended ? [item] : []
  })
  return [...live.filter((i) => i.state === 'waiting'), ...live.filter((i) => i.state !== 'waiting')]
}
