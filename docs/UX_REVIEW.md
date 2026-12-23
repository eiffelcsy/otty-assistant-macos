# Otty — UX review: what's left

> Written 2026-11-18, trimmed 2026-12-23. The review's twelve issues and its plan for the window are built (CHANGELOG: D-60 to D-66, D-85 to D-87, D-99); the full text is in git. Specs and code comments still cite its numbers (UX_REVIEW #1 to #12). What's open is below and in BRAINSTORM; once those are settled, this file can go.

## The rule every screen must pass

**Nobody reads ahead.** People skip whatever stands between them and what they asked for, and they stop seeing anything that always looks the same. So:

- **Glanceable, not explained.** One line that can be taken in at a glance beats a paragraph that's accurate. If it needs a second line, it probably shouldn't be shown by default.
- **Only the unusual grows.** Detail appears when something is off the usual path (a new site, over a limit, can't be undone), never on every card.
- **Fewer interruptions, not better ones.** Cutting a card or a banner beats improving its copy.
- **Lead with the result.** What Otty did or found comes first; how it got there is there on request, or when something went wrong.
- **Look-up places are for when something feels off.** The Logbook is searched with a question in mind, not browsed, so design it for finding, not reading.
- **What the user must see stays visible.** Where a line is a safety control (the Noted line), it's shown in full, not hidden behind a count.
- **No plan to approve.** People already said what they want. State the limits in one line, let them steer while it runs, and end with a result worth opening.

## Still open (checked in the code, 2026-12-23)

| # | What | Size |
| --- | --- | --- |
| 5 | One hotkey that works out what you mean: text selected, ask about it; nothing selected, draw a box; pressed twice, the whole screen. There are still three | M |
| 7 | One word for screenshots. The menus and the message box say "Snap", Settings says "Snip", and the shortcut warning says "snapping" and "capturing" | S |
| 9 | Step cards still show **Done**, **Done, check it** and I'm stuck. Merge the first two, now that Guide me ticks steps by itself | S |
| 11 | The quick view still spells out **add more** and **check writing** in its hint row. Make them icon buttons with tooltips | S |
