import type { Grant, KeepChats, SettingsCounts, UsageReport } from '../../../shared/types'
import { serviceAt, serviceById } from '../../../shared/services'
import * as settings from '../../settings'
import { docStore } from '../../docs/hub'
import { cap, pebbles, setGrant, usageMeter } from '../brain'
import { testConnection } from '../../chat/background'
import { chatStore } from '../../store'
import { retentionCutoff } from '../../store/retention'
import { memoryStore } from '../../memory'
import { phraseStore } from '../../phrases'
import { handle } from '../channels'

export function registerSettings(): void {
  handle('grants:remove', (_e, tool: Grant['tool'], host: string) => setGrant(tool, host, false))
  handle('settings:counts', async (): Promise<SettingsCounts> => {
    const chats = settings.getStored().rememberChats ? await chatStore().list() : []
    const older = (keep: KeepChats) => {
      const cutoff = retentionCutoff(keep)
      return cutoff === null ? 0 : chats.filter((c) => c.updatedAt < cutoff).length
    }
    return { chats: chats.length, olderThan: { '30d': older('30d'), '1y': older('1y'), forever: 0 }, notes: memoryStore().list().length, pebbles: pebbles().count() + docStore().count(), phrases: phraseStore().all().length }
  })
  handle('settings:test', () => testConnection())
  handle('usage:get', (): UsageReport => {
    const service = serviceById(serviceAt(settings.getStored().baseUrl))
    const empty = { days: 30, questions: 0, tokens: 0, searches: 0, pages: 0, jobs: 0 }
    const meter = usageMeter()
    const { requests: _r, ...summary } = meter?.summary() ?? { ...empty, requests: 0 }
    const month = meter?.month()
    const status = cap()
    return {
      ...summary,
      month: { questions: month?.questions ?? 0, tokens: month?.tokens ?? 0 },
      service: service.label,
      ...(service.usageUrl ? { usageUrl: service.usageUrl } : {}),
      ...(status ? { cap: status } : {})
    }
  })
}
