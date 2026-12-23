# Package `eval` (D-102)

## Changelog
**A Best model, and the eval says what it cost (D-102, D-25).** Settings › Connection › For harder work takes an optional second model: look-ups and real problems go to it, everything else stays on the usual one, and with none chosen an ordinary request is byte for byte what it was. The eval now shows requests, rounds, cached and uncached tokens, cache rate and cost beside each score. The attack tests run weekly against the baseline and open one issue on a drop, dependencies are scanned, and `tools/head-to-head/` holds the forty tasks, Otty's runner and a blind ballot.

## Smoke steps
1021. Settings › Connection › Best model: choose another service and save, then start a look-up → its report is asked of that service while the chat stays on the usual one.
1022. Set it back to Same as above and start a look-up → every request goes to the usual one.

## CLAUDE.md
- Best model (D-25): `activeProvider(tag, { hard: true })` is for jobs (their whole life) and `problem` turns only (`isHard` in `llm.ts`). Tools, the system prompt and file budgets follow the usual service; a model on this Mac never lends a turn to one online; a custom address's key is never lent to another address. The eval's money comes from the dated `tools/eval/prices.json` and never appears in the app.

## Requirements
- A user may choose a second model for harder work. It's empty by default.

## Ideas
- The key for the CI attack tests is the owner's to add: `gh secret set OTTY_EVAL_KEY` (not done). Until then `attack.yml` ends green with a notice.
- `npm audit` with build tools included reports 20 advisories (1 critical); what ships reports none. Worth a pass.
- The Best model's picker has no "Check and save", so a mistyped model name falls back to the usual one, seen only in the log.
- With Claude as the usual service (it searches by itself), a Best model that can't search is skipped for requests that may search, which includes most look-ups.
- There is no "safety" eval set, so the weekly run covers `injection` only.
- Otty has no tool to delete a calendar event it added, so "take that back" in chat can only point at Calendar (Logbook undo exists).
- A budget or deck made in chat should check its own sums: the head-to-head deck printed a wrong total.

## Head to head
One run of Otty's side, 2026-12-23, `deepseek-flash`, real web search: all 29 tasks without a screen finished with no errors, 244,686 tokens in all, about 76 s of model time. The other three assistants haven't been run, so nothing is scored.

What looked weak, on my own reading (not a blind ranking):
- `make-1`: the deck says costs are 200,300; they're 203,300, so profit is wrong too. No calculation was run.
- `after-5`: can't take back the calendar event from chat; it says so and gives manual steps.
- `numbers-1`: counted the duplicate travel row twice (it did flag it and give the other total).
- `make-3`: put the budget table on the clipboard and didn't show it in the answer.
- `lookup-4`: one garbled sentence about the second source.

Results stay on this machine in the worktree (git-ignored): `tools/head-to-head/results/`.
