## Changelog

**Your data is locked, and it goes with you (D-101).** `otty.db` is encrypted with a key your Mac’s Keychain holds, and a database from an older Otty is moved over at the first launch. Settings › Privacy › Your data backs everything up to one file locked with a passphrase, restores it (also on a new Mac), and exports chats, notes, documents, calendar and Pouch as files other apps open. If the Keychain won’t open the saved chats, Otty says so and leaves them as they are.

## Smoke steps

1011. Start Otty on a plain `otty.db` from an older version → it opens with every chat, and the file no longer holds a word from any of them.
1012. Settings › Privacy › Back up, forget all chats, then Restore that file and hold Replace what’s here → Otty restarts and the chats are back. ✋ the real Mac relaunch comes back by itself (the smoke run starts it again).
1013. Type a wrong passphrase when restoring → “That passphrase doesn’t open it.” and nothing changes.
1014. Export as files → the chosen folder has `Otty export <date>` with the chats as Markdown, `notebook.md`, `calendar.ics` and `pouch/`.
1015. Make the Keychain unable to open the key → the banner says so, and `otty.db` is byte for byte unchanged.

## CLAUDE.md

- Saved data (D-101): only `store/sqlite.ts` imports `libsql` (a rule test checks); it passes parameters as one array and refuses booleans, which abort the process. `otty.db` is encrypted with `databaseKey()`; a file the key doesn’t open is never written, moved or deleted by opening. The move and the key are in `store/files.ts` and `settings.ts`: the key is read back from disk before anything is encrypted, and a copy is compared before it replaces the original. A restore only stages `otty.db.restoring`; the swap happens at the next launch, before anything opens the database. Backups never carry keys, connections or window places, and a restore never brings grants or shortcuts. libsql’s `close` leaves the WAL, and `rekey` needs `journal_mode=delete` first. A test or script that looks for words in `otty.db` must decrypt it (`otty.databaseBytes()` in smoke), or it proves nothing.

## Requirements

- Saved chats, notes and calendar are encrypted at rest with a Keychain-held key; without a Keychain they stay plain and Settings says so.
- Back up, restore and export are available without an account or a network.

## Ideas

- A “locked” banner button that opens Restore directly.
- Remind the user to back up once, after a few weeks of chats.
- Try older keys (`oldDbKeys`) from a support action, to open a `before-restore` file the Keychain once refused.
- Export the Logbook and look-up reports too.
- Show a restore’s “This backup is from <date>; you have N newer chats” before replacing.
