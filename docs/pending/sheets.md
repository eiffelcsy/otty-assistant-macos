## Changelog

**Sheets (D-118c).** Otty makes spreadsheets you can open and edit in its own grid. Formulas are worked out by Otty’s code, never by the model, and a number that isn’t from your data is marked. Excel and CSV files attached to a chat open as sheets, and sheets go out as Excel (with live formulas), CSV, PDF or a copy.

## Smoke steps

1111. Ask for a budget from two amounts, open it, type a new amount over one → the total is a formula, is right, and follows the change.
1112. Share out → Save as Excel, then open the file → the total is a live formula with its value.
1113. Attach a workbook, ask about it, press Open as a sheet on its card, ask for a column, Keep all → the new cells are marked, then kept.
1114. Have Otty make a sheet with a number you never gave → that cell has a corner mark and the sheet says 1 number isn’t from your data.
✋ With a Chinese input method, start typing on a selected cell → the first key composes in the cell, and Return chooses the word without leaving the cell.
✋ Save a sheet as PDF → landscape pages with the table (the save window draws it on a real Mac).
✋ Open the saved Excel file in Excel and Numbers → formulas work, XLOOKUP and TEXTJOIN included.
✋ Copy a range from Excel and paste it into a sheet, and the other way.

## CLAUDE.md

- Sheets (D-118c, `shared/docs/sheet.ts`, `formula.ts`, `renderer/src/docs/SheetView.tsx`): a sheet is one JSON string in the document store; changes are taken or left per area of touching cells (`diffSheets`). Every number on screen is worked out by `calculate`; `x` (not from your data) is set only by `flagUnknown`, and `edit_document`’s own results never vouch for a number. Only formulas Otty supports go out live to .xlsx (others as their last value), and CSV text starting = + - @ is quoted. A stored word is never re-read as a formula; only the model’s proposals and imports are.

## Requirements

- D-118c: spreadsheets with code-computed formulas, edited in a grid, .xlsx and CSV in, .xlsx, CSV, PDF and copy out.

## Ideas

- ⌘J in a sheet could quote the selected range to Otty.
- Recalculate only what depends on the changed cell, if big sheets ever feel slow.
- Find in a sheet (⌘F).
- A chart button on a selection.
- Merged cells are read from Excel files but not kept.
