## Changelog

**Long work that keeps its room, checks itself, and can go deep (D-104).** A long look-up now shortens the pages it read earlier to a line of what each told it, so reading thirty long ones no longer runs out of room; asking for the same page or search again is answered from what it has, and it writes up when nothing new is turning up. Before a report says done, Otty works its sums again and checks that each linked page really holds what's said about it. It gets one go at putting things right, and what still doesn't hold is listed under “Couldn’t confirm”. An answer from web pages whose own sum is wrong gets a short note under it. Ask for thorough research and Otty takes a deep look: about 40 pages in up to half an hour, several parts at once, with what it couldn't find and a list of the sources it actually read and linked.

## Smoke steps

1201. Ask for a look-up that reads 30 long pages → it finishes with a report.
1202. Let a report state a wrong total → it's put right, or listed under “Couldn’t confirm”, and the card says “Checked”.
1203. Let a report cite a page for something it doesn't say → it's listed under “Couldn’t confirm”.
1204. Ask for a deep look → the card says about 40 pages, parts are read together, and one report ends with “What I couldn’t find” and “Sources”.
1205. Let a look-up ask for the same page twice → the page is fetched once. ✋ With a real model: a deep report reads well and its sources are pages worth citing.

## CLAUDE.md

- Long work (D-104): a job's old pages are shortened only in what's sent (`jobs/room.ts`, `runLoop`'s `prepare`), never in `JobStore` rows or the full copy that trust reads, and only on crossing 60% of the window. `ToolContext.again` answers a repeat read or search, which then counts as no look-up. A report is checked before it's delivered (`core/check/`): code first, the model only for suspects (8 at most) and one revision; a failed check delivers the report as written. A deep look is a job whose `scope.limits` are `DEEP` (no other scope asks for more than `LIMITS`); it may split, and its "Sources" are written by code from pages read and cited. A chat answer gets the number check only.

## Requirements

- New: a finished report is checked (sums and cited pages) and says what it couldn't confirm.
- New: a deep look reads about 40 pages in up to half an hour, and ends with what it couldn't find and its sources.

## Ideas

- The card's “Checked” could open what was checked: sums redone, pages compared, what was fixed.
- A search result's summary could count as a weaker kind of source, instead of “never read”.
- A deep look scheduled for later (“research this overnight”).
- `jobs.checked` could feed a monthly figure of what checking costs.
