## Changelog

**One way in, and a guide that reads at a glance (D-113, D-114).** ⌥Space now works out what you mean: selected words are asked about, nothing selected draws a box, pressing it again takes the whole screen, and in Finder the selected files are attached. Every screenshot word is “snip”. Guide me numbers the next controls, a step found on your snip is shown cut out of it, and Show me ticks a step when you use the control. Step cards and task lists can be kept in the Pouch, with ticks that last and “Do it with me”. Steps a guide got through are remembered by app and version and offered next time. With the new switch on (off by default), Otty may send one picture of a window to find a button it can’t find by name; it says “about here” and never presses.

## Smoke steps

1061. Press ⌥Space with words selected, then with nothing selected, then twice → the quick view; a box with a hint at the foot of the screen; the whole screen. ✋ on a real Mac: the second press must end the crosshair, and a selection must be noticed in slow apps (Electron apps, big documents).
1062. In Finder, select a file and press ⌥Space → it’s attached in the chat. ✋ macOS asks to let Otty control Finder the first time; refusing falls back to the box.
1063. Press Guide me → small numbers on the next controls; a number goes as its step is ticked. ✋ on real apps: the numbers sit on the right controls and follow a moved window.
1064. Keep a step card → it’s in the Pouch; tick a step, restart → still ticked; Do it with me → a new chat with the steps.
1065. Let Guide me finish a how-to, then ask it again → “Worked here before”.
1066. Show me on a button with no name, switch off → nothing leaves; switch on → a card, one picture, “about here”. ✋ with a real model on a real pro app.
1067. Open the menu bar menu → it says Snip.

## CLAUDE.md

- One way in (D-114): `captureRoute.ts`’s `askAboutSelection` decides, in order, a second press (whole screen), Finder’s files, selected words, then the box; only the shortcut draws the box, and without Screen Recording it opens the plain question box instead (smoke uses `screen: false` for that). Know-how (`core/knowhow.ts`) is saved only when a guide finished by use and learning is on, goes in the turn’s note (never the system prompt), taints the turn outside, and goes with “forget everything”. A picture of a window (`pointPicture`, off by default) is taken only after AX and words both fail, after a card per app per run, never of a password app or a window with a password field, and its result is never pressed or watched. A checklist Pebble holds only `parseChecklist`’s fields.

## Requirements

- New: the Ask shortcut works out what is meant (selection, Finder files, box, whole screen).
- Changed: ⌥Space with nothing selected no longer opens an empty question box (it did, with the page offer in a browser). The bubble and the menu still do.
- New: a picture of a window leaves the Mac to find a button only with the switch on and a yes on its card.

## Ideas

- With nothing selected in a browser, the old “↵ to summarize this page” is now only behind the bubble and menu; a button on the box’s hint pill could bring it back.
- A per-app list of know-how in the Notebook, with Forget on each.
- Numbers for menu-path steps once their menu is open.
- `docs/UX_REVIEW.md` items 5, 7, 9 and 11 are now built; the file can go.
