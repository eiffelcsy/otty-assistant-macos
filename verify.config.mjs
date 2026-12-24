// D-48: Otty's settings for the verify kit (tools/verify/). The kit is generic; this file is the project.

const quick = [
  ['lint', 'node tools/verify/lint.mjs'],
  // About 2 s. A refactor that leaves an export with no users otherwise passes here and fails only in CI.
  ['dead code', 'npm run knip --silent'],
  ['typecheck', 'npm run typecheck --silent'],
  ['unit tests (changed)', 'npx vitest run --changed --passWithNoTests']
]

const standard = [
  ['lint', 'node tools/verify/lint.mjs'],
  ['dead code', 'npm run knip --silent'],
  ['typecheck', 'npm run typecheck --silent'],
  ['unit tests, with coverage floors', 'npm run coverage --silent'],
  ['build', 'npm run build --silent'],
  ['no smoke code in the release build', 'node tools/smoke/check-release.mjs']
]

export default {
  base: 'origin/main',
  defaultTier: 'standard',
  tiers: {
    // The Stop hook runs this: fast enough to run every time an agent says it's done.
    quick,
    // What CI's `ci` job runs. "Done" for anything that isn't visible in the app.
    standard,
    // Before a PR that touches anything the app shows. Smoke runs the specs the change needs (tools/smoke/affected.mjs);
    // CI's smoke job runs every spec, and `npm run smoke` alone still does too.
    full: [...standard, ['screenshots', 'npm run screens --silent'], ['smoke, the specs this change needs (builds, then runs)', 'npm run smoke --silent -- --changed']]
  },
  // Coverage floors (tools/verify/coverage.mjs), lines and branches, that only go up. Groups are folder prefixes; files
  // are the safety modules, held on their own so a drop there can't hide in a folder's average.
  coverage: {
    // `src/core/brain/` is the wiring that used to sit in `src/main/` (D-90). Smoke is what drives it, so its low number
    // is its own and can't drag down, or hide in, the rest of core.
    groups: ['src/core/', 'src/core/brain/', 'src/main/', 'src/shared/', 'src/renderer/'],
    files: [
      'src/core/toolSafety.ts',
      'src/core/knownUrls.ts',
      'src/core/web.ts',
      'src/core/pageReader.ts',
      'src/core/memory/guard.ts',
      'src/core/act/risk.ts',
      'src/core/act/open.ts',
      'src/shared/secrets.ts',
      'src/shared/cap.ts',
      'src/shared/repeat.ts',
      'src/renderer/src/draw/sanitize.ts'
    ]
  },
  // Risk classes for merging (tools/verify/risk.mjs, `node tools/verify/risk.mjs`). A change takes the class of its
  // riskiest file; guarded beats low, and anything in neither list is normal. Guarded gets /security-review and never
  // auto-merges.
  risk: {
    guarded: [
      'src/core/toolSafety.ts',
      'src/main/act/**',
      'src/core/act/**',
      'src/core/web.ts',
      'src/core/pageReader.ts',
      'src/core/knownUrls.ts',
      'src/shared/secrets.ts',
      'src/core/memory/guard.ts',
      'src/core/store/db.ts',
      'src/preload/**',
      'csp.config.ts',
      'src/core/prompts.ts',
      'src/core/hints.ts',
      'tools/verify/**',
      'tools/smoke/app/**',
      'verify.config.mjs',
      '.claude/settings.json',
      '.claude/skills/**',
      '.github/workflows/**'
    ],
    low: ['docs/**', '**/__tests__/**', 'tools/**', '**/*.md']
  },
  // What else a change needs, by the files it touches. `unlessChanged` drops a note when its proof is in the change too.
  routes: [
    {
      when: ['src/core/prompts.ts', 'src/core/hints.ts', 'src/core/tools/**', 'src/core/loop.ts', 'src/core/language.ts', 'src/core/providers/**', 'src/shared/slides.ts'],
      say: 'A prompt, hint, tool or provider changed: run `npm run eval` (needs OTTY_EVAL_KEY) and compare with `npm run eval:compare` against tools/eval/baselines/.'
    },
    {
      when: ['src/**'],
      unless: ['**/__tests__/**'],
      say: 'App code changed: run the `full` tier (the smoke harness) before the PR, and add a smoke spec or a ✋ step for anything new the app shows.'
    },
    {
      when: ['src/renderer/**/*.tsx', 'src/renderer/**/*.css'],
      say: 'The UI changed: run `npm run screens` (every preview scene, light and dark) and read any diff image in tools/ui-preview/screens/results/. A wanted change is `npm run screens:update` after CI has run, in a PR of its own.'
    },
    {
      when: ['src/renderer/src/styles.css', 'src/renderer/src/components/Otter.tsx', 'src/renderer/src/bubble/**'],
      say: 'Something that runs while idle may have changed: re-measure NFR-3 with OTTY_METRICS=1 (at most 25% of one core with Otty on show, under 0.5% when hidden).'
    },
    {
      when: ['src/core/store/db.ts'],
      say: 'The schema file changed: a released migration must never be edited, only a new one added.'
    },
    {
      when: ['src/**'],
      unless: ['**/__tests__/**'],
      unlessChanged: ['docs/**'],
      say: 'App code changed but no docs did: do the docs pass (DEVLOG, CHANGELOG, BRAINSTORM, README, REQUIREMENTS), or say in the PR why none applies.'
    }
  ]
}
