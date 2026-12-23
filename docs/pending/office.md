## Changelog

**Office files, scans and long documents (D-117).** Otty now reads Excel workbooks (formulas and their values), PowerPoint decks (slides, tables, chart numbers, notes) and the previews inside Pages, Numbers and Keynote files. Scanned PDF pages are read on the Mac. A file too long to send whole is no longer cut: Otty sends its outline and first pages, keeps the rest in memory for that chat, and looks things up with `read_file`, citing pages. Every new kind of text is masked for keys first, and Word and PDF text is masked now too.

## Smoke steps

1041. Attach an Excel workbook with two sheets and a formula → Otty's request has both sheets, the formula and its value.
1042. Attach a .pptx → its slides and notes go with the question.
1043. Attach a scanned PDF → its words, read on the Mac, go with the question. ✋ A real scan from a phone or copier is read correctly (the smoke run fakes the text reader).
1044. Attach a 300-page document and ask about something on page 212 → Otty finds it and cites (p. 212).
1045. Attach a password-protected workbook → a friendly line on its chip, and nothing is sent.

Steps 31 and 33 need new words: a long PDF's chip says "Otty read the first N of 300 pages, and can look up the rest."; a PDF with no words and no pictures says "Otty couldn’t find words in these pages." (it no longer says it looks like a scan), and `.numbers` is no longer a refused kind.

## CLAUDE.md

- Office files and long documents (D-117, `src/core/files/`): `xlsx.ts` (read and write), `pptx.ts`, `zip.ts`/`zipWrite.ts` and `xml.ts` (no DOCTYPE, capped) have no dependency; a new text-like format masks its text in the worker, and OCR's words are masked in `scan.ts` before anything sees them. A file past its budget is never cut away: `library.ts` keeps its masked parts per chat in memory only, and `read_file` (offered only while the chat has one, last in the tool list) reads only that chat's files. Worker error lines use `t()`, so the request carries the app's language.

## Requirements

- Otty reads .xlsx, .pptx, Pages, Numbers and Keynote files and scanned PDFs (up to 60 scanned pages); long files are searched on demand and kept only while the app runs.

## Ideas

- Keep chart tables and long files across a restart by asking for the file again with one click.
- Read stencil-mask scans and turn rotated scanned pages before reading them.
- Show how far a long file has been read with `read_file` on its chip.
- Draw Otty's own preview of a workbook on its chip.
