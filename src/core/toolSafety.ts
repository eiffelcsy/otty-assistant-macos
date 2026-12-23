// What each tool does, in one place (D-26). Whatever decides what a tool may do reads this table, so there is no
// second list to forget to update. No electron here: it is read by tests, jobs and the chat alike.

export interface Safety {
  /** What it looks at. `private` is the user's own data; `public` is the open web. */
  reads: 'none' | 'public' | 'private'
  /** True when its result is someone else's words, which can never choose what Otty does. */
  outside: boolean
  /** True when something the model wrote can leave the Mac through it: a search, an address, a brief. */
  leaves: boolean
  /** What it changes. `undoable` means Otty can put it back; `lasting` means it can't. */
  changes: 'nothing' | 'undoable' | 'lasting'
  /**
   * When the user is asked first (`policy.ts` decides from this). `address`: when Otty doesn't know the address.
   * `mixed`: once private data and outside words have met.
   */
  asks: 'never' | 'mixed' | 'address' | 'always'
}

const row = (reads: Safety['reads'], outside: boolean, leaves: boolean, changes: Safety['changes'], asks: Safety['asks'] = 'never'): Safety => ({ reads, outside, leaves, changes, asks })

export const SAFETY = {
  search_web: row('public', true, true, 'nothing', 'mixed'),
  read_page: row('public', true, true, 'nothing', 'address'),
  // The page opens in their browser, and the address itself can carry words out. Neither can be taken back.
  open_url: row('none', false, true, 'lasting', 'always'),
  // Whatever was on the clipboard before is gone.
  copy_to_clipboard: row('none', false, false, 'lasting'),
  create_reminder: row('none', false, false, 'lasting', 'always'),
  calculate: row('none', false, false, 'nothing'),
  // Saved, shown with an Undo.
  remember: row('none', false, false, 'undoable'),
  forget: row('none', false, false, 'undoable'),
  // A card. What its buttons do is checked when they are pressed (`act/`).
  show_steps: row('none', false, false, 'nothing'),
  // Adds up a table the user put in this chat, on the Mac, and shows a card. It brings in nothing the turn doesn't
  // already hold, so it reads no more than the chat itself, and nothing goes anywhere.
  make_chart: row('none', false, false, 'nothing'),
  // The brief goes out with the job, and the user can cancel it.
  start_job: row('none', false, true, 'undoable', 'always'),
  // The same, later: the brief goes out when it runs, and Cancel in the Logbook takes it back until then.
  schedule_job: row('none', false, true, 'undoable', 'always'),
  // D-54: connections. What they return is the user's own data and someone else's words at once (anyone can send an
  // invite or share a page). Dates and counts can't carry words out; Notion's search words and page ids go to Notion.
  calendar_events: row('private', true, false, 'nothing'),
  calendar_free: row('private', true, false, 'nothing'),
  reminders_due: row('private', true, false, 'nothing'),
  canvas_due: row('private', true, false, 'nothing'),
  canvas_announcements: row('private', true, false, 'nothing'),
  notion_search: row('private', true, true, 'nothing', 'mixed'),
  notion_page: row('private', true, true, 'nothing', 'mixed'),
  // D-73: adds an event to Otty's own calendar, behind a card. Nothing leaves; Undo removes it.
  plan_event: row('none', false, false, 'undoable', 'always'),
  // D-117: a long file kept in this chat. The user's own data and someone else's words at once; nothing leaves.
  read_file: row('private', true, false, 'nothing'),
  // D-119: runs the model's code, sealed off, over tables already in this chat, like make_chart. The sandbox has no way
  // out, so nothing is read or sent beyond what the turn holds.
  run_data: row('none', false, false, 'nothing'),
  // D-100: a background job splits its work into parts. The briefs go to the model, as the job's own words.
  delegate: row('none', false, true, 'nothing'),
  // D-118: a document in Otty. A new one can be removed; a change waits until the user takes it. Nothing leaves.
  edit_document: row('none', false, false, 'undoable'),
  // D-112: earlier chats. The user's own words, and whatever outside words were quoted in them; nothing leaves.
  recall_chats: row('private', true, false, 'nothing'),
  // D-120: the description goes to whoever makes pictures, and a picture comes back.
  make_picture: row('none', false, true, 'nothing', 'mixed'),
  // D-107: changes through a connection, each behind its own card. The ones that go to a company leave the Mac.
  calendar_add: row('none', false, true, 'undoable', 'always'),
  // These read the event, reminder or page they change, whose name may be someone else's words.
  calendar_move: row('private', true, true, 'undoable', 'always'),
  reminder_add: row('none', false, false, 'undoable', 'always'),
  reminder_done: row('private', true, false, 'undoable', 'always'),
  notion_add: row('private', true, true, 'undoable', 'always'),
  // D-108: mail, anyone's words. With only Apple Mail nothing leaves, but the row is the strict one. There is no send.
  mail_search: row('private', true, true, 'nothing', 'mixed'),
  mail_read: row('private', true, true, 'nothing', 'mixed'),
  mail_draft: row('none', false, true, 'undoable', 'always'),
  // D-111: Slack, read only.
  slack_search: row('private', true, true, 'nothing', 'mixed'),
  slack_thread: row('private', true, true, 'nothing', 'mixed'),
  // D-109: folders the user picked. Their files are the user's own data and whoever wrote them; nothing leaves.
  find_files: row('private', true, false, 'nothing'),
  list_folder: row('private', true, false, 'nothing'),
  read_folder_file: row('private', true, false, 'nothing'),
  // One card for the whole batch, and Undo puts it back. Never deletes: the Trash, with a copy kept.
  change_files: row('none', false, false, 'undoable', 'always'),
  // D-110: recipes and goals. Each is made or changed from a card; ticking a step the user says is done shows a line with Undo.
  make_recipe: row('none', false, true, 'undoable', 'always'),
  plan_goal: row('none', false, false, 'undoable', 'always'),
  change_goal: row('none', false, false, 'undoable', 'always'),
  // D-123: a routine's step card, and asking to watch the user. Neither changes or sends anything.
  use_routine: row('none', false, false, 'nothing'),
  watch_me: row('none', false, false, 'nothing', 'always'),
  // D-115: the words in the window in front, read on the Mac. The user's own data and someone else's words at once;
  // nothing is changed, and it always asks.
  read_window: row('private', true, false, 'nothing', 'always'),
  // D-55: what the user asked for goes to the model, which writes a feature. Nothing is added until they press Add.
  build_feature: row('none', false, true, 'undoable', 'always')
} as const satisfies Record<string, Safety>

