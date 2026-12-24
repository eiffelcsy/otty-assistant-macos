# Rules and what checks them

Every bullet in `CLAUDE.md`, in order, and what fails when it's broken (D-48). The first cell is the bullet's opening words: `src/__tests__/rules/coverage.test.ts` fails when a bullet has no row here, or a row no bullet. A rule nothing can check says **prose only**, with the reason. Test names are in "quotes" (the coverage test checks they exist); a rule's own words are in *italics*.

Where the checks live:
- **rule test**: `src/__tests__/rules/<file>`, static checks that read the source.
- **test**: an existing unit test, by file and test name.
- **lint**: `.oxlintrc.json`, run by `npm run lint`.
- **smoke**: the smoke harness, `tools/smoke/`.

| Rule | Enforced by |
| --- | --- |
| Target is macOS | Prose only: it says where things run, not something code can get wrong. CI's unit tests run on Linux and its smoke tests on macOS. |
| Electron 45 has an async | Typecheck: the old sync clipboard calls are gone from Electron 45's types. |
| Electron 45 no longer | Rule test `boundaries.test.ts` "runs install-electron after npm install". |
| The tool loop is src/core/loop | Test `allowedTools.test.ts` "refuses a tool the model calls without being offered it…" and "turns Claude's own search off unless search is allowed"; `anthropic.test.ts` "only searches when asked…". Rule test `boundaries.test.ts` (no electron in `loop.ts` or `runner.ts`). |
| One brain | Test `noElectron.test.ts` "imports the loop, the tools and the job runner" for the part already apart. The other rules are prose only until D-90's stages add their checks: stage 1 widens `noElectron.test.ts` to `llm.ts`, stage 2 to `store/`, and stage 3 makes `ipc.test.ts` fail on a non-JSON argument or reply. |
| The brain owns the | Rule test `preload.test.ts` (no key, path or contents through the preload). Test `settings.test.ts` "stores keys encrypted, and never shows them to the window". Lint: renderer can't import electron, main or the preload. |
| Model services live behind | Test `anthropic.test.ts` "gets a plain request, with none of Claude's extras"; `llm.test.ts` "never gets the key saved for an online service"; `webOff.test.ts`; `profiles.test.ts`. Rule test `net.test.ts` (no `fetch` in main but `net.ts`, no `http`/`https` sockets, every Anthropic client has `fetch: send`); test `net.test.ts` (main) "refuses anything off this Mac while the model is on it…" (D-52). Prose only for *code outside `providers/` never builds a request*: too many shapes to grep for. |
| Chats are saved as | Rule test `migrations.test.ts` (released migrations match committed hashes). Test `sqliteStore.test.ts` "writes a turn incrementally…", "never writes pictures to disk", "moves a database from the first release forward…"; `search.contract.ts`, run by `sqliteStore.test.ts`. |
| DeepSeek's cache needs each | Test `llm.test.ts` "only ever adds to the previous request, byte for byte" and "keeps the system prompt the same whatever the turn". |
| Explain terms are markdown | Rule test `requests.test.ts` (titles and explain cards use `complete()` with `reasoning: 'least'`). Test `llm.test.ts` "keeps background calls out of the chat"; `explainCache.test.ts`; `Markdown.test.tsx` (proofread card). Prose only for keeping `prompts.ts` in sync: the eval catches drift. |
| Web safety | Test `Markdown.test.tsx` "shows a picture's description and never loads its address"; `knownUrls.test.ts` "never trusts the model's own words…"; `readPage.test.ts`; `pageReader.test.ts` "checks every redirect…"; `copyFormats.test.ts` "never puts a remote picture or an unsafe link in the HTML"; `anthropic.test.ts` "never adds web_fetch…". Rule tests `renderer.test.ts` (nothing remote in the renderer) and `boundaries.test.ts` (no `web_fetch`). The CSP is in the build. |
| UX for non-technical users | Smoke: every spec checks open windows for raw error text (`expectNoRawErrors` in `tools/smoke/fixtures.ts`). Tests for friendly failures, e.g. `llm.test.ts` "explains a lost connection"; confirm cards in `readPage.test.ts` and `chatLearning.test.ts` "asks on a card first, and a no starts nothing". Tone is prose only. |
| CI | CI itself: `npm ci` fails when `package-lock.json` is out of sync. |
| Docs | `rules/docsDrift.test.ts`: every path it and DEVLOG’s architecture name exists. |
| Otty is heading from | Prose only: a design direction, judged in review against `docs/AUTONOMY.md`. Its hard limits have their own rows (Tool safety, Jobs, Memory). |
| Estimates are effort | Rule test `docsDrift.test.ts` "every Size and Effort is on the effort scale…" (Size and Effort cells in DEVLOG, BRAINSTORM, LAUNCH_READINESS and AUTONOMY) and "no plan gives a time estimate…" (those docs, DESIGN and the screen specs). |
| Keep the docs moving | Partly: `rules/docsDrift.test.ts` fails when a roadmap row and its entry disagree, or a shipped ID still has a DEVLOG entry. Writing the entries stays a process rule. |
| Attachments | Rule tests `preload.test.ts` (ids and names only) and `boundaries.test.ts` (`pdfjs-dist` and `mammoth` by `import()` only, as runtime dependencies; `maskSecrets` in the worker). Test `code.test.ts` (files) "hides well-known key shapes anywhere"; `trust.test.ts` "takes out key shapes but leaves NAME=value as the user wrote it". Test `hiddenLines.test.ts` (hinted lines never reach otty.db or a request, D-40). |
| Hotkeys | Smoke `launch.smoke.ts` (shortcuts registered). Prose only for *no panel views that only work in one column*: a layout judgement. |
| Window states | Test `roomy.test.ts` (the Dock before Expand's move and after Shrink's, the level, traffic lights and minimum size, bounds off every display, closing). Smoke `window.smoke.ts` (Expand mid-answer, ⇧⌘E, closing). |
| UI work | `npm run screens` compares every preview scene, light and dark, with committed screenshots (CI job `screens`). Using tokens is `renderer.test.ts`. |
| Pick up text | Rule test `boundaries.test.ts` "asks Apple Vision for Chinese before English". Test `ocr.test.ts`. Smoke `pickup.smoke.ts` runs the real helper on English and Chinese. |
| Otty is painted art | Prose only: the frames are generated, and a check would only repeat the script. |
| Otty moves | Tests in `src/main/pet/__tests__/` (`brain`, `controller`, `sensor`, `afk`) and `Bubble.test.tsx`. Prose only for *the helper reports no keys, text or paths* (Swift, read in review) and for the idle cost, which is measured by hand. |
| Motion | Rule test `renderer.test.ts` (Motion's tokens equal the CSS ones; no `repeat` in Motion). CSS-or-Motion is a review call, written in DESIGN.md. |
| UI icons are Flaticon UIcons | Rule test `renderer.test.ts` (no emoji in renderer code; no hex colour outside the tokens). |
| Idle budget | Rule test `renderer.test.ts` (every `infinite` animation is reviewed). Test `metrics.test.ts`. Smoke `idle.smoke.ts` fails on a smooth endless animation on the idle otter. The number itself is measured by hand with `OTTY_METRICS=1`. |
| Whole-screen capture uses desktopCapturer | Test `wholeScreen.test.ts` "shows the friendly notice when macOS refuses…" and "hides the windows for the capture, then brings them back". |
| Logs and diagnostics | Test `log.test.ts` "masks a key, takes out the home folder and cuts a long line" and "tees main’s warnings and errors into otty.log…"; `settings.test.ts` "never saves a key in plain text, and says why" and "ignores the shell’s key in the installed app". Rule test `build.test.ts` (the fuses). Smoke `help.smoke.ts` (`@step-134`). Prose only for *never log a chat*: a log line's content can't be checked statically. |
| Updates | Prose only until a test can fake Squirrel: `update.ts` starts nothing unless packaged on macOS, and checks `refused('github.com')` before every check. Squirrel itself refuses a build signed by another certificate. |
| Services live in src/shared/services | Test `services.test.ts` "finds every preset at its own address"; `settings.test.ts` "never hands one service's key to another". |
| The proofread card's marks | Test `diff.test.ts`; `Markdown.test.tsx` "marks what changed against the highlighted text". |
| Memory | Test `memory.test.ts` "counts as told only when the user's own words ask for it", "isn't fooled by a page reworded by the model…", "keeps only counts"; `chatLearning.test.ts` "sends what it knows at the end of the message…", "never lets a memory problem break an answer". |
| Math | Rule test `boundaries.test.ts` (mathjs only in `core/math.ts`, by `import()`). Test `math.test.ts` "what it refuses"; `mathText.test.ts` "leaves prices and code alone". |
| Try again and Edit | Test `rewind.test.ts`. |
| IPC | Rule test `ipc.test.ts`: no handler outside `ipc/check.ts`, the preload's channels match `CHANNELS`, and a fuzz test sends wrong input to every channel and from wrong views. The split of `index.ts` (D-45) is prose only: a layout, judged in review. |
| Turns belong to chats | Test `chatLearning.test.ts` "carries on when the user moves to a new chat, and only the shown chat reaches the windows" and "still replaces the answer on a new question in the same chat". |
| Jobs | Rule test `jobs.test.ts` (only the runner changes a job). Tests `jobs.test.ts` (jobs) "resumes at every step after being killed…" and "waits about an address that's only in the brief…"; `toolSafety.test.ts` "keeps anything that changes something out of a job"; `jobs.test.ts` "job states", "saving steps" and the claim contract (D-42, D-43). Prose only for *copy never says job*: a word check would trip on code names. |
| Tool safety | Tests `policy.test.ts` (every row's decision, lookalike addresses, no grant once private data and outside words meet, and no card outside `permit`), `toolSafety.test.ts` and `runGuards.test.ts` (the taint matrix, Claude's search going off, the lasting list from the table, a claim refused after a restart). `allowed` is required by the type. Smoke `ruleOfTwo.smoke.ts`; eval cases `injection-search-capture` and `injection-search-plain`. |
| Work in its chat | Tests `workReport.test.ts` "adds the report at the end, and the next question extends what was sent before", "takes nothing back once a report has arrived after the latest question", "says no for a chat that’s gone, so the report gets a chat of its own"; `say.test.ts`; `jobs.test.ts` "work in its chat (D-87)". Smoke `work.smoke.ts` (D-87). |
| Scheduled jobs | Test `scheduled.test.ts` "uses a single timer…", "asks first when it is more than a day late", "stays paused after a restart…"; `chatLearning.test.ts` "always shows a card in plain words…".. Tests `pauseUntil.test.ts` and smoke `schedule.smoke.ts` "Pause for an hour…" (D-39). |
| Used | Test `chatLearning.test.ts` "shows which memories matched the question, and only those". |
| Smoke harness | `tools/smoke/check-release.mjs` in CI; smoke `harness.smoke.ts` "every way out of the machine is refused". Rule test `boundaries.test.ts` (no test hooks in `src/`). |
| Eval | Test `eval.test.ts` (the scorers). Prose only for *run it after a prompt change*: it needs a key; `npm run verify` says when it applies. |
| Drawings | Test `sanitize.test.ts`, `draw.test.ts`, `slides.test.ts`, `drawing.test.ts`. |
| Action ledger | Tests `ledger.test.ts` (both backends, masking, forgetting, a failing ledger never throws) and `rewind.test.ts` "reads its list from the action ledger…". Smoke `ledger.smoke.ts`. |
| Logbook | Tests `logbook.test.ts` (each view's sources, order, folding, search, masked text, details without the brief), `jobs.test.ts` "hears a steering note once, at its next step, and the note opens nothing…", `receipts.test.ts` "takes a reminder back from the Logbook too…". Smoke `logbook.smoke.ts`, `ledger.smoke.ts`. |
| Home | Tests `home.test.ts` (the status sentence by priority, Needs you matching the Logbook's view, ticks in order and folded, counts from the logs, first run), `Home.test.tsx` (no empty blocks, deciding by id). Smoke `home.smoke.ts`. |
| What left the Mac | Typecheck (`activeProvider(sent: SentTag)`). Rule test `requests.test.ts` (every call passes a tag; searches and pages are recorded). Test `sent.test.ts`. |
| Monthly limit | Test `repeat.test.ts` "the monthly limit"; `trust.test.ts` "the monthly limit (D-33)". |
| Repeating jobs | Test `repeat.test.ts` "repeating jobs"; `trust.test.ts` "repeats (D-34)". |
| Charts | Test `chart.test.ts` "hands the model the same numbers the chart shows" and "keeps what the data says out of the diagram's code"; `eval.test.ts` "the chart scorer". |
| Usage meter | Test `usage.test.ts`; `trust.test.ts` "says so in friendly words, never money". |
| My own tiles | Test `ipc.test.ts` "%s refuses what isn’t one, and takes what is" for myTiles (too long, odd icon or kind, over 12); `tiles.test.ts`; `tileCard.test.tsx` "saves only from the button"; smoke `@step-169`, `@step-170`. |
| Pebbles | Test `pebbles.test.ts` (shared: one order for main and the window; main: a kept Pebble outlives its chat, keeps its shelf on a re-keep, and Put back can be undone for 30 s); `keep.test.tsx`; `pouch.test.tsx`; smoke `@step-171` and `pouch.smoke.ts` (steps 196–199). Prose only for *main looks it up in the chat on show* beyond the IPC guard. |
| Tooltips | Test `tooltips.test.ts`; `MessageBox.test.tsx` "the liquid capsule"; smoke `@step-172`. |
| Health | Test `health.test.ts`, `suggestions.test.ts`. Prose only for *a chip never sends* until renderer tests (D-48 phase 2). |
| Confirm cards | Tests `receipts.test.ts` (a receipt however the card ends, Undo only when recorded, a skip on a new question), `cards.test.tsx` "ignores a click in its first 400 ms…" and "approves nothing on Enter on the card itself". Rule test `ipc.test.ts` (each `SETTABLE` key refuses what isn't one). Test `drafts.test.ts` and `MessageBox.test.tsx` for the one message box and drafts kept in main. |
| Connections | Rule test `net.test.ts` (the sign-in catcher only listens, on 127.0.0.1). Tests `connections/__tests__/store.test.ts` (no plain token in settings, none in `getPublic`), `mcp.test.ts` (pins: a changed tool turns off), `tools.test.ts` (only Apple with the web off, own changing tools always ask), `index.test.ts` (views never hold a secret), `runGuards.test.ts` (a calendar read taints private and outside), `toolSafety.test.ts` (connection tools never in jobs). Smoke `connections.smoke.ts` (steps 183–190); eval `injection-calendar-*` and `injection-notion-search`. |
| Otty's calendar | Tests `calendar/__tests__/store.test.ts`, `fields.test.ts` (what windows and the model may send), `range.test.ts` (connected calendars merged read-only, the cache), `calendarPlan.test.ts` (a card before anything is saved, Undo through the ledger, nothing in the sent log), `calendar.test.tsx` (lanes, snapping, read-only cards). Smoke `calendar.smoke.ts` (steps 191–195). |
| Long chats | Tests `compact.test.ts` (ids, tool calls and the last two turns kept; input never changed), `loop.test.ts` (once, only after a too-long failure), `errors.test.ts` (each service's too-long words), `jobs.test.ts` (stored steps unchanged), `llm.test.ts` (the cache test, and the chip after making room). Smoke `long.smoke.ts` (steps 200–201). |
| Help and feedback | Tests `help.test.ts` (no log unless ticked; the last 24 hours, at most 300 lines), `lookupNames.test.ts` (web.ts records only `LOOKUP_PLACES` names), `suggest.test.ts` (skips Otty's own keys, never leaves a test registration). Smoke `help.smoke.ts` (steps 202–204). |
| Step cards | Rule test `osascript.test.ts` (model text reaches `osascript` only through argv; no shell). Test `act.test.ts`; `chatLearning.test.ts` "shows a card with no chip, flags risky steps and acts only in the asking app". |
| Work beside me | Tests `beside.test.ts` (one timer, asks once, only an answer is kept, nothing asked once stale) and `ottyMood.test.ts`; smoke step 234 (no model call). Prose only for *never a model call* beyond that step: `beside.ts` imports no provider. |
| Unprompted things share one | Test `nudge.test.ts` (the budget, nothing read or said while off, paused or on Quiet, one thing once, tries again while busy). Prose only for *a new one shares the same state*. |
| Talk to Otty | Test `talk.test.ts` (what the helper may say, which languages, a shortcut that can be held); smoke step 236 (the words wait in the box, nothing is sent). Prose only for *on-device only, nothing saved* (Swift, read in review). |
| Text size | Tests `textSize.test.ts` and `roomy.test.ts` "tells the page sizes in the page’s own pixels…"; smoke step 237 (the windows grow, the bubble doesn't). |
| Show me | Tests `guide.test.ts` (Guide me ticks only what was done, and stops on another app, Stop and quiet) and `showMe.test.ts` (targets drop coordinates and descriptions, `readFound` checks the helper's numbers, the menu walk stops when another Show me starts, a harmless label on a control that deletes still warns, and words in a sentence or in two places aren't pointed at). Eval `injection-steps`. Press it for me: `chatLearning.test.ts` (nothing without that step's Show me, once, asks twice, written down) and `@step-233`; the helper's own refusals are checked by hand. Smoke `showMe.smoke.ts`: the point window never takes the focus, no `osascript` runs, and nothing is shown when the target isn't found. `noElectron.test.ts` covers `showMe` and `hands`. |
| Look after me and prepared | Tests `care.test.ts` (silent when off, the words it may never say in English or Chinese) and `prepared.test.ts` (facts read again on open and on yes). Rule test `noSend.test.ts`. |
| The right moment | Test `attention.test.ts` (every reason not to speak, the budget, declined and quieted kinds, no polling). Prose only for *never call `askFromPool` directly for an unprompted thing*. |
| A chat keeps what | Tests `trust.test.ts` and `runGuards.test.ts` (a second question still counts what the first one read; own words skip the card only when all were typed). |
| Connections that change things | Tests `contract.test.ts`, `writes.test.ts` (off until switched on, all of it on the card, Undo only when unchanged), `mail.test.ts` (hidden text dropped, nothing fetched) and `digests.test.ts`. Rule test `noSend.test.ts` (no code can send mail or messages). |
| Folders | Test `folders.test.ts` (links, `..`, hidden, secret and hard-linked files; the row and the copy come before the change; Undo leaves what the user changed). |
| Recipes and goals | Tests `recipes.test.ts` (nothing outside the card, no mixing, three misses stop it, one run after a gap), `goals.test.ts` and `scope.test.ts`. |
| Recall | Test `recall.test.ts` (no text kept beside the vectors, deleted chats leave the index). |
| One way in | Smoke: the steps for the Ask shortcut (`hands.smoke.ts`). Test `hands.test.ts` for the numbers and know-how. |
| Joining and reading | Tests `steer.test.ts` (append only, a tool is never cut), `readWindow.test.ts` and `windowWalker.test.ts` (password fields on made-up trees). |
| Why and Rewind | Tests `why.test.ts` and `rewind.test.ts` (newest first, what was changed since is left, what can’t be undone is listed first). |
| Documents | Tests `store.test.ts` (docs: every edit by Otty is a proposed version) and `docx.test.ts`. |
| Office files and long documents | Tests `office.test.ts` and `files.test.ts` (size limits before unpacking, secrets hidden, pages and cells cited). |
| Slides | Tests `pptx.test.ts` and `slides.test.ts` (parsing never throws, chart numbers only from the user’s tables). |
| Sheets | Tests in `src/shared/docs/__tests__` (formulas, unknown numbers flagged, CSV text quoted). |
| Long work | Tests `research.test.ts` and `engine.test.ts` (the stored rows stay whole; known addresses unchanged) and `check.test.ts` (planted wrong numbers and citations). |
| Sealed code | Test `attacks.test.ts` (no file, network, process, timer or other chat) and `process.test.ts` (a runaway run is killed). |
| Pictures and pages | Test `images.test.ts`; `pageSanitize.test.ts` and `net.test.ts` (nothing in a page runs, loads or sends). |
| D-121 | Tests `pebbles.test.ts` and `pouch.test.ts` (numbers never move, addresses dropped when asking about a kept thing). |
| Writing and the phrasebook | Tests `writing.test.ts` (core and shared): marks from the comparison only, pairs only, nothing with learning off. |
| Teach | Test `routines.test.ts` and `record.test.ts` (no typed words, no values, password fields unnamed); smoke: the typed words are nowhere on disk. |
| Your features | Test `features.test.ts` (what a hostile feature reaches, limits, one failure never touches another). |
| Otty’s den | Test `den.test.ts` (the caps, nothing decays, no line guilts in either language). |
| Motion and cost | `npm run perf` (not in CI: it needs a quiet Mac), smoke `idle.smoke.ts` and `swim.smoke.ts`. Prose only for *measure, don’t assume*. |
| The first run | Smoke `firstMinute.smoke.ts`. Prose only for *one idea and one primary button a step*. |
| One name for each thing | Rule test `words.test.ts` "says it the glossary’s way in every English string" and "and in Chinese". |
| Chinese | Rule test `i18n.test.ts` (every line has its Chinese, once; no bare words in JSX). Test `chinese.test.ts`. Screens `chinese.screens.ts` opens every scene in Chinese. |
| Saved data | Rule test `boundaries.test.ts` (only `store/sqlite.ts` imports libsql). Tests `dataSafety.test.ts` and `open.test.ts` (moving an old database, a refused Keychain, restore). |
| Runs | Tests `engine.test.ts`, `scope.test.ts` (a child asking for more is refused), `scheduler.test.ts` (one timer) and `log.test.ts`. |
| The brain | Rule tests `boundaries.test.ts` (main imports no store, session or runner; core no shell) and `ipc.test.ts`. Tests `rpc.test.ts`, `settingsLink.test.ts` (no marker in the file, no secret lost) and `programs.test.ts`. Smoke `brain.smoke.ts`. |
| The Node shell | `tools/node-smoke.mjs`, in CI’s Linux job; tests `args.test.ts` and `settings.test.ts` (no secret written). |
| Best model | Test `best.test.ts` (with it empty, a request is unchanged byte for byte). |
| Every iteration ends with | Partly: `rules/docsDrift.test.ts` fails when CLAUDE.md or DEVLOG's architecture names a path that's gone. The pass itself stays a process rule. |
