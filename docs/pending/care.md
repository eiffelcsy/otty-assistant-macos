## Changelog

**Look after me, and ready for you (D-105b).** Look after me is off until you say yes. Otty asks once, after a week or your first goal or recipe, and then only suggests: two things colliding tomorrow, a meeting with no gap before it, a stretch after three hours, bed when you're well past your usual, and one honest question when a goal step has been put off three times. Everything goes through the same door as before, so there's Why this? and Less of this, and Settings shows what Otty looks at and what it said lately. Home's **Ready for you** card holds what's prepared: a meeting brief, replies drafted to people you've written to, and clashes with two other times. Nothing is saved or moved until you say so, and each is read again first, so a meeting that moved is said rather than acted on.

## Smoke steps

1211. Turn every Look after me switch off and leave the Mac for a week with two things colliding tomorrow → Otty says nothing.
1212. Turn on My day with a clash tomorrow → the pool brings it up once, and More › Why this? gives the reason.
1213. Turn on Honest nudges and put a goal step off three times → Otty asks Keep it, Shrink it or Let it go; Let it go drops the goal.
1214. With a meeting, mail that asks something and a clash → Home shows all three under Ready for you; See it shows the whole draft, and nothing is in your mail.
1215. Move the meeting, then open its brief → it says the meeting moved, and shows no old brief.
1216. Settings › Look after me → three switches, and what Otty looks at with where each stays.

✋ A real model and real mail: whether the drafted replies and the chosen words are worth having. A real Mac for a few days: whether the stretch and bedtime lines come at sensible moments.

## CLAUDE.md

- Look after me and prepared (D-105b, `src/core/care/`): off (`lookAfterMe` all false) means nothing is read or considered. Code finds every candidate; the model only picks and words the day's one, once a day, and its words must pass `lines.ts` (no health, people, weight, mood, money or guilt, no addresses). Everything prepared keeps the facts it rests on and `prepared.ts` reads them again on open and on yes. A drafted reply goes only to the sender's address, chosen in code, and only into Drafts through `mail_draft`'s card. Changes made from Home are ledger rows under the chat id `home`.

## Requirements

- Unprompted care is opt-in, offered once, and never guilts or claims anything about health, people, weight, mood or money.
- Prepared things are never acted on without the user's yes, and never on facts that have changed.

## Ideas

- A bedtime line after 22:00 is held by the night rule, so people who finish late never hear it.
- “Me” names water, but no line is about water yet.
- The nudge's “not planned” is only “not handed in”; time already set aside for it isn't looked for.
- Forget everything Otty knows doesn't clear what Look after me has counted (breaks, usual end, postponements).
- A drafted reply for Outlook or Gmail rests on the preview, not the whole mail.
