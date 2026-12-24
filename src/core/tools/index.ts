import { getStored } from '../settings'
import { ToolPause } from '../pause'
import { begin, type Because } from '../ledger'
import { t } from '../../shared/i18n'
import { needsOnce, safetyOf, type ToolName } from '../toolSafety'
import { connectedKinds, writableKinds } from '../connections/store'
import { BUILT_IN_TOOLS, ownTool, ownToolDefs } from '../connections/tools'
import { MAIL_TOOLS } from '../connections/mailTools'
import { SLACK_TOOLS } from '../connections/slackTools'
import { WRITE_TOOLS } from '../connections/writes'
import { calculateTool, forgetTool, makeChartTool, rememberTool, runDataTool, scheduleJobTool, showStepsTool, startJobTool } from './chat'
import { copyTool, openUrlTool, reminderTool } from './mac'
import { planEventTool } from './calendar'
import { readFileTool } from './files'
import { delegateTool } from './delegate'
import { editDocumentTool } from './docs'
import { recallChatsTool } from './recall'
import { makePictureTool } from './picture'
import { changeFilesTool, findFilesTool, listFolderTool, readFolderFileTool } from './folders'
import { foldersOffered } from '../folders'
import { changeGoalTool, makeRecipeTool, planGoalTool } from './plans'
import { hostOf } from './types'
import { useRoutineTool, watchMeTool } from './routines'
import { routineStore } from '../routines/store'
import { readWindowTool } from './window'
import { buildFeatureTool } from './features'
import { readPageTool, searchWebTool, webSetup } from './web'
import type { Args, Setup, Tool, ToolContext, ToolDef, ToolLabel, ToolOutcome } from './types'

export type { MacHands, Setup, Tool, ToolContext, ToolDef, ToolLabel, ToolOutcome } from './types'
// D-54: connections reach these through the tools index, which keeps the tools/ path out of other folders' imports.
export { declined, hostOf, text } from './types'
export type { Args } from './types'
export { webOff } from './web'

/**
 * Every tool, in the order the model is offered them. Keyed by `toolSafety.ts`'s names, so a tool can't exist without
 * its safety row, nor a row without its tool. The order is part of every request, so a new tool goes at the end of
 * its group, and an existing one never moves: DeepSeek's cache needs the tool list to repeat byte for byte.
 */
export const TOOLS = {
  search_web: searchWebTool,
  read_page: readPageTool,
  open_url: openUrlTool,
  copy_to_clipboard: copyTool,
  create_reminder: reminderTool,
  calculate: calculateTool,
  show_steps: showStepsTool,
  make_chart: makeChartTool,
  remember: rememberTool,
  forget: forgetTool,
  start_job: startJobTool,
  schedule_job: scheduleJobTool,
  // D-54: connections, in this order (new ones go at the end).
  ...BUILT_IN_TOOLS,
  // D-73: Otty's own calendar, at the end.
  plan_event: planEventTool,
  // D-117: offered only in a chat with a long file, so at the very end.
  read_file: readFileTool,
  // D-119: questions over a table, at the end.
  run_data: runDataTool,
  // D-100: a job's alone, at the end.
  delegate: delegateTool,
  // D-118: Otty docs, at the end.
  edit_document: editDocumentTool,
  // D-112: at the end.
  recall_chats: recallChatsTool,
  // D-120: pictures, at the end.
  make_picture: makePictureTool,
  // D-107, D-108, D-111: connections that change things, mail and Slack, at the end.
  ...WRITE_TOOLS,
  ...MAIL_TOOLS,
  ...SLACK_TOOLS,
  // D-109: the folders the user picked, at the end.
  find_files: findFilesTool,
  list_folder: listFolderTool,
  read_folder_file: readFolderFileTool,
  change_files: changeFilesTool,
  // D-110: recipes and goals, at the end.
  make_recipe: makeRecipeTool,
  plan_goal: planGoalTool,
  change_goal: changeGoalTool,
  // D-123: routines the user showed Otty, at the end.
  use_routine: useRoutineTool,
  watch_me: watchMeTool,
  // D-115: the window in front, at the end.
  read_window: readWindowTool,
  // D-55: your features, at the end.
  build_feature: buildFeatureTool
} as const satisfies Record<ToolName, Tool>

