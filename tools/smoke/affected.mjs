// The smoke specs a change needs (`npm run smoke -- --changed`). CI's smoke job still runs every spec on every PR; this
// is the local run, sized to the change. A file the table doesn't know runs everything, so a gap costs time, not a check.
import { execSync } from 'child_process'
import { matchesGlob, resolve } from 'path'

/** Run on every change: the app starts, a question gets an answer, the harness can't leak. */
export const CORE = ['launch', 'basics', 'chat', 'harness']

/** Shared by every screen or every turn, or the harness itself: a change here runs the whole suite. */
export const EVERYTHING = [
  'src/main/index.ts',
  'src/core/brain/brain.ts',
  'src/core/llm.ts',
  'src/core/loop.ts',
  'src/core/brain/sessionDeps.ts',
  'src/main/windows.ts',
  'src/main/roomy.ts',
  'src/main/controls.ts',
  'src/core/settings.ts',
  'src/main/settingsOnMac.ts',
  'src/core/net.ts',
  'src/main/env.ts',
  'src/main/notify.ts',
  'src/main/captureRoute.ts',
  'src/core/toolSafety.ts',
  'src/core/tools/index.ts',
  'src/core/tools/types.ts',
  'src/core/brain/rpc.ts',
  'src/core/brain/shell.ts',
  'src/core/brain/channels.ts',
  'src/core/brain/settingsLink.ts',
  'src/main/brainProcess.ts',
  'src/main/shell.ts',
  'src/main/brain.ts',
  'src/main/ipc/index.ts',
  'src/main/ipc/check.ts',
  'src/preload/**',
  'src/shared/types.ts',
  'src/renderer/src/main.tsx',
  'src/renderer/src/panel/Panel.tsx',
  'src/renderer/src/panel/Messages.tsx',
  'src/renderer/src/frame/**',
  'src/renderer/src/lib/useChat.ts',
  'tools/smoke/app/**',
  'tools/smoke/world/**',
  'tools/smoke/*.ts',
  'tools/smoke/*.mjs',
  'package.json',
  'package-lock.json',
  'electron.vite.config.ts',
  'csp.config.ts',
  'electron-builder.yml'
]

/** Never in the app the smoke run drives. */
export const NONE = ['docs/**', '**/__tests__/**', '**/*.md', 'tools/eval/**', 'tools/ui-preview/**', 'tools/otty-art/**', 'tools/verify/**', '.github/**', '.claude/**', 'verify.config.mjs']

