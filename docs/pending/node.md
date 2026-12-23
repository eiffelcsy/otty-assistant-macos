## Changelog

Otty’s brain now runs on plain Node with no Mac (D-90 stage 5): `npm run build:node` gives `out-node/otty.js`, which asks a question, runs a look-up or restores a backup, with keys from the environment only and the database encrypted. CI’s Linux job builds it and runs it against a fake model.

## CLAUDE.md

- `src/node` is the brain’s shell with no Mac (`npm run build:node`, `tools/node-smoke.mjs`, never shipped): a new `Shell` method needs its line in `src/node/shell.ts`, its keys come from the environment through `SettingsBackend.env` and are never written, a card is always declined, and it starts nothing Otty would do by itself (no `startServices`).

## Requirements

- The brain runs without a Mac: a command line for one question, one look-up or a restore, with no secret written to disk.

## Ideas

- A `backup` command for the Node shell, so a folder used there can come back to the Mac.
- A `serve` command once the network door exists, to start the scheduler and look-ups for real.
