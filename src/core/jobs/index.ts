import { activeProfile, activeProvider } from '../providers'
import { profileFor, searchesOnServer } from '../providers/profiles'
import { getStored, hasGrant } from '../settings'
import { chatStore, database } from '../store'
import { currentSetup, toolDefs } from '../tools'
import type { Scheduler } from '../runs/scheduler'
import { JobRunner } from './runner'
import { DEEP, LIMITS } from './limits'
import { compareWithQuestions, type UsageSummary } from '../usage'
import { MemoryJobStore, SqliteJobStore } from './stores'
import type { RunnerDeps } from './runner'
import type { JobStore } from './types'
import type { MonthlyCap } from '../../shared/types'

export { JobRunner } from './runner'

let saved: SqliteJobStore | null = null
const inMemory = new MemoryJobStore()

/** With "Remember my chats" off, nothing about a job is written to disk. */
function store(): JobStore {
  return getStored().rememberChats ? (saved ??= new SqliteJobStore(database())) : inMemory
}

/** The service a look-up goes to: the Best model when there is one (D-25). */
const jobService = () => getStored().bestModel ?? getStored()
const jobProfile = () => profileFor(jobService().baseUrl, jobService().apiFormat)

export function createRunner(onChange: (news: boolean) => void, overCap: () => MonthlyCap | null, deliver?: RunnerDeps['deliver'], scheduler?: Scheduler, plan?: RunnerDeps['plan']): JobRunner {
  return new JobRunner({
    store,
    provider: activeProvider,
    tools: (allowed, delegate) => toolDefs(allowed, { ...currentSetup(), delegate }),
    model: () => jobService().model,
    scheduler,
    window: () => jobProfile().contextTokens,
    searchesItself: () => searchesOnServer(jobProfile(), jobService().model),
    webOff: () => activeProfile().web === 'off',
    home: () => getStored().homeLanguage,
    held: () => getStored().workPaused,
    granted: (tool, host) => hasGrant(tool, host),
    overCap,
    saveThread: async (thread) => {
      if (getStored().rememberChats) await chatStore().write(thread)
    },
    deliver,
    plan,
    onChange
  })
}

/** The job card's cost line: where a job stops, and what one has usually cost compared with a question. */
export async function jobCost(runner: JobRunner, summary: () => UsageSummary | null, deep = false): Promise<string> {
  const stop = deep ? DEEP : LIMITS
  const limits = `It stops after ${stop.lookups} searches or pages, or ${Math.round(stop.workMs / 60_000)} minutes, whichever comes first.`
  const usage = summary()
  const ratio = usage ? compareWithQuestions(await runner.recentTokens(), usage) : null
  return ratio ? `${limits} Looks like this have used about as much as ${ratio} of your questions.` : limits
}
