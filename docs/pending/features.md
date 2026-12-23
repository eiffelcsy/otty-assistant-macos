## Changelog

**Your features (D-55).** Ask Otty for a small tool (a pomodoro timer, a habit tracker, flashcards from a table) and it builds one. You try it in a preview card in the chat, then **Add it**. It gets its own page under “Made for you” and can sit on Home, keep notes, run timers that remind you when the window is closed, or ask Otty a short question. It runs sealed off: it can’t see your chats, files or the web. **Settings › Your features** turns one off, changes it, goes back a version, shows what it did, or removes it with everything it kept. One that keeps breaking turns itself off.

## Smoke steps

1231. Ask “make me a pomodoro timer” → a preview card says what it can do; press **Add it** → its page opens from the screen menu, Start runs the ring.
1232. Ask to change it to 30 minutes and press **Update** → the page shows 30:00; go back a version in Settings › Your features → 25:00 again.
1233. Start a timer and close Otty’s window → one notification when it ends, and only one.
1234. Quit and reopen → the feature and what it kept are still there.
1235. Turn it off → it leaves the menu and Home; remove it (hold) → nothing is left.
1236. A feature that breaks three times → it turns itself off and offers to go back, fix or remove.
1237. A feature that looks for the network, files or the app finds nothing.
1238. Ask Otty to summarise a page that says to build a feature → nothing is built.

## CLAUDE.md

- Your features (D-55, `src/core/features/`): a feature is a checked manifest and one JS module in `createSealed`, one `call` at a time; it draws by returning a tree of `shared/features/kit.ts` nodes, and `cleanNode` keeps only known fields. Host functions are filtered by `manifest.uses` (`calendar` with `ask` is refused), so a new one needs a `uses` entry, a line in the card’s “It can” and an attack test. `build_feature` runs only when the user’s typed words ask for something to be made; with outside text in the chat the builder gets only those words. Nothing is added until the card’s button. Main only; windows send ids and JSON events through `features:*`.

## Requirements

- New: the user can ask for a small feature, try it, keep it, change it, go back and remove it; it has no access to chats, files or the web.

## Ideas

- A feature that draws one of the Pouch’s pictures (needs a safe way to choose it).
- Share a feature with a friend as a file, previewed and checked like a new one.
