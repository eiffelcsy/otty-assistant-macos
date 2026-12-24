## Changelog

Traditional Chinese reaches the chat, Settings, the Logbook’s frame, onboarding, the Notebook, history, connections, the quick view and the message box, with suggestion chips that fill the box in Chinese and Find a setting that takes Chinese or English words.

## Smoke steps

1271. Settings → You & Otty → Otty’s language → 繁體中文, then ⌘2, then quit and reopen → the open window follows at once, and is still Chinese after the relaunch
1272. In Chinese, ask with a wrong key, then ask something the service calls too long → a Chinese line with 打開設定, then a 開新對話 button

## CLAUDE.md

- Label tables in `shared/` stay English in the data (they’re saved or compared) and are translated where drawn; `WHEN_LABELS` and `WIDGET_NAMES` are getters so each read follows the language. The mock presses Settings’ controls through `t()`.

## Requirements

## Ideas

- `shared/cap.ts`’s monthly-limit lines and `providers/errors.ts`’s too-long line are still English only.
- “Working” is both Otty being busy (處理中) and a service that answers (運作正常): word the second one differently.
