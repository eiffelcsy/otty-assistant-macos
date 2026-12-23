## Changelog
**Otty’s den (D-124, ROADMAP 5.3).** A new place (⌘8, “Visit the den” on Home, or a right-click on Otty there): the cove close to the water, with Otty to pat, feed and play fetch with. Real help puts a snack in the basket (one of each kind a day, at most five a day and five waiting). Fourteen keepsakes, shells and sea glass drawn in code, mark first times; Our story lists their dates, finished goals and anniversaries, with this month’s growing numbers. One to three little promises a day, fresh each morning with no history of misses. Nothing decays, nothing calls a model, and Settings › You can switch it off or start it again.

## Smoke steps
1241. Ask a question, open the den (⌘8) → one snack is in the basket; Give a snack → Otty eats and the basket is empty. ✋ dragging a snack onto Otty, and tossing a shell by a flick on the water.
1242. Open the den, snip something and ask about it, open the den again → First snip is on the shelf.
1243. Add an every-day promise and tick it, then move to the next day → it is unticked and nothing mentions yesterday.
1244. Settings › You & Otty, switch Otty’s den off → no Den in the menu, no link on Home, ⌘8 does nothing.
1245. Ask something, open Our story → dates and keepsake names only, none of the chat’s words.

## CLAUDE.md
- Otty’s den (D-124, `src/core/den.ts`): nothing in it decays or is taken back, the only count that goes down is the basket as Otty eats, no line may guilt or charge (`den.test.ts` checks both languages), and it never reaches a model. Code says what happened with `denDid(kind)`; other first times are read from their tables. Its counts are `counters` kind `den`, which “Forget everything Otty knows” leaves. The den adds no looping animation.

## Requirements
The den: real help earns a small, capped treat; keepsakes and Our story hold only names, counts and dates; it can be switched off and started again.

## Ideas
- A painted basket and snacks, and a painted den, once art can be made.
- A fetch gesture in the rig, so the swim to a shell isn’t the painted kick.
- Restoring a backup could carry the den’s shine state; check what `exportAll` should include.
