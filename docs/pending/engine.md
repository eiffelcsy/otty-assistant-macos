## Changelog

**Several things at once (D-100).** Up to three look-ups now run side by side, and a big one can split into up to three parts that are read at once and end in one report. Underneath there is one kind of run: an event log says what happened and what caused it, each request's tokens are noted (read from cache, written to it, paid in full), one timer serves everything that happens by the clock, and a run can be given only the user's own calendar, reminders and Canvas with no way to send anything out.

## Smoke steps

1001. In a chat, ask for three look-ups one after another → all three cards run at once.
1002. Pause everything → all three stop; let Otty carry on → all three finish.
1003. Ask for a look-up that splits its work → its card says “Reading 2 things at once” and it ends with one report.
1004. Quit in the middle of three look-ups and open Otty again → all three carry on, each report once.

## CLAUDE.md

- Runs (D-100, `src/core/runs/`): `JobRunner` runs `LIMITS.together` jobs at once (`current`), and a job waiting on its parts takes no place. A job's `scope` (`scope.ts`) is only ever made smaller: `narrow` refuses, never trims, `checkScope` runs before every start, a damaged one fails the job, and a scope with a private tool has no tool that sends words out. `delegate` is a job's alone (added to a top-level, scopeless job; never in `CHAT_TOOLS` or `JOB_TOOLS`); its parts have no card, row or report, their ids come from the call (`parent:call:n`) so a restart resumes them, and addresses in their reports never count as known. Anything that happens by the clock registers with `scheduler.ts` (one timer); resume calls `scheduler.check()`. `happened` and `spent` (`log.ts`) never throw and hold titles only.

## Requirements

- New: up to three look-ups run at once, and a look-up may split into up to three parts.
- New: a run given the user's private things can read them and write a report, and can send nothing anywhere but to the model.

## Ideas

- The Logbook's “What left your Mac” lists a split look-up's parts by their own titles; it could name the whole look-up first.
- A “Why” line on a Logbook entry, walking `RunLog.chain` back to the question.
- A part whose connection drops is reported as unfinished after its retries; it could offer Try again for that part alone.
- A monthly figure per look-up could come from `run_costs` once there is a dated price table.
