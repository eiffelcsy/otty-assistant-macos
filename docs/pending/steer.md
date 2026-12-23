## Changelog

**Corrections join in, and Otty reads what you see (D-115).** What you send while Otty is answering now joins that answer (“Added”) instead of stopping it: a short reply is cut off and started again with your words in mind, a longer one finishes and then answers them. During Guide me, a correction stops the paw, re-plans the steps still to do on the same card and carries on. Otty can also read the words in the window in front, after a card naming the app and window; password fields are never read, and card numbers and one-time codes are hidden. In a browser with nothing selected, the tray has “This window’s text”.

## Smoke steps

1191. Ask something long, then send a correction while it answers → it shows with “Added” and the answer changes course.
1192. Press Guide me, then type a correction → the paw lets go, ticked steps stay, the rest of the card changes and the guide carries on.
1193. Ask what the page in front says → “Read your … window?” → Read it → the answer comes from the window; nothing is read before the yes. ✋ on real Gmail in Safari and Chrome: the text is read in order, and the site sees no request from Otty.
1194. Read a window holding a password field and nothing else readable → no picture is taken and nothing of it is sent. ✋ on a real bank sign-in page, with the password both hidden and shown: it isn’t in What left your Mac’s answer, and card numbers are hidden.

## CLAUDE.md

- Joining and reading (D-115): while a turn is live, `ChatSession.send` without a quick action joins it: the message goes before the answer in `messages`, `runLoop`’s `join` appends it to the history before the next request (append only) and cuts a streaming reply under 400 characters, never a tool; a waiting card is skipped. Its words count as typed (memory, own words, addresses). Try again and Edit take the question and what joined it as one (contiguous user messages). A correction during Guide me goes with the card’s state, and `show_steps` then keeps the ticked steps. `read_window` is chat only and always asks; `otty-hands read` walks the tree in `walk.swift` (never add a path that reads `value` around it; `test/walk/main.swift` checks on made-up trees), the text is masked by `windowText.ts`, and its addresses never count as known.

## Requirements

- Changed: a message sent while an answer is running joins it; it no longer replaces it (quick actions still do; ⌘. stops).
- New: Otty can read the words in the window in front, after a yes each time.

## Ideas

- “What left your Mac” could say a window’s text went with a question.
- A long answer that finishes before a correction is answered could show where the correction was taken up.
- “This window’s text” could also be offered in the quick view.
- In a narrow window the “Added” bubble sits above the whole answer; a small “↑ you added” mark at the join would show the order.
