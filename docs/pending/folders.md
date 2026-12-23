## Changelog

**Files and folders (D-109, ROADMAP 2.7).** Pick a folder in Settings › Connections, or from the card Otty shows when it needs one, and Otty can find files there by name or by the words inside, read them, and tidy them. Every change in a batch is listed on one card first, a rewritten file shows its words old and new, and Undo (on the answer, Try again or the Logbook) puts it all back, leaving anything you’ve changed since. A folder is “Look only” until you say otherwise. Nothing is ever deleted: it goes to the Trash, and Otty keeps a copy for 30 days.

## Smoke steps

1131. Pick a folder in Settings › Connections, ask where you wrote about something → Otty finds the file by the words inside it.
1132. Set it to Look and change, ask for a tidy, press Change them, then Undo in What Otty changed → one card lists every move, and everything is back afterwards. ✋ Finder shows the moves, and Put Back works on a trashed file.
1133. Ask to change a text file → the card shows the old and new words; edit the file yourself, press Undo → it is left alone and named.
1134. Ask Otty to read a link to a file outside the folder → it can’t.
1135. In a Look only folder, ask for a change → a card offers to allow it; Skip and nothing changes.
1136. Ask for a document and to save it into the folder → a Word file appears there.

## CLAUDE.md

- Folders (D-109, `src/core/folders/`): `guard.ts` is the only way to a path (`grantable`, `resolveIn`, `openSame`); never build one elsewhere. Links are never followed, hidden and secret files don’t exist, hard-linked files are read only, and a file holding something like a key is never rewritten. A folder is added only by the user’s own press on the Mac’s panel (main’s `folders` setting, never public, backed up or settable) and is Look only until they change it. `change_files` plans, shows one card, then writes each `file_changes` row and kept copy before the change (`changes.ts`), so whatever happened can be undone. Smoke fakes `shell.trashItem`; a test never touches the real Trash.

## Requirements

- New (D-109): Otty can find, read and, with a card and Undo, change files in folders the user picks.

## Ideas

- Move and trash whole folders, once their insides can be checked the same way.
- Show in Finder on a finished batch’s receipt.
- Name the files read from a folder in What left your Mac.
- Read pictures and scans in a folder with the on-Mac text reader.
- Draw a document’s diagrams and pictures when it is saved into a folder.
