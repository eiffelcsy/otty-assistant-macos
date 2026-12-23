## Changelog
Search by meaning (D-112, ROADMAP 2.10). Ask “what did I decide about the sofa?” and Otty looks through your earlier chats, names the chat and date it found, and shows a chip that opens it at that message. When nothing matches, it says so. History’s search box shows up to five more chats under “Close in meaning”. The meaning is worked out on the Mac by `tools/otty-meaning` (Apple NaturalLanguage) and kept in the database beside your chats. It is off with “Remember my chats” off.

## Smoke steps
1151. Chat about a sofa, start a new chat, ask “what did I decide about the sofa?” → the answer names the chat, and its chip opens it at that message ✋ with a real model and the real helper, try a question that shares no word with the chat
1152. Ask about something never discussed → Otty says it didn’t find it, and no chat chip shows
1153. In History, search a word that means the same as one in a chat but isn’t in it → the chat appears under “Close in meaning” ✋ the first time on a new Mac, macOS may need to fetch its language model

## CLAUDE.md
- Recall (D-112, `src/core/recall/`): `passages` holds vectors and no text; a passage is found again by message id and number, so changing `passages.ts`’s splitting needs the table emptied. A message with no rows is what’s left to index, so whatever rewrites messages must delete their rows (`SqliteChatStore.writeRows`). Vectors are only compared within one `model` string, which carries its own relevance floor; change the helper’s reference sentences and bump its `c1`. `Meaning` is plugged in by the shell (`main/meaning.ts`); without it, recall is word search and says nothing about it. `recall_chats` is private and outside, and only chats it returned can become chips.

## Requirements
- New: earlier chats can be found by meaning, on the Mac, while “Remember my chats” is on. Deleted chats leave the index with them.

## Ideas
- Let “Close in meaning” show which passage matched when the chat opens.
- A model downloaded mid-session is only used for old chats after the next launch.
- Attached files’ contents aren’t indexed; long files kept in a chat could be.
- Chinese and English chats use different models, so a question in one language finds the other only by shared words.