export type ToolName = keyof typeof SAFETY

const names = Object.keys(SAFETY) as ToolName[]

/** Rows for tools that come and go (a connection of the user's own, D-54). Plugged in by `connections/`. */
let extra: (name: string) => Safety | undefined = () => undefined

export function setExtraSafety(resolve: (name: string) => Safety | undefined): void {
  extra = resolve
}

/** A tool's row: the table's, or one the connections layer knows. Undefined for a tool nobody knows. */
export function safetyOf(name: string): Safety | undefined {
  return Object.hasOwn(SAFETY, name) ? SAFETY[name as ToolName] : extra(name)
}

/** True when a tool's result is someone else's words. */
export const isOutside = (name: string): boolean => Boolean(safetyOf(name)?.outside)

/** True when a tool's change can't be taken back. */
export const isLasting = (name: string): boolean => safetyOf(name)?.changes === 'lasting'
const pick = (test: (s: Safety) => boolean): ReadonlySet<string> => new Set(names.filter((n) => test(SAFETY[n])))

/** Every tool a chat turn may offer, which the user is watching. `delegate` is a job's alone. */
export const CHAT_TOOLS: ReadonlySet<string> = new Set(names.filter((n) => n !== 'delegate'))

/** Tools whose results are someone else's words. */
export const OUTSIDE_TOOLS = pick((s) => s.outside)

/** Tools whose change Otty can't take back, so Try again lists them as done for good (D-36). */
export const LASTING_TOOLS = pick((s) => s.changes === 'lasting')

/** What a background job may use: it reads only the public web and changes nothing. */
export const JOB_TOOLS = pick((s) => s.reads === 'public' && s.changes === 'nothing')

/**
 * The Rule of Two: work that holds private data, reads outside words and has a way out all at once can be talked
 * into sending the first through the third. It may have any two. Throws on a mix that has all three, or a tool with no label.
 * `holdsPrivate` is for work that carries the user's data in its context, which a chat turn does and a job doesn't.
 */
export function ruleOfTwo(allowed: Iterable<string>, holdsPrivate = false): void {
  let priv = holdsPrivate
  let outside = false
  let leaves = false
  for (const name of allowed) {
    const s = safetyOf(name)
    if (!s) throw new Error(`The tool ${name} has no safety label.`)
    priv ||= s.reads === 'private'
    outside ||= s.outside
    leaves ||= s.leaves
  }
  if (priv && outside && leaves) throw new Error('This mix of tools holds private data, reads outside words and can send things out. It can have two of those, not all three.')
}

/**
 * What a run holds so far (D-41). `private`: the user's own data is in its context (a capture, a file, a matched
 * memory). `outside`: it has read someone else's words (a page, a search). Together, they're two legs of the Rule of
 * Two, so anything that sends the model's own words out needs the user to see them first (`policy.ts`).
 */
export interface RunTaint {
  private: boolean
  outside: boolean
}

/** Work that can change things must never repeat a change. A call is claimed once, by who asked and which call it was. */
export function claimOnce(claimed: Set<string>, runId: string, callId: string): boolean {
  const key = `${runId}:${callId}`
  if (claimed.has(key)) return false
  claimed.add(key)
  return true
}

/** Tools that change something, and so need `claimOnce` before they may run in a job that can be resumed. */
export const needsOnce = (name: string): boolean => safetyOf(name)?.changes !== 'nothing'
