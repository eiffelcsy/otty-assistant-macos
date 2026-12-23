## Changelog

The brain and the Mac now talk only through one port (D-90 stages 2 and 5). The chat, look-ups, stores and their channels live in `src/core/brain`; the Mac is a `Shell` they are handed, and every call between the two is a message. Both halves still run in one process, so nothing looks different. The brain's own process (6a) and the Node shell are still to do.

## Smoke steps

None yet: steps 1251-1254 belong to the brain's own process, which isn't built.

## CLAUDE.md

- The brain (`src/core/brain`) reaches the Mac only through `shell()` (`core/brain/shell.ts`); `src/main/shell.ts` implements it, and `src/main/brain.ts` joins the two over a port. A brain channel registers in `core/brain/channels/`, a shell channel in `main/ipc/`, never both; the shell checks every one. Arguments are structured-clone data (an `AbortSignal` crosses, a callback doesn't), and a fire-and-forget name goes in `TOLD_SHELL` or `TOLD_BRAIN`. `src/main` imports no store, session or runner (`rules/boundaries.test.ts`).
- The paths `core.ts`, `sessionDeps.ts`, `fileChanges.ts`, `pictures.ts` under `main/` are now under `core/brain/` (`core.ts` is `brain.ts`); update the bullets that name them.

## Ideas

- Part 3: `core/exec.ts`, the settings link with secrets, the `brain` entry and its crash restart, the smoke harness's second entry.
- Part 4: the Node shell can be built on parts 1 and 2 (it needs no second process).
