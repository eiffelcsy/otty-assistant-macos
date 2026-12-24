## Changelog
Traditional Chinese now reaches main and the brain: the menu bar, app, Dock and pool menus, dialogs and notifications, confirm cards and receipts, the Logbook, Home, friendly errors, the speech box, the morning note's own lines, step results and tool chips, with one glossary across every Chinese file (D-125).

## Smoke steps
1273. Set the Mac to Traditional Chinese and open Otty for the first time → the first screen, the menu bar menu and the app menu are in Chinese. ✋ a Chinese reader judges the wording.

## CLAUDE.md
- Words for the model stay English: `describeWhen(at, now, false)` and `repeatWords(r, at, false)` give English, and a saved job error or connection failure is stored in English and worded where it's shown (`logbook/errorWords.ts`, `connections/words.ts`).

## Ideas
- The receipt for `windowPictureCard` reads “undefined: …” in both languages (the card has no `service`).
- Notebook habit lines (`memory/observe.ts`) are both saved for the model and shown, so they stay English; they could be worded at display from a key.
