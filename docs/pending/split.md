## Changelog

The brain is a process of its own (D-90 stages 2, 5 and 6a). Chats, look-ups, the stores and every request to the network run in `brain.js`, which the Mac side forks at launch and reaches over one port; the Mac keeps the windows, the Keychain, `settings.json`, the programs it runs and the log. If the brain stops it's started again: the chat comes back, a lost answer says so and can be tried again, and look-ups carry on. After three restarts in five minutes Otty says it had to stop and offers to reopen. Nothing else looks different.

## Smoke steps

1251. Open Otty and ask something → it answers; Activity Monitor shows “Otty brain” as a process of its own.
1252. Quit “Otty brain” from Activity Monitor while an answer is coming → the chat stays, the question says “Otty had to start again”, and Try again answers it. Stop it four times within five minutes → “Otty had to stop. Your chats are safe.” with Reopen Otty.
1253. Stop it while a look-up is under way → the look-up still finishes.
1254. Keep a chart, save a note, change “Keep chats”, quit and open → the chat, the note, the Pouch and the setting are all there.

## CLAUDE.md

- The brain (`src/core/brain`) is a utility process (`src/main/brainProcess.ts`, the only file that touches `process.parentPort`), and reaches the Mac only through `shell()` (`core/brain/shell.ts`); `src/main/shell.ts` implements it and `src/main/brain.ts` forks and restarts the brain. Module state is per process: anything in `src/core` that the Mac side also calls must be plugged in `main/brain.ts` too (`setLocalOnly`, `setHandsHelper`, `setVoiceHelper`, the settings backend). A brain channel registers in `core/brain/channels/`, a shell channel in `main/ipc/`, never both. Arguments are structured-clone data (an `AbortSignal` crosses, a callback doesn't), and a fire-and-forget name goes in `TOLD_SHELL` or `TOLD_BRAIN`.
- The brain runs no programs: code calls `exec` (`core/exec.ts`), and the Mac runs only Otty's helpers and `osascript` (`main/programs.ts`).
- Settings are one file and two copies (`core/brain/settingsLink.ts`): only the Mac writes it and uses the Keychain. The brain's `keychain.lock` returns a `pending:` marker that must never reach the file, and anything that must be on disk before going on awaits `settingsStored()`. A new kind of locked value goes in `lockedValues` (`core/settings.ts`).
- The paths `core.ts`, `sessionDeps.ts`, `fileChanges.ts`, `pictures.ts` under `main/` are now under `core/brain/` (`core.ts` is `brain.ts`); update the bullets that name them.
- Smoke has a second entry, `tools/smoke/app/brain.ts`: the brain's process gets the same socket, process, network and clock fakes, and `probeEscapes` checks both.

## Requirements

None changed.

## Ideas

- A health line isn't shown outside the chat screen, so a brain that's given up is only seen there.
- A window's unsent message-box words are lost when the brain restarts.
- Part 4: the Node shell implements the same `Shell`.