const toolNamed = (name: string): Tool | undefined => (Object.hasOwn(TOOLS, name) ? TOOLS[name as ToolName] : ownTool(name))

/** What decides which tools are offered right now. Read per request, so a settings change applies at once. */
export function currentSetup(files = false): Setup {
  return { web: webSetup(), learn: Boolean(getStored().learn), connections: connectedKinds(), writes: writableKinds(), files, recall: Boolean(getStored().rememberChats), folders: foldersOffered(), routines: routineStore().list().length > 0, window: process.platform === 'darwin' }
}

/** The tools offered to the model: the allowed ones this setup offers. */
export function toolDefs(allowed: ReadonlySet<string>, setup: Setup = currentSetup()): ToolDef[] {
  const statics = Object.entries(TOOLS).flatMap(([name, tool]) => {
    const def = allowed.has(name) ? tool.offer(setup) : null
    return def ? [def] : []
  })
  return [...statics, ...ownToolDefs(allowed)]
}

export function toolLabel(name: string, args: Args): ToolLabel {
  return toolNamed(name)?.label(args) ?? { icon: 'tools', label: name }
}

export async function runTool(name: string, args: Args, ctx: ToolContext, callId = ''): Promise<ToolOutcome> {
  if (!ctx.allowed.has(name)) return { result: `The tool ${name} isn't available here.`, status: 'error' }
  const tool = toolNamed(name)
  if (!tool) return { result: `Unknown tool ${name}`, status: 'error' }
  const had = ctx.again?.(name, args)
  if (had) return { result: had, status: 'error', repeat: true }
  // A resumed job reruns its unanswered call, which may already have run before a restart.
  if (ctx.runId && needsOnce(name) && !(await ctx.claims?.claim(ctx.runId, callId))) return { result: 'This was already done once, so it wasn’t done again.', status: 'denied' }
  // D-46: a change is written down before it runs, and marked once it's done.
  const safety = safetyOf(name)
  if (safety?.changes === 'nothing' || tool.looks?.(args)) {
    const out = await runOne(tool, args, ctx, callId)
    if (out.status === 'done' && ctx.record) noteRead(ctx.record.because, name, args, safety?.reads ?? 'none')
    return out
  }
  if (ctx.record) delete ctx.record.agreed
  const done = begin({ tool: name, ...ctx.cause, ...(ctx.record ? { because: { ...ctx.record.because } } : {}), summary: tool.label(args).label, undo: tool.undo ?? 'none' })
  const out = await runOne(tool, args, ctx, callId)
  // D-116: the card or the grant that let it through, or else the asking itself.
  const agreed = ctx.record && (ctx.record.agreed ?? { how: 'asked' as const, at: Date.now(), words: t('You asked for it') })
  done({ status: out.status === 'error' ? 'failed' : out.status, summary: out.result, ...(out.undo ? { ref: out.undo.ref, undoLabel: out.undo.label } : {}), ...(agreed ? { agreed } : {}) })
  return out
}

/** D-116: what a later change in this turn rests on. */
function noteRead(because: Because, name: string, args: Args, reads: string): void {
  if (name === 'read_page') {
    const host = typeof args.url === 'string' ? hostOf(args.url) : ''
    if (host) because.pages = [...new Set([...(because.pages ?? []), host])].slice(-5)
  } else if (reads === 'private' || name === 'search_web') because.looked = [...new Set([...(because.looked ?? []), name])]
}

async function runOne(tool: Tool, args: Args, ctx: ToolContext, callId: string): Promise<ToolOutcome> {
  try {
    return await tool.run(args, ctx, callId)
  } catch (err) {
    if (err instanceof ToolPause) throw err
    return { result: `Tool failed: ${(err as Error).message}`, status: 'error' }
  }
}