/** Where each part of Otty is checked, by the files it lives in. */
export const AREAS = [
  [['src/core/exec.ts', 'src/main/programs.ts'], ['brain', 'teach', 'connections']],
  [['src/core/why.ts', 'src/core/rewind/**', 'src/core/brain/channels/why.ts', 'src/renderer/src/components/Why.tsx', 'src/renderer/src/components/RewindSheet.tsx'], ['why', 'logbook', 'ledger']],
  [['src/core/calendar/**', 'src/renderer/src/calendar/**', 'src/core/tools/calendar.ts', 'src/core/brain/channels/calendar.ts', 'tools/otty-calendar/**'], ['calendar', 'home', 'connections']],
  [['src/core/logbook/**', 'src/renderer/src/panel/logbook/**', 'src/core/brain/channels/activity.ts'], ['logbook', 'ledger', 'sent', 'jobs', 'home']],
  [['src/core/home/**', 'src/renderer/src/home/**', 'src/shared/homeWidgets.ts'], ['home', 'flow', 'quiet']],
  [['src/core/jobs/**', 'src/core/check/**', 'src/core/runs/**', 'src/core/tools/delegate.ts', 'src/shared/repeat.ts', 'src/shared/cap.ts'], ['engine', 'jobs', 'schedule', 'logbook', 'activity', 'long', 'home', 'work', 'research']],
  [['src/core/attention/**', 'src/core/day.ts', 'src/core/nudge.ts', 'src/core/ownWords.ts', 'src/shared/moment.ts', 'src/shared/awake.ts', 'src/main/awake.ts', 'src/main/moment.ts'], ['day', 'nudge', 'home', 'ruleOfTwo']],
  [['src/core/recipes/**', 'src/core/goals/**', 'src/core/plans/**', 'src/core/chat/plans.ts', 'src/core/tools/plans.ts', 'src/renderer/src/plans/**', 'src/renderer/src/components/PlanCards.tsx', 'src/core/brain/channels/plans.ts'], ['plans', 'home', 'logbook']],
  [['src/core/routines/**', 'src/core/tools/routines.ts', 'src/shared/routines.ts', 'tools/otty-hands/record.swift'], ['teach', 'plans', 'showMe']],
  [['src/core/care/**', 'src/renderer/src/home/Ready.tsx', 'src/renderer/src/panel/settings/Care.tsx'], ['care', 'plans', 'home', 'settings']],
  [['src/core/connections/**', 'src/core/brain/channels/connections.ts', 'src/renderer/src/components/ConnectForm.tsx', 'src/shared/connectionDraft.ts', 'tools/otty-calendar/**'], ['connections', 'calendar', 'connect']],
  [['src/main/files/**', 'src/core/files/**', 'src/main/ocr.ts', 'src/renderer/src/components/FileChips.tsx', 'src/renderer/src/lib/useAttachments.ts'], ['files', 'office', 'keys']],
  [['src/core/folders/**', 'src/core/chat/folders.ts', 'src/core/tools/folders.ts', 'src/main/folders.ts', 'src/core/brain/channels/folders.ts', 'src/core/brain/fileChanges.ts', 'src/renderer/src/panel/settings/Folders.tsx'], ['folders']],
  [['src/core/memory/**'], ['memory', 'rewind']],
  [['src/core/slips.ts', 'src/core/phrases.ts', 'src/core/brain/channels/writing.ts', 'src/renderer/src/panel/Phrasebook.tsx', 'src/shared/reasons.ts'], ['writing', 'proofread', 'memory']],
  [['src/shared/zh/**', 'src/shared/i18n.ts'], ['chinese', 'language']],
  [['src/core/providers/**', 'src/shared/services.ts', 'src/renderer/src/components/ConnectionFields.tsx'], ['providers', 'bestModel', 'web', 'language', 'long']],
  [['src/core/recall/**', 'src/core/tools/recall.ts', 'src/main/meaning.ts', 'tools/otty-meaning/**'], ['recall', 'history']],
  [['src/core/store/**', 'src/shared/match.ts'], ['history', 'privacy', 'find', 'sent', 'data']],
  [['src/core/backup.ts', 'src/core/exportAll.ts', 'src/core/files/zipWrite.ts', 'src/main/ipc/backup.ts', 'src/renderer/src/panel/settings/YourData.tsx'], ['data', 'settings']],
  [['src/main/act/**', 'src/main/macHands.ts', 'src/core/tools/mac.ts', 'src/renderer/src/components/StepCard.tsx'], ['steps', 'showMe', 'basics']],
  [['src/core/tools/window.ts', 'src/core/windowText.ts'], ['steer']],
  [['src/core/showMe.ts', 'src/core/hands.ts', 'src/core/knowhow.ts', 'src/shared/checklist.ts', 'src/renderer/src/point/**', 'tools/otty-hands/**'], ['showMe', 'hands', 'steer']],
  [['src/renderer/src/panel/Onboarding.tsx', 'src/main/captureRoute.ts', 'src/shared/practice.ts', 'src/shared/health.ts'], ['firstMinute', 'launch', 'health']],
  [['src/main/capture.ts', 'src/main/ocr.ts', 'src/renderer/src/pickup/**', 'src/renderer/src/viewer/**', 'tools/otty-ocr/**', 'src/shared/captures.ts'], ['captures', 'pickup', 'quick', 'firstMinute']],
  [['src/renderer/src/quick/**'], ['quick', 'captures', 'drafts']],
  [['src/main/pet/**', 'src/shared/ottyPet.ts', 'tools/otty-pet-sensor/**'], ['pet', 'window']],
  [['src/renderer/src/bubble/**', 'src/renderer/src/components/InWater.tsx', 'src/renderer/src/components/Otter.tsx'], ['captures', 'idle', 'window', 'pet']],
  [['src/main/draw.ts', 'src/renderer/src/draw/**', 'src/shared/slides.ts'], ['drawings', 'pictures']],
  [['src/core/images/**', 'src/core/chat/picture.ts', 'src/core/tools/picture.ts', 'src/shared/page.ts', 'src/shared/pictures.ts', 'src/renderer/src/components/PictureCard.tsx', 'src/core/brain/pictures.ts'], ['pictures', 'drawings', 'pouch']],
  [['src/core/chart.ts', 'src/shared/table.ts'], ['charts', 'sandbox']],
  [['src/core/sandbox/**', 'src/main/sandboxOnMac.ts'], ['sandbox', 'features']],
  [['src/core/features/**', 'src/renderer/src/features/**', 'src/shared/features/**', 'src/core/brain/channels/features.ts'], ['features']],
  [['src/core/math.ts', 'src/shared/math.ts', 'src/renderer/src/lib/*Math*.ts', 'src/renderer/src/lib/mathText.ts'], ['math']],
  [['src/core/copyFormats.ts'], ['clipboard']],
  [['src/core/explainCache.ts', 'src/renderer/src/panel/Markdown.tsx'], ['explain', 'proofread', 'drawings', 'charts', 'math', 'clipboard', 'pages', 'tiles']],
  [['src/core/pageReader.ts', 'src/core/web.ts', 'src/core/knownUrls.ts', 'src/core/tools/web.ts'], ['pages', 'web', 'ruleOfTwo', 'sent']],
  [['src/core/tools/chat.ts', 'src/core/hints.ts', 'src/core/prompts.ts', 'src/core/language.ts'], ['language', 'basics', 'memory', 'tiles']],
  [['src/core/cards.ts', 'src/core/policy.ts', 'src/renderer/src/components/ConfirmCard.tsx'], ['decisions', 'basics', 'ruleOfTwo']],
  [['src/core/ledger.ts'], ['ledger', 'rewind']],
  [['src/core/sent.ts'], ['sent']],
  [['src/core/usage.ts', 'src/main/metrics.ts', 'src/main/permissions.ts', 'src/main/install.ts'], ['activity', 'health']],
  [['src/core/diagnostics.ts', 'src/core/log.ts', 'src/main/crash.ts', 'src/renderer/src/components/Broken.tsx'], ['help', 'crash']],
  [['src/core/compact.ts'], ['long']],
  [['src/core/beside.ts', 'src/renderer/src/say/**'], ['beside']],
  [['src/shared/textSize.ts'], ['textSize']],
  [['src/shared/i18n.ts', 'src/shared/zh/**'], ['chineseMac']],
  [['src/core/talk.ts', 'src/shared/hotkeys.ts', 'tools/otty-voice/**'], ['talk']],
  [['src/core/nudge.ts', 'src/shared/attention.ts'], ['nudge']],
  [['src/core/say.ts', 'src/renderer/src/say/**', 'src/renderer/src/panel/WorkCard.tsx', 'src/renderer/src/lib/useWork.ts', 'src/shared/doc.ts', 'src/renderer/src/draw/DocCard.tsx'], ['work', 'jobs']],
  [['src/core/docs/**', 'src/core/chat/docs.ts', 'src/core/tools/docs.ts', 'src/shared/docs/**', 'src/main/ipc/docs.ts', 'src/main/docExport.ts', 'src/core/chat/sheetDocs.ts', 'src/renderer/src/docs/**'], ['docs', 'slides', 'sheets', 'drawings', 'pouch']],
  [['src/renderer/src/tour/**', 'src/renderer/src/components/PawAt.tsx', 'src/renderer/src/styles/tour.css'], ['tour', 'showMe', 'settings']],
  [['src/core/den.ts', 'src/shared/den.ts', 'src/core/brain/channels/den.ts', 'src/renderer/src/den/**'], ['den', 'home']],
  [['src/core/pebbles.ts', 'src/main/ipc/pouch.ts', 'src/renderer/src/pouch/**', 'src/shared/pebbles.ts'], ['pouch', 'tiles']],
  [['src/renderer/src/panel/settings/**', 'src/main/ipc/settings.ts'], ['settings', 'privacy', 'health', 'tiles', 'pet']],
  [['src/core/hiddenLines.ts', 'src/shared/secrets.ts'], ['keys']],
  [['src/shared/tiles.ts'], ['tiles']],
  [['src/renderer/src/components/MessageBox.tsx', 'src/renderer/src/components/Capsule.tsx', 'src/renderer/src/lib/useDraft.ts'], ['drafts', 'chat', 'quick']],
  [['src/renderer/src/panel/History.tsx'], ['history']],
  [['src/renderer/src/panel/FindBar.tsx', 'src/renderer/src/lib/findInChat.ts'], ['find']],
  [['src/renderer/src/panel/HealthBanner.tsx', 'src/shared/health.ts'], ['health']],
  [['src/renderer/src/panel/Onboarding.tsx'], ['launch', 'settings']],
  [['src/renderer/src/panel/Notebook.tsx'], ['memory']],
  [['src/renderer/src/components/Cove.tsx', 'src/renderer/src/lib/cove.ts', 'src/renderer/src/lib/visitors.ts', 'src/renderer/src/lib/swim.ts', 'src/renderer/src/assets/**'], ['flow', 'home', 'idle', 'swim']],
  [['src/renderer/src/styles.css', 'src/renderer/src/lib/motion.tsx', 'src/renderer/src/components/Icon.tsx', 'src/renderer/src/lib/tooltips.ts'], ['flow', 'frame', 'idle']],
  [['src/main/ipc/chat.ts', 'src/main/ipc/windows.ts', 'src/main/trayIcon.ts', 'src/renderer/src/lib/again.ts'], ['chat', 'rewind', 'window', 'captures', 'pet']],
  [['src/core/pause.ts', 'src/renderer/src/components/PauseButton.tsx'], ['schedule', 'chat']],
  [['src/shared/suggestions.ts', 'src/renderer/src/components/QuickActions.tsx'], ['basics', 'quick']],
  [['src/renderer/src/components/MenuButton.tsx', 'src/renderer/src/components/glyphs.tsx'], ['quiet', 'rewind', 'memory', 'connections']]
]

