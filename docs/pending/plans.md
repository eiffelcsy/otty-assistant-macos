## Changelog

**Recipes and goals (D-110).** Ask Otty to do something regularly, or to watch a public page, and it drafts a card: when it runs, what it looks at, where the answer goes and what it costs. Nothing runs until you press Start it, a run gets only what the card listed, and it can’t send, change or open anything. A watched page is only spoken about when it changes, and three misses in a row stop a recipe and say so. Goals keep a short checklist with dates: Otty can look up its own steps on public pages, brings a slipping goal up once, and everything lives in the new Plans screen (⌘7), on Home, and behind Undo.

## Smoke steps

1141. Ask Otty to watch a public page for a price and press Start it → Plans lists it; the next day’s look says nothing while the page is unchanged, and tells you in its chat once it changes.
1142. Connect Apple Calendar and Reminders, then Plans › New › Prepare for my week, Start it, Run now → the report arrives, and the run was offered only the calendar and reminders tools.
1143. Make a recipe whose runs fail, and Run now three times → it switches off, and Needs you says it didn’t work three times.
1144. Quit, and open Otty days after a recipe was due → it survived, and runs once, not once per missed day.
1145. Ask Otty to help with a goal and press Start → Plans shows the card with its steps; ticking one moves the bar.
1146. Let a step go overdue → Otty asks once, with Do it now, Move it a week and Let it go; Move it a week changes the date.
1147. Pause a goal, then hold Drop → it leaves Plans.
1148. Pause everything, then let a recipe come due → nothing runs.
1149. Plans › New › Brief me before meetings, with a meeting with other people tomorrow → 15 minutes before, Home shows “Before your 10:30” with three lines.

✋ A real model: whether it drafts sensible recipes and goals from ordinary sentences, and whether Watch for me judges “does this matter” well.

## CLAUDE.md

- Recipes and goals (D-110, `src/core/recipes/`, `src/core/goals/`): a recipe is a saved card; each run is a job with exactly the card’s scope, checked again by `stepsAllowed` before it starts (public step first, private step last, never mixed), on the one scheduler. A watched page is read by code and asks no model until it changes. The model only drafts (`core/chat/plans.ts`); every card’s words come from code, except that an unusual draft also shows its brief so the user can check it. Goals’ Otty steps read the public web only. Both live in `otty.db` whatever “Remember my chats” says.

## Requirements

- A recipe or goal is only created by the user’s press on its card or form; no run can send, change or open anything.

## Ideas

- A goal’s steps editable while making it from Plans › New (today: title and date, then add steps on its page).
- Cover recipes and goals in Forget everything and Export as files.
- Read the calendar for briefs on calendar change instead of every 30 minutes.
- Keep a changed goal’s Undo across a restart.
- Offer a document as a recipe’s destination from the chat card.
