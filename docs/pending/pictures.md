## Changelog
**Pictures, posters and one-pagers (D-120).** Ask Otty for a picture and it asks a service you pick (OpenAI, Google Gemini or your own address; off until then) and shows it under the answer, saying who made it, with Copy, Save, Keep, Open big and “Change it…”. With nobody set up it offers the choice instead of a dead end, and with a model on this Mac it says nothing goes online. Ask for a poster or a one-page explainer and Otty writes a `page` block, cleaned and then drawn only by the hidden window (no scripts, no network), saved as a picture or a real PDF.

## Smoke steps
1161. Ask for a picture with OpenAI set up (a fake service) → the card shows it and “Made by OpenAI · …”; Save PNG carries that in the file; Keep; after a restart the card still shows it ✋ a real service and key make a picture worth looking at
1162. Ask for a picture with nobody set up → “Who should make pictures?” with the choices, nothing sent
1163. Ask for a poster → it shows as a picture, and Save PDF writes a PDF ✋ fonts and layout look good on paper
1164. A hostile page → nothing loads, runs or navigates, even handed straight to the hidden window
1165. With a model on this Mac, ask for a picture → it says nothing goes online, and nothing is sent

## CLAUDE.md
- Pictures and pages (D-120): a ` ```page ` block is cleaned by `draw/pageSanitize.ts` (allowlist, `cleanPageCss` in `shared/page.ts`; its hostile table comes first when anything loosens) and drawn only by main's hidden window through the DevTools protocol, never in a window's DOM. `make_picture` (`core/chat/picture.ts`, `core/images/`) goes through `send`, can change only pictures Otty made in that chat, and keeps them encrypted (with a key made from the database’s) in the `pictures` folder, one folder per chat (memory only with chats off or no Keychain); they go with the chat, and a kept one is copied into its Pebble. A custom picture address has its own key, pinned to its host.

## Requirements
- New: picture making is off until the user picks a service; the description is all that is sent, and attached photos are never sent for editing.

## Ideas
- A shelf of page templates (event, recipe, study sheet) as tiles.
- The Pouch list sends every kept picture to the window at once; send thumbnails if it gets slow.
- Show the pictures count in Settings › Usage.
- `sanitizeSvg` logs a harmless CSP console error for a hostile SVG with an `on*` attribute (Chromium reports it during parsing).
