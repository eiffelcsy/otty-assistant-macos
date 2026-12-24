import type { SettingsUpdate } from '../../shared/types'
import type { StoredEvent } from '../calendar/store'
import type { Channel, View } from '../../shared/api'
import { handlers } from './channels'
import './channels/index'
import { pointEsc } from './sessionDeps'
import { lookAtBackup, makeBackup, restoreBackup } from '../backup'
import { exportAll } from '../exportAll'
import { closeStore } from '../store'
import { docStore } from '../docs/hub'
import { pendingFiles, remember } from '../files/registry'
import { activityChanged, care, chat, resetChat, clicked, clicksEnded, door, eventStore, features, forgetAllChats, goals, jobs, morning, nudge, recipes, sandboxExit, sandboxMessage, scheduler, startServices, teach, tidyOldChats } from './brain'
import { answered, dropAsk, less, state } from './asks'
import { kept } from './kept'
import { shell } from './shell'
import { t } from '../../shared/i18n'
import type { SettingsMessage } from './settingsLink'

// What the shell asks of the brain, and nothing more. Arguments and answers are plain data.

/** The network needs a moment after waking. */
const WAKE_DELAY = 5_000

export const brainApi = {
  start: () => startServices(),
  close: async () => {
    scheduler.stop()
    closeStore()
  },
  suspend: () => jobs.suspend(),
  woke: () => {
    scheduler.check()
    void door.recheck()
    setTimeout(() => void jobs.wake(), WAKE_DELAY)
  },
  /** Something that says whether now is a good moment changed. */
  recheck: () => void door.recheck(),
  shellState: (s: { busy: boolean }) => {
    state.busy = s.busy
  },
  answered,
  less,
  sandboxMessage,
  sandboxExit,
  click: clicked,
  clicksEnded,
  /** The brain's half of applying settings; the shell has done its own. */
  settingsApplied(u: SettingsUpdate) {
    if (u.rememberChats === false) void forgetAllChats()
    if (u.keepChats !== undefined) void tidyOldChats()
    if (u.workPaused !== undefined) {
      if (u.workPaused) {
        chat.stopAll()
        chat.stopShowing()
        teach.cancel()
        dropAsk()
      }
      recipes.check()
      goals.check()
      void (u.workPaused ? jobs.hold() : jobs.release()).catch((err) => console.error('Could not change what Otty does on its own', err))
      void activityChanged(false)
    }
    if (u.workPaused !== undefined || u.petMode !== undefined) void door.recheck()
    if (u.morningNote !== undefined) morning.check()
    if (u.workPaused !== undefined) void features.recheck()
    if (u.deadlineNudge !== undefined || u.lookAfterMe !== undefined || u.workPaused !== undefined || u.petMode !== undefined) nudge.check()
    if (u.lookAfterMe !== undefined) care.check()
  },
  replay: () => chat.replay(),
  /** After a crash: the chat that was on show comes back, or a fresh one. */
  recover: async (chatId: string | null, answering: boolean) => {
    if (chatId && (await chat.interrupted(chatId, answering ? t('Otty had to start again. Your question is still here.') : null))) return
    resetChat()
  },
  /** Spoken words join what's in the message box. Nothing is sent. */
  addToDraft: (words: string) => chat.setDraft([chat.draftOf(chat.threadId)?.trim(), words].filter(Boolean).join(' ')),
  jobsAnswer: (id: string, allow: boolean) => jobs.answer(id, allow),
  remember: async (paths: string[]) => paths.map(remember),
  pendingFiles: async (ids: string[]) => pendingFiles(ids),
  docsView: async (id: string) => docStore().get(id),
  kept,
  /** Time the user chose to put aside, or worked. */
  addEvent: (event: StoredEvent) => {
    eventStore().save(event)
    shell().tellLogbook()
  },
  teachDone: () => void teach.done(),
  teachCancel: () => teach.cancel(),
  backup: {
    make: makeBackup,
    look: lookAtBackup,
    restore: restoreBackup,
    exportAll
  },
  pointEsc,
  /** A window's message on one of the brain's channels, already checked by the shell. */
  channel: (name: Channel, view: View, args: unknown[]) => handlers.get(name)!.fn({ view, send: (channel, payload) => shell().send(view, channel, payload) }, ...(args as never[]))
}

/** `settings` is the link's, joined on by whoever starts the brain. */
export type BrainApi = typeof brainApi & { settings(m: SettingsMessage): void }

/** What the shell sends without waiting for an answer. */
export const TOLD_BRAIN = new Set('settings start suspend woke recheck shellState answered sandboxMessage sandboxExit click clicksEnded settingsApplied replay addToDraft addEvent teachDone teachCancel pointEsc'.split(' '))
