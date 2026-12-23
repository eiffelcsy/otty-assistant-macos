## Changelog

**Teach Otty a routine (D-123).** Press Start and click through a task: Otty notes which controls you clicked, never what you type, and shows the steps for you to rename, reorder and Save. A saved routine lives in Plans, can be asked for in a chat, and plays as a step card with Show me, Guide me and “Do the next step”, one press of yours for one control.

## Smoke steps

1221. Plans › New › Teach Otty a routine, press Start, click three controls, press Done, then Save → the steps are listed for checking, and the routine appears under “Things Otty does for you”.
1222. Play a routine and press Guide me → the paw goes from step to step as each is used.
1223. Press “Do the next step” → one control is pressed per press; a control that changed isn’t pressed, and “Watch me do this one again” is offered.
1224. Teach a routine while typing into a text field and a password field, then Save → the typed words are nowhere in otty.db or the logs.
✋ A real routine in Pages: names read well, the pool’s ring and “● Watching” show, Esc ends it, clicks in Otty and in a password app are left out, and playing it works.

## CLAUDE.md

- Teach (D-123, `src/core/routines/`, `tools/otty-hands/record.swift`): the recorder listens for left mouse downs only, never keys, and never reads a control’s value; a field is only its label, a password field not even that; rows and cells count in sidebars only, and words in quotes are cut from names. A draft lives in memory until Save, and Save takes places in the draft, never controls from a window. The model only rewords, from control names, and a new wording must keep the control’s name. Playing is an ordinary step card; `doNext` presses one control per user press through `pressStep`, and a `you` step is never pressed.

## Requirements

- D-123: the user can teach Otty a routine by clicking through it; only controls are kept, only on Save, and each press when playing is the user’s.

## Ideas

- Cover routines in “Forget everything” and Export as files (today: hold to remove, one by one).
- Rename or edit a saved routine from Plans, not only by watching one step again.
- Window titles could help tell two dialogs apart, but they can hold typed words (a mail subject), so they aren’t recorded.
- Watch for double clicks and right-click menus as their own kinds of step.
