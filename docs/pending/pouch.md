## Changelog
**The Pouch holds everything (D-121, ROADMAP 4.10).** Keep a table or a whole answer as well as charts, drawings, pages, pictures and checklists. Drag a stone or a card's picture out of Otty and it's a real file (picture, Excel, Word or checklist), or use Save as a file…. Ask Otty about a kept thing in a new chat. A kept chart, diagram, table or answer that came from a look-up can be looked up again, with the new version beside the old one. Find searches the words inside, and one menu shows a single kind.

## Smoke steps
1171. Ask for a comparison with a table, keep the table, then More › Keep this answer → the Pouch shows a Table stone and an Answer stone.
1172. Drag the Table stone → an Excel file with the same rows is handed to the Mac. ✋ Drop it on the desktop and on another app; the little picture follows the pointer, and a short click still opens the card.
1173. Open a stone and press Ask Otty → a new chat with it attached, and the question carries its words.
1174. Type words from inside a kept answer into Find → only the stones holding them stay.

## CLAUDE.md
- D-121: a new Pebble kind goes at the END of `pebblesOf`, so kept numbers never move (a table finds its number through `tablesOf` in `Markdown.tsx`). A kept thing's `state` column is a checklist's ticks or, for other kinds, `{ask, job?, fresh?}` (`Look`), set only when the answer used the web alone. Files for drag and Save are made in `main/pouchFiles.ts` (words in `core/pouch.ts`, drawings from what the window drew); `startDrag` only gets a file that is already made. Asking about a kept thing goes through `offerKept`: addresses dropped, and the chat is marked as having read outside words.

## Ideas
- Draw a doc's embedded pictures into the .docx dragged from the Pouch (Share out already does).
- Refresh for slides and pages.
- Drag a chart straight off its card in the chat, not only from the Pouch.
