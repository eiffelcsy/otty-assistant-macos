## Changelog

**The right moment, and why.** Anything Otty brings up unprompted now goes through one door that waits for a good moment: not while you're away, on a call, in full screen, typing, working beside Otty, on Quiet, paused or late at night. It waits up to three hours, then lets go. The box it shows has a menu with **Why this?** and **Less of this** (twice turns that kind off; Settings can reset it), and deleting what an offer made means it isn't offered again. A chat now remembers that it has read your things or someone else's words, and a search made only of words you typed needs no card. Home shows the next event and what's **Due** from Reminders, Canvas and Otty's look-ups, the morning note names it too, and **Keep my Mac awake while Otty works** holds the Mac awake during a look-up on power.

## Smoke steps

1071. With the deadline nudge on and the microphone in use, wake the Mac next morning → nothing is asked; when the microphone stops, the pool asks. ✋ A real call in Zoom or FaceTime: the nudge waits, and full screen and the camera are noticed.
1072. On that box, press More (or right-click) → Why this? → up to three reasons show.
1073. With "Less of this" already said once, say it again → Otty says it won't bring these up; Settings › You & Otty shows "You asked for less of these" with Reset.
1074. Highlight something, ask about a page, then two questions later have Otty search for words from the highlight → a card asks; a search made of your own words doesn't.
1075. Connect Canvas and Apple → Home shows the next event and a Due list; with Canvas failing, it says it couldn't read Canvas, with Try again.
1076. With a reminder due today, let the morning note be written → it names what's due.
1077. Turn on Keep my Mac awake and start a look-up on power → the Mac is held awake only while it runs. ✋ On battery it isn't, and a closed lid still sleeps.

## CLAUDE.md

- The right moment (D-105, `src/core/attention/`, `shared/moment.ts`): anything unprompted goes through `door.offer` (budget, quieted kinds, declined or undone keys, then `goodMoment`); a line answering something the user asked for goes through `door.whenGood`. Never call `askFromPool` for an unprompted thing directly. No polling: `door.recheck` runs on sensor, AFK, settings, beside and wake changes, plus one timer. The sensor's `moment` line says only that the mic, camera or full screen is in use and how long since a key.
- A chat keeps what it has read (D-106, `Thread.taint`, `chats.taint`): every turn starts with it, and a look-up's report marks it outside. `ownWords.ts` lets a mixed search skip its card only when every word was typed by the user; anything it can't check word by word must appear whole.

## Requirements

- Unprompted things wait for a good moment and can say why, be quieted and be reset.
- A search after reading private data and outside words asks, unless it uses only the user's own typed words.

## Ideas

- "Forget everything Otty knows" leaves the `offers` table (kind, title, reasons); decide whether it should clear it.
- A deadline offered and then deleted only teaches from the Calendar's delete; a delete in Apple Calendar isn't seen.
- A screen-sharing signal and Focus would need a public API or an entitlement; both are unknown today.
