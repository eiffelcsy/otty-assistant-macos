## Changelog
Home, the frame and its menus, the calendar, the Pouch, step and drawing cards, the speech box, the viewer, the pool’s tips and Otty’s save dialogs are now in Traditional Chinese, with dates written the Hong Kong way (D-125).

## Smoke steps
None new. ✋ With the app in 繁體中文, read through Home, the calendar (week and month) and the Pouch for wording that reads like a translation.

## CLAUDE.md
- Every word in a window goes through `t(…)` (`rules/i18n.test.ts` reads the JSX), and `tools/ui-preview/screens/chinese.screens.ts` opens every scene in Chinese to catch English, cut-off words and sideways scroll. A label that is also sent (a tile’s) keeps its English in `label` and shows `shown`.

## Ideas
- A sent quick action shows its English words in the chat bubble in Chinese too; keep the action id and word it where it’s drawn.
