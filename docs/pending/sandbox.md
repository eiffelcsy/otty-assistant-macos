## Changelog

**Questions over your tables (D-119).** For questions a sum or a chart can’t answer (totals by month from a messy CSV, who’s missing, the top five), Otty now writes a few lines of code and runs them sealed off: no files, no internet, nothing but the tables in that chat that it names. The answer says “Worked it out from sales.csv”, tapping that copies the result, and **How this was worked out** shows the code. Code that loops or grows too big is stopped, and Otty carries on. The same sealed runner is ready for your own features later.

## Smoke steps

1081. Attach a messy CSV and ask for totals by month → the numbers are right, the chip says “Worked it out from …”, and “How this was worked out” shows the code.
1082. Have the model run `while (true) {}` → the answer says it took too long, and Otty keeps working.
1083. Have the model’s code ask for a file or the network → it gets an error and nothing leaves.

## CLAUDE.md

- Sealed code (D-119, `src/core/sandbox/`): QuickJS is bundled only into the `sandboxWorker` entry (a utility process, `main/sandboxOnMac.ts`); brain code imports `host.ts` (`runSealed`, `createSealed`), never `engine.ts`, which would pull QuickJS into main. Each run gets a new WebAssembly module, the only globals are `GLOBALS` plus `input` and `print` (`host`, `exports` in an instance), and host functions are the only way out, with plain JSON both ways. QuickJS’s own memory limit doesn’t count in WebAssembly, so the cap is the module’s maximum memory. Some native loops never check the time, so the parent’s kill is part of the limit, not a spare. `run_data` reads only this chat’s tables and is offered only once there is one; a new way out needs attack tests first.

## Requirements

- New: Otty can work out answers over a table in the chat by running code sealed off from the Mac and the network, and shows that code on request.

## Ideas

- A “Run again” on How this was worked out, when the file is attached again.
- Offer `run_data` for numbers Otty reads from spreadsheets, once office files give their sheets as tables.
- Eval cases for `run_data`: totals by month, a join of two files, and a table holding instructions.
- Keep tables through a restart, so a chat can still be asked about them.
