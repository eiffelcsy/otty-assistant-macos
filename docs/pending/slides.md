## Changelog

- **Slides (D-118b).** Otty makes slide decks you can open and edit on the slide itself, in four calm themes, with charts filled from your own table. Its changes are kept or left slide by slide. Decks can be presented, saved as PowerPoint (with charts you can still edit) or PDF, and they sit in the Pouch. A deck in an answer can be opened to edit.

## Smoke steps

1101. Attach a CSV, ask for slides of it, open the card, edit a title, move that slide up with ⌥↑, restart → the card opens a deck, the new title and order are still there, and its stone in the Pouch shows the first slide.
1102. Share out → Save as PowerPoint → the file has the titles in order and the chart's numbers are the table's.
1103. Ask for a change to the headings, keep one slide and leave the other → changed slides are marked, only the kept one changes.
✋ Open a saved .pptx in PowerPoint and Keynote → titles show in Outline view, the chart's data can be edited, Chinese reads well (needs those apps).
✋ Press Present and Save as PDF on a real Mac → full screen with arrows, space, click and Esc; one page a slide.

## CLAUDE.md

- Slides (D-118b): a deck is JSON behind the same `DocStore` (`shared/docs/deck.ts`: parse never throws; changes are by slide id). `kindOf` in `core/docs/store.ts` picks how each kind is compared. `docs/deck/SlideFace.tsx` with `slideCss.ts` draws the editor, thumbnails, stones, Present and the PDF, and `boxesOf`/`fitOf` place and shrink the words there and in the `.pptx` (`core/docs/pptx.ts`), so change them together. Theme colours are fixed hex in `deck.ts`. Chart numbers are never the model's: `deckContent` (`core/chat/docs.ts`) fills them from the chat's tables or keeps the ones already there. `toPptx` is given bytes only, never a path or address.

## Requirements

- D-118b: slide decks made or suggested by Otty, edited on the slide, presented, shared out as PowerPoint or PDF; chart numbers come only from the user's tables.

## Ideas

- Draw a Mermaid diagram on a slide (a ` ```slides ` diagram is left out when opened to edit, with a note).
- Pick the table and columns for a new chart from the editor.
- Offer picture slides from attached images, not only kept drawings.
- Measure slide text for fitting instead of estimating it, if the estimate is ever far off.
