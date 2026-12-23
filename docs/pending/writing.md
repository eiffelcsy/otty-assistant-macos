## Changelog

**Writing that sounds right, and a phrasebook (D-122, ROADMAP 4.11 and 5.6).** “Change how it sounds” rewrites highlighted or typed writing to be shorter, warmer, firmer, more formal or plainer. The changes are marked by Otty’s own comparison, each with a reason, and each can be left as you had it. Fixes you take more than once are listed under Writing in the Notebook. A word explained or looked up can be saved to a phrasebook and practised, a few at a time, with no score and no streak.

## Smoke steps

1091. Highlight a paragraph, Change how it sounds › Firmer, keep one change of your own, Copy → marked changes with reasons; the clipboard holds the mix.
1092. Proofread text with the same three mistakes twice, copying each time → they are under Writing in the Notebook.
1093. Save an explained word, restart → it is in the Phrasebook.
1094. Practise with the keyboard alone (Space, then 2) → “That’s all for today.”, and nothing is due again today.
1095. With Let Otty learn about me off, proofread and copy twice → no pairs are stored.

## CLAUDE.md

- Writing and the phrasebook (D-122): marks always come from `shared/diff.ts` (`hunks`, `decided`); a ` ```why ` reason only shows beside a change it matches (`shared/reasons.ts`). Slips (`core/slips.ts`) keep small word pairs only, from a proofread's Copy, looked up by answer id, and nothing with learning off. Phrases (`core/phrases.ts`): a window sends a term and a language, and main takes the meaning from the card it showed. “Forget everything in the Notebook” clears both. Scheduling is `schedule` in `shared/practice.ts`.

## Requirements

- New: tones with per-change keep or use; recurring writing fixes (pairs only, local); a phrasebook with spaced practice.

## Ideas

- Count the answer’s own Copy button as taking a proofread’s fixes, not only the card’s.
- Learn dropped or added words (“has went” → “went”, a missing “the”) by keeping one neighbouring word.
- Let a saved word be added by hand in the Phrasebook.
- Practice shows the same next time for Got it and Easy on a new word; Easy could start at 3 days.
