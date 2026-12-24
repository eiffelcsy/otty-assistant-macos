import type { Capture, PanelOpenPayload, SayPage } from '../../shared/types'
import type { ActivityItem, ChatEvent } from '../../shared/types'
import type { MomentSignals } from '../../shared/moment'
import type { OttySignal } from '../../shared/ottyMood'
import type { View } from '../../shared/api'
import type { ToWorker } from '../sandbox/protocol'
import type { Extracted } from '../files/extract'
import type { ReadRequest } from '../files/worker'
import type { Embedded, MeaningLang } from '../recall/meaning'
import type { OcrLine } from '../../shared/types'
import type { MacHands } from '../tools'
import type { ExecOptions } from '../exec'
import type { SettingsMessage } from './settingsLink'
import type { FoundTarget } from '../../shared/types'

// D-90 stages 2 and 5: everything the brain needs from the app it runs in. Arguments and answers survive structured
// clone, with no callbacks inside them, so the two can be processes of their own.

export interface ShellInfo {
  /** Where the database, settings and pictures are. */
  folder: string
  helpers: Record<'calendar' | 'hands' | 'voice' | 'meaning' | 'ocr', string>
  /** The app's own process id, so Otty's windows are skipped. */
  pid: number
  version: string
  packaged: boolean
  platform: NodeJS.Platform
  /** The Mac's preferred languages. */
  languages: string[]
}

/** How a program the brain asked for ended. */
export interface Ran {
  error: { message: string; code?: number | string; killed?: boolean } | null
  out: string
  err: string
}

export interface Shell {
  info: ShellInfo
  send(to: View | 'all', channel: string, payload?: unknown): void
  /** A chat event for the windows, and which chat is on show (null event: only that changed). */
  chatEvent(e: ChatEvent | null, threadId: string): void
  open(payload: PanelOpenPayload, where: 'cursor' | 'bubble'): void
  hideWindows(): void
  sayLine(text: string): void
  speak(chatId: string, line: string): void
  tellActivity(items: ActivityItem[], news: boolean): void
  tellLogbook(): void
  /** What changed in the brain's copy of the settings. */
  settings(m: SettingsMessage): void
  /** What only the brain knows about its database. */
  facts(f: { databaseFailed: boolean | 'locked'; dataLocked: boolean; notSaving: boolean }): void
  /** A masked line for otty.log. */
  log(line: string): void
  ready(): void
  celebrate(): void
  signal(s: OttySignal): void
  featureNotify(id: string, name: string, text: string): void
  watching(count: number | null): void
  /** The pool's question. The brain hears `answered` or `less` with the same id. */
  /** `quietly`: say nothing at all while the pool is hidden. */
  ask(id: string, question: NonNullable<SayPage['ask']>, otherwise: string, why?: string[], quietly?: boolean): void
  dropAsk(id?: string): void
  signals(): Promise<MomentSignals>
  idleMs(): Promise<number>
  pace(): Promise<'fast' | 'slow'>
  awake(working: boolean): void
  /** The brain runs no programs itself; only Otty's helpers and AppleScript are run. */
  exec(program: string, args: string[], options: Omit<ExecOptions, 'signal'>, signal?: AbortSignal): Promise<Ran>
  /** Teach (D-123): the brain hears `click` and `clicksEnded` with the same id. */
  clicks: { start(id: number, skipApps: string): void; stop(id: number): void }
  /** The paw stays when `esc`, and the brain hears `pointEsc` once Esc is pressed. */
  mac: Omit<MacHands, 'point'> & { point(found: FoundTarget, words: string, risky: boolean, esc: boolean): void }
  meaning: { embed(texts: string[], lang: MeaningLang, download: boolean): Promise<Embedded | null> }
  captureScreen(): Promise<Capture['context'] | null>
  openExternal(url: string): Promise<void>
  files: {
    pickFiles(view: View): Promise<string[]>
    pickFolder(): Promise<string | null>
    read(path: string, name: string, kind: ReadRequest['kind']): Promise<{ ok: true; result: Extracted } | { ok: false; message?: string }>
    /** A picture file as what the model is sent, with its chip's thumbnail. */
    picture(path: string): Promise<{ image: { dataUrl: string; width: number; height: number }; thumb: string } | null>
    ocr(bytes: Uint8Array): Promise<OcrLine[] | null>
    pdf(html: string): Promise<Uint8Array>
  }
  /** The sandbox is a process of its own. The brain hears `sandboxMessage` and `sandboxExit`. */
  sandbox: { open(id: number): void; post(id: number, m: ToWorker): void; kill(id: number): void }
}


let plugged: Shell | null = null

export function plugShell(shell: Shell): void {
  plugged = shell
}

export function shell(): Shell {
  if (!plugged) throw new Error('No shell is plugged in')
  return plugged
}

/** What is sent without waiting for an answer when the shell is over a port. */
export const TOLD_SHELL = new Set(
  'send chatEvent open hideWindows sayLine speak tellActivity tellLogbook settings facts log ready celebrate signal featureNotify watching ask dropAsk awake sandbox.open sandbox.post sandbox.kill mac.point mac.unpoint mac.mark clicks.start clicks.stop'.split(' ')
)
