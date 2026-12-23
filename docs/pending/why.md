## Changelog

**Why did you do that, and Rewind (D-116).** Every change and every memory now keeps what led to it: what you asked, what Otty read, and the card or “Always” that said yes. **Why** shows those few steps in the Logbook, the Notebook and under a Noted line or receipt. **Rewind** takes back one change and what came from it, a look-up’s changes, a whole day, everything from an answer on, or a memory and all that was built on it: it lists what can’t be undone first, lets you keep any memory, leaves what you’ve changed since, and is held, not pressed.

## Smoke steps

1181. Add an event from a chat, open it under What Otty changed → Why goes from what you asked, through “You pressed Add it”, to the event; Open goes to the chat.
1182. Press Always for this site, then let Otty open that site again → that row’s Why says “You said always for …” with when you said it.
1183. Have Otty plan a look-up, open its entry and undo what came from it → the card lists it; holding Rewind cancels it.
1184. Rewind a day → what can’t be undone is listed first; holding Rewind undoes the rest.
1185. Have Otty remember something, then add something that uses it; from the memory’s Why remove it and what rests on it → both go.
1186. Change an event Otty added, then undo it with what came from it → it’s listed as left, and stays.

## CLAUDE.md

- Why and Rewind (D-116, `core/why.ts`, `core/rewind/`): a ledger row keeps `cause` (run event), `agreed` (the card or grant, in our words) and `because`; a memory keeps `because`. A card sets `record.agreed` in `askConfirm`, so a change made any other way reads “You asked for it”; `runTool` notes what was read in `record.because`. `why` never makes a step up and always ends at a user act or says it can’t tell. Rewind follows `because` both ways, runs through `ChatSession.undoChange` newest first, and main works the plan out again before running: windows send ids and unticked memories only. A new `UndoKind` needs a case in `ipc/why.ts`’s `state` if Otty can tell it was changed since.

## Requirements

- New: every change and memory can say why it happened, and be rewound with what rests on it.

## Ideas

- A `remember` row’s words in the Logbook are what the model was told (“Saved as #3.”); they could be the memory itself.
- A reminder edited in Apple Reminders isn’t detected as changed, so Rewind removes it.
- Receipts with nothing to undo (a page opened) have no Why button; they could name their ledger row.
