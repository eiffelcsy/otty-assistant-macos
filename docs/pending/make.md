## Changelog

- **Documents (D-118).** Otty writes documents you can open and edit as pages. Its changes to yours are shown where they are, to keep or leave. Earlier versions can be brought back, documents go out as Word, PDF, Markdown or a copy, and they sit in the Pouch.

## Smoke steps

1051. Ask for a one-page brief, open it from the card, type a sentence, go Back and open it again → a document card appears, the page shows the brief, and the typed words are still there.
1052. On that page ask for a shorter intro, then press Leave all → removed and added words are marked, nothing changes until kept, and Leave all puts the page back exactly.
1053. Share out → Save as Word, then open the file → the words and headings are right.
1054. Keep a change, open Versions, pick the earlier one and press Bring this back → the earlier words are on the page.
1055. In Settings › Privacy › See what Otty changed, press Undo on the document it made → the document is gone.
✋ With a Chinese input method, type in a paragraph and a list, choosing words with Space and Return → no block splits or moves while composing (needs a real input method).
✋ Save as PDF a document with a diagram → the diagram is in the PDF (the save window draws it on a real Mac).

## CLAUDE.md

- Documents (D-118, `src/core/docs/`, `renderer/src/docs/`): a document is Markdown in `otty.db` behind `DocStore` (same rules for both backends), edited block by block (`shared/docs/blocks.ts`), where the text box must keep the drawn block's type so nothing moves. Otty never writes over one: `edit_document` creates, or proposes changes the user keeps or leaves; only this chat's documents, and past 30k characters it can't propose. The document's words in a turn note never count as addresses Otty knows. Fields are `body`, not `content` (the preload rule). Later kinds reuse the store, the page and the proposal flow.

## Requirements

- D-118: documents made or suggested by Otty, edited as pages, versioned, shared out as Word, PDF, Markdown or copy, kept in the Pouch.

## Ideas

- Read a .docx back into a document.
- Reorder blocks by dragging.
- Suggest changes to one part of a long document.
- Remove a document from the Pouch (today only Logbook Undo, or Forget my Pouch).