const hits = (file, globs) => globs.some((g) => matchesGlob(file, g))

/** The specs for a set of changed files: 'all', or spec names (without `.smoke.ts`), core first. */
export function affected(files) {
  const specs = new Set()
  for (const file of files) {
    const spec = file.match(/^tools\/smoke\/specs\/(.+)\.smoke\.ts$/)
    if (spec) specs.add(spec[1])
    else if (file.startsWith('tools/smoke/specs/files/')) specs.add('files')
    else if (file.startsWith('tools/smoke/specs/')) return 'all'
    else if (hits(file, EVERYTHING)) return 'all'
    else if (hits(file, NONE)) continue
    else {
      const areas = AREAS.filter(([globs]) => hits(file, globs))
      // Only app code reaches the build; a file nobody mapped is checked by everything rather than nothing.
      if (!areas.length) {
        if (/^(src|tools\/otty-)/.test(file)) return 'all'
        continue
      }
      for (const [, names] of areas) for (const n of names) specs.add(n)
    }
  }
  return specs.size ? [...new Set([...CORE, ...specs])] : []
}

/** Files changed against origin/main, committed or not (the verify kit's rule). */
export function changedFiles(root) {
  const git = (cmd) => {
    try {
      return execSync(`git ${cmd}`, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean)
    } catch {
      return []
    }
  }
  const base = git('merge-base HEAD origin/main')[0]
  return [...new Set([...(base ? git(`diff --name-only ${base}`) : []), ...git('ls-files --others --exclude-standard')])]
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = resolve(import.meta.dirname, '../..')
  const picked = affected(changedFiles(root))
  console.log(picked === 'all' ? 'all' : picked.join(' ') || '(none)')
}
